import { readFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { findDecoratedClass, findMethod } from '../ast';
import type { IR } from '../ir';
import { COMMAND_TIMEOUT_MS } from './run-command';
import { runTests, type TestCaseResult, type TestRun } from './test-run';
import { posix, scopedTestCommand } from './test-scope';

export type MutantOutcome =
  'killed' | 'survived' | 'not-applied' | 'unsupported' | 'not-found';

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

// Empty when the owner is in the IR but no body was found in the source.
const ranges = (found: (MutationRange | null)[]) =>
  found.filter((r): r is MutationRange => r !== null);

type Entity = IR['entities'][number];

const bodyOf = (root: string, entity: Entity, m: Entity['methods'][number]) =>
  classOf(root, entity, (c) => findMethod(c, m.name, m.static));
const executeOf = (root: string, useCase: Owner) =>
  classOf(root, useCase, (c) => findMethod(c, 'execute'));

function methodTargets(ir: IR, root: string, id: string) {
  const entity = ir.entities.find((e) => e.methods.some((m) => m.id === id));
  const m = entity?.methods.find((x) => x.id === id);
  return entity && m ? ranges([bodyOf(root, entity, m)]) : null;
}

function useCaseTargets(ir: IR, root: string, id: string) {
  const u = ir.useCases.find((x) => x.id === id);
  return u ? ranges([executeOf(root, u)]) : null;
}

function invariantTargets(ir: IR, root: string, id: string) {
  const entity = ir.entities.find((e) => e.invariants.some((i) => i.id === id));
  const inv = entity?.invariants.find((i) => i.id === id);
  if (entity && inv)
    return ranges(
      entity.methods
        .filter((m) => inv.on === null || m.id === inv.on)
        .map((m) => bodyOf(root, entity, m)),
    );
  const u = ir.useCases.find((x) => x.invariants?.some((i) => i.id === id));
  return u ? ranges([executeOf(root, u)]) : null;
}

// Onde mutar o corpo que implementa a regra `id`; null se a regra não tem corpo por desenho (operator, valueobject), [] se tem dono no IR mas o corpo não foi achado.
export function mutationTargets(
  ir: IR,
  root: string,
  id: string,
): MutationRange[] | null {
  if (id.startsWith('method:')) return methodTargets(ir, root, id);
  if (id.startsWith('usecase:')) return useCaseTargets(ir, root, id);
  if (id.startsWith('invariant:')) return invariantTargets(ir, root, id);
  return null;
}

export const MUTANT_ENV = 'AGENTIC_DDD_MUTANT';

// `.ts` no repo, `.js` no pacote (o tsc emite src/compiler/** em dist/compiler/**).
const PRELOAD = fileURLToPath(
  new URL(
    `./mutant-preload${import.meta.url.endsWith('.ts') ? '.ts' : '.js'}`,
    import.meta.url,
  ),
);
// A manager's choice, recorded in ADR-0016: 30 s covers process start and compile, x10 covers a slower machine.
const MUTANT_FLOOR_MS = 30_000;
const MUTANT_FACTOR = 10;

/** Deadline of a mutant run: a floor plus a multiple of the base time of the cases in its files, never beyond the command deadline. */
export function mutantDeadline(
  cases: readonly TestCaseResult[],
  files: ReadonlySet<string>,
): number {
  const seconds = cases
    .filter((c) => files.has(posix(c.file)))
    .reduce((sum, c) => sum + (c.time ?? 0), 0);
  return Math.min(
    COMMAND_TIMEOUT_MS,
    MUTANT_FLOOR_MS + MUTANT_FACTOR * 1000 * seconds,
  );
}

const caseKey = (c: TestCaseResult) => `${c.file}:${c.line}:${c.name}`;

const tally = (cases: readonly TestCaseResult[], status?: 'passed') => {
  const counts = new Map<string, number>();
  for (const c of cases)
    if (status === undefined || c.status === status)
      counts.set(caseKey(c), (counts.get(caseKey(c)) ?? 0) + 1);
  return counts;
};

// `test.each` rows share one key: count them, so a failing row is not hidden by a passing sibling.
function diesUnder(
  covering: readonly TestCaseResult[],
  mutant: readonly TestCaseResult[],
): boolean {
  const wanted = tally(covering);
  const passed = tally(mutant, 'passed');
  const seen = tally(mutant);
  return [...wanted].some(
    ([key, n]) =>
      (passed.get(key) ?? 0) < n || seen.get(key) !== passed.get(key),
  );
}

/** Roda os testes que cobrem a regra com os corpos-alvo esvaziados, só em memória. */
export async function runMutant(input: {
  command: readonly string[];
  root: string;
  covering: readonly TestCaseResult[];
  ranges: readonly MutationRange[];
  timeoutMs?: number;
}): Promise<MutantOutcome> {
  // Only a direct `bun test` takes the preload; `bun run test` would start another process.
  if (input.command[1] !== 'test') return 'unsupported';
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
    // A non-zero exit alone (a coverage threshold, a preload) is not the mutant: only a dead run or a covering case that fails is.
    return run.crashed || diesUnder(input.covering, run.cases)
      ? 'killed'
      : 'survived';
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** Outcome of the mutant of each rule in `ids` that has covering tests, all of them passing; none when the suite run is incomplete. */
export async function exerciseRules(input: {
  ir: IR;
  root: string;
  command: readonly string[];
  ids: readonly string[];
  tests: TestRun;
}): Promise<Map<string, MutantOutcome>> {
  const outcomes = new Map<string, MutantOutcome>();
  if (input.tests.collectionError) return outcomes;
  for (const id of input.ids) {
    const covering = input.tests.cases.filter((c) => c.covers.includes(id));
    if (covering.length === 0 || covering.some((c) => c.status !== 'passed'))
      continue;
    const ranges = mutationTargets(input.ir, input.root, id);
    if (ranges)
      outcomes.set(
        id,
        ranges.length === 0
          ? 'not-found'
          : await runMutant({
              command: input.command,
              root: input.root,
              covering,
              ranges,
              timeoutMs: mutantDeadline(
                input.tests.cases,
                new Set(covering.map((c) => posix(c.file))),
              ),
            }),
      );
  }
  return outcomes;
}
