import { readFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { findDecoratedClass, findMethod } from '../ast';
import type { IR } from '../ir';
import { COMMAND_TIMEOUT_MS } from './run-command';
import { runTests, type TestCaseResult } from './test-run';
import { posix, scopedTestCommand } from './test-scope';

export type MutantOutcome = 'killed' | 'survived' | 'not-applied';

export interface MutationRange {
  readonly file: string;
  readonly start: number;
  readonly end: number;
}

type Owner = { readonly source: string };

// `arquivo:linha` do IR; o arquivo é relativo à raiz.
function classOf(
  root: string,
  owner: Owner,
  method: (c: ts.ClassDeclaration) => ts.MethodDeclaration | null,
): MutationRange | null {
  const at = owner.source.lastIndexOf(':');
  const file = resolve(root, owner.source.slice(0, at));
  const sf = ts.createSourceFile(
    file,
    readFileSync(file, 'utf8'),
    ts.ScriptTarget.Latest,
    true,
  );
  const cls = findDecoratedClass(sf, Number(owner.source.slice(at + 1)));
  const body = cls && method(cls)?.body;
  return body ? { file, start: body.getStart(sf), end: body.getEnd() } : null;
}

const ranges = (found: (MutationRange | null)[]) => {
  const ok = found.filter((r): r is MutationRange => r !== null);
  return ok.length ? ok : null;
};

// Onde mutar o corpo que implementa a regra `id`; null se não há alvo.
export function mutationTargets(
  ir: IR,
  root: string,
  id: string,
): MutationRange[] | null {
  const method = (entity: IR['entities'][number], name: string) =>
    classOf(root, entity, (c) => findMethod(c, name));
  if (id.startsWith('method:')) {
    const entity = ir.entities.find((e) => e.methods.some((m) => m.id === id));
    const m = entity?.methods.find((x) => x.id === id);
    return entity && m ? ranges([method(entity, m.name)]) : null;
  }
  if (id.startsWith('usecase:')) {
    const u = ir.useCases.find((x) => x.id === id);
    return u
      ? ranges([classOf(root, u, (c) => findMethod(c, 'execute'))])
      : null;
  }
  if (!id.startsWith('invariant:')) return null;
  const entity = ir.entities.find((e) => e.invariants.some((i) => i.id === id));
  const inv = entity?.invariants.find((i) => i.id === id);
  if (entity && inv)
    return ranges(
      inv.on === null
        ? entity.methods.map((m) => method(entity, m.name))
        : entity.methods
            .filter((m) => m.id === inv.on)
            .map((m) => method(entity, m.name)),
    );
  const u = ir.useCases.find((x) => x.invariants?.some((i) => i.id === id));
  return u ? ranges([classOf(root, u, (c) => findMethod(c, 'execute'))]) : null;
}

export const MUTANT_ENV = 'AGENTIC_DDD_MUTANT';

// `.ts` no repo, `.js` no pacote (o tsc emite src/compiler/** em dist/compiler/**).
const PRELOAD = fileURLToPath(
  new URL(
    `./mutant-preload${import.meta.url.endsWith('.ts') ? '.ts' : '.js'}`,
    import.meta.url,
  ),
);
const caseKey = (c: TestCaseResult) => `${c.file}:${c.line}:${c.name}`;

/** Roda os testes que cobrem a regra com os corpos-alvo esvaziados, só em memória. */
export async function runMutant(input: {
  command: readonly string[];
  root: string;
  covering: readonly TestCaseResult[];
  ranges: readonly MutationRange[];
  timeoutMs?: number;
}): Promise<MutantOutcome> {
  // Only a direct `bun test` takes the preload; `bun run test` would start another process.
  if (input.command[1] !== 'test') return 'not-applied';
  const files = [...new Set(input.covering.map((c) => posix(c.file)))];
  const scoped = scopedTestCommand(input.command, input.root, files);
  if (!scoped) return 'not-applied';
  const dir = await mkdtemp(join(tmpdir(), 'agentic-mutant-'));
  const marker = join(dir, 'applied');
  try {
    const command = [
      ...scoped.slice(0, 2),
      `--preload=${PRELOAD}`,
      ...scoped.slice(2),
    ];
    const run = await runTests(
      command,
      input.root,
      {
        [MUTANT_ENV]: JSON.stringify({ ranges: input.ranges, marker }),
      },
      input.timeoutMs ?? COMMAND_TIMEOUT_MS,
    );
    if (!(await Bun.file(marker).exists())) return 'not-applied';
    if (run.collectionError) return 'killed';
    const passed = new Set(
      run.cases.filter((c) => c.status === 'passed').map(caseKey),
    );
    return input.covering.every((c) => passed.has(caseKey(c)))
      ? 'survived'
      : 'killed';
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
