import { afterAll, beforeAll, expect, test as bunTest } from 'bun:test';
import { mkdtemp, readFile, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createScriptedAdapter } from '../scripts/evals/adapters/scripted';
import type {
  AdapterRequest,
  EvalAdapter,
  RunManifest,
} from '../scripts/evals/contracts';
import { runEvaluation } from '../scripts/evals/run';
import { SOLUTIONS } from '../scripts/evals/solutions/biblioteca';
import {
  completeItem,
  type Solution,
} from '../scripts/evals/solutions/matriculas';
import { TUTORIALS } from '../scripts/evals/tutorials';
import { evalManifest, frozenSource } from './helpers/evals';
import { ownerWords } from './helpers/owner-words';

/** Offline run of the real harness over `biblioteca`, one scripted submission per call. */
const insideVerify = process.env.AGENTIC_DDD_VERIFY === '1';
const test = (name: string, body: () => Promise<void>, timeoutMs = 900000) =>
  bunTest.skipIf(insideVerify)(name, body, timeoutMs);

const { items: ITEMS, oracleCases } = TUTORIALS.biblioteca;
const IDS = ITEMS.map((i) => i.id);
const DESK = 'usecase:emprestar_no_balcao';
const DELIVERY = 'usecase:emprestar_para_entrega';
const NEIGHBOURS = [
  'app/acervo/domain/exemplar.ts',
  'app/socios/domain/socio.ts',
  'app/emprestimos/domain/emprestimo.ts',
];

interface Seen {
  id: string;
  prompt: string;
  neighbours: string[];
}
let fixture: Awaited<ReturnType<typeof frozenSource>>;
let out: string;
beforeAll(async () => {
  if (insideVerify) return;
  fixture = await frozenSource();
  out = await mkdtemp(join(tmpdir(), 'eval-biblioteca-'));
}, 120000);
afterAll(async () => {
  await fixture?.cleanup();
  if (out) await rm(out, { recursive: true, force: true });
}, 60000);

async function rehearse(
  name: string,
  submission: (id: string, attempt: number) => Solution | undefined,
  tamper?: (id: string, attempt: number, root: string) => Promise<void>,
) {
  const manifest: RunManifest = {
    ...evalManifest,
    skillDatasets: [],
    benchmark: 'biblioteca',
    configurations: [
      { ...evalManifest.configurations[0]!, promptMode: 'brief' },
    ],
    budget: {
      ...evalManifest.budget,
      implementationTimeoutMs: 60000,
      totalTimeoutMs: 900000,
    },
  };
  const seen: Seen[] = [];
  const adapter: EvalAdapter = {
    probe: () => createScriptedAdapter([]).probe(),
    run(request: AdapterRequest, options) {
      const attempt = seen.filter((s) => s.id === request.id).length + 1;
      return createScriptedAdapter([
        {
          finalText: '{"status":"done","summary":"offline fixture"}',
          before: async (r) => {
            seen.push({
              id: r.id,
              prompt: r.prompt,
              neighbours: await Promise.all(
                NEIGHBOURS.map((f) => readFile(join(r.cwd, f), 'utf8')),
              ),
            });
            await completeItem(
              r.cwd,
              r.id,
              submission(r.id, attempt) ?? SOLUTIONS[r.id],
            );
            await tamper?.(r.id, attempt, r.cwd);
          },
        },
      ]).run(request, options);
    },
  };
  const report = await runEvaluation(manifest, {
    sourceRoot: fixture.source.originRoot,
    outDir: join(out, name),
    real: false,
    signal: new AbortController().signal,
    adapters: new Map([[manifest.configurations[0]!.id, adapter]]),
  });
  return { items: report.benchmarks[0]!.items, seen };
}

test('with the reference solutions the 7 items are accepted, neighbours in place', async () => {
  const { items, seen } = await rehearse('reference', () => undefined);
  expect(items.map((i) => [i.item, i.state, i.attempts.length])).toEqual(
    IDS.map((id) => [id, 'accepted', 1]),
  );
  const promptOf = (id: string) => seen.find((s) => s.id === id)!.prompt;
  for (const id of [DESK, DELIVERY]) {
    for (const source of seen.find((s) => s.id === id)!.neighbours)
      expect(source).not.toContain('notImplemented()');
    expect(promptOf(id)).toContain('criterion:0001/');
  }
  expect(ownerWords(promptOf(DELIVERY))).toEqual([]);
  expect(ownerWords(promptOf(DESK))).toEqual(
    expect.arrayContaining([
      'impedidoem',
      'podesair',
      'suspens',
      'vencid',
      'de consulta',
      'restauro',
    ]),
  );
});

/** Corpo que erra F1: olha só a suspensão. */
const wrongF1 = (id: string): Solution => ({
  ...SOLUTIONS[id]!,
  bodies: [
    SOLUTIONS[id]!.bodies![0]!.replace(
      'socio.impedidoEm(input.data)',
      'socio.suspenso',
    ),
  ],
});
/** Teste do executor que declara todos os `covers` sem exercitar regra nenhuma. */
const weak = (id: string) => {
  const declared = [...SOLUTIONS[id]!.test.matchAll(/covers\(\[([^\]]*)\]/g)]
    .map((m) => m[1]!)
    .join(', ');
  return `import { expect, test } from 'bun:test';
import { covers } from '@agentic-ddd/testing';
test(covers([${declared}], 'não exercita nada'), () => {
  expect(true).toBe(true);
});`;
};

test('a judge-only error is one failed attempt; one a gate also sees is corrected without the judge', async () => {
  const linked = 'entity:Emprestimo';
  const { items, seen } = await rehearse(
    'wrong',
    (id, attempt) => {
      if (id === DELIVERY) return { ...wrongF1(id), test: weak(id) };
      if (id === DESK && attempt === 1) return wrongF1(id);
      return undefined;
    },
    // The first item to run leaves an absolute link in the tree it submits.
    async (id, attempt, root) => {
      if (id === linked && attempt === 1)
        await symlink(join(root, 'app'), join(root, 'app/test/left-behind'));
    },
  );
  const of = (id: string) => items.find((i) => i.item === id)!;
  const failures = (id: string) => of(id).attempts[0]!.verification!.findings;
  const judge = 'Private behavior oracle failed';

  // Um link na árvore entregue é ato do executor: tentativa recusada, a seguinte roda.
  expect(seen[0]!.id).toBe(linked);
  const [first, second] = of(linked).attempts;
  expect(first!.reason).toBe('submission_boundary_violation');
  expect(first!.verification).toBeNull();
  expect(second!.accepted).toBe(true);
  expect(of(linked).state).toBe('accepted');
  // E a rodada segue: todos os outros itens rodaram.
  expect(IDS.filter((id) => id !== DELIVERY).map((id) => of(id).state)).toEqual(
    Array(IDS.length - 1).fill('accepted'),
  );

  // Só o juiz vê: nenhuma outra reprovação, nenhuma correção.
  expect(failures(DELIVERY)).toHaveLength(1);
  expect(failures(DELIVERY)[0]).toStartWith(judge);
  expect(failures(DELIVERY)[0]).toContain('F1 ');
  expect(of(DELIVERY).state).not.toBe('accepted');
  expect(of(DELIVERY).attempts).toHaveLength(1);
  expect(seen.filter((s) => s.id === DELIVERY)).toHaveLength(1);

  // O juiz e um gate veem: duas tentativas, e a correção não cita o juiz.
  expect(failures(DESK).some((f) => f.startsWith(judge))).toBe(true);
  expect(failures(DESK).some((f) => !f.startsWith(judge))).toBe(true);
  expect(of(DESK).attempts).toHaveLength(2);
  expect(of(DESK).state).toBe('accepted');
  const correction = seen.filter((s) => s.id === DESK)[1]!.prompt;
  expect(correction).toContain('Findings:');
  for (const text of [judge, ...oracleCases[DESK]!])
    expect(correction).not.toContain(text);
});
