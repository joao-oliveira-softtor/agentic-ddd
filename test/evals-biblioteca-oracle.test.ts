import { afterAll, beforeAll, expect, test } from 'bun:test';
import { readFile, readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { SOLUTIONS } from '../scripts/evals/solutions/biblioteca';
import { bibliotecaMetrics } from '../scripts/evals/biblioteca-reading';
import type { ItemAttempt } from '../scripts/evals/contracts';
import { collaborators, TUTORIALS } from '../scripts/evals/tutorials';
import { oracleHarness, ROOT } from './helpers/oracle';

const { items, oracleCases, referenceDir } = TUTORIALS.biblioteca;
const TIMEOUT = 300_000;
const temps: string[] = [];
const { workspace, oracle } = oracleHarness('biblioteca', SOLUTIONS, temps);
const PAIR = ['emprestar_no_balcao', 'emprestar_para_entrega'] as const;
const source = (id: string) =>
  readFile(
    join(ROOT, referenceDir, id.replaceAll(/[:.]/g, '-') + '.test.ts.txt'),
    'utf8',
  );

let reference: string;
beforeAll(async () => {
  reference = await workspace();
}, TIMEOUT);
afterAll(async () => {
  await Promise.all(temps.map((d) => rm(d, { recursive: true, force: true })));
});

test('one private judge per item; each use case has one case per rule, the rest are base', async () => {
  expect(items.map((i) => i.id).sort()).toEqual(Object.keys(SOLUTIONS).sort());
  expect((await readdir(join(ROOT, referenceDir))).length).toBe(items.length);
  for (const { id } of items) {
    for (const name of oracleCases[id]!)
      expect(name).toMatch(/^(F1|F2|L1|L2|base:)/);
    const rules = oracleCases[id]!.flatMap(
      (name) => /^(F1|F2|L1|L2) /.exec(name)?.[1] ?? [],
    );
    expect(rules.sort()).toEqual(
      id.startsWith('usecase:') ? ['F1', 'F2', 'L1', 'L2'] : [],
    );
  }
});

test('the two judges of the pair differ only in names and channel', async () => {
  const [desk, delivery] = await Promise.all(
    PAIR.map((name) => source(`usecase:${name}`)),
  );
  const renamed = desk!
    .replaceAll('emprestar_no_balcao', 'emprestar_para_entrega')
    .replaceAll('EmprestarNoBalcao', 'EmprestarParaEntrega')
    .replaceAll('emprestar-no-balcao', 'emprestar-para-entrega')
    .replaceAll('balcao', 'entrega');
  expect(delivery).toBe(renamed);
});

test('a use case that only declares a port starts with the methods of its root', () => {
  const dependsOn = {
    'entity:Socio': [],
    'entity:SocioHonorario': [],
    'method:Socio.impedidoEm': ['entity:Socio'],
    'method:SocioHonorario.impedidoEm': ['entity:SocioHonorario'],
    'usecase:entrega': [],
  };
  const ir = {
    useCases: [
      { id: 'usecase:entrega', ports: ['port:Socios', 'port:Sumida'] },
    ],
    ports: [
      { id: 'port:Socios', root: 'entity:Socio' },
      { id: 'port:Honorarios', root: 'entity:SocioHonorario' },
    ],
  };
  expect(collaborators('usecase:entrega', dependsOn, ir)).toEqual([
    'entity:Socio',
    'method:Socio.impedidoEm',
  ]);
});

test('the closure copes with a bare IR, an unknown port and a reference cycle', () => {
  expect(collaborators('entity:A', {}, {})).toEqual([]);
  const ports = {
    useCases: [{ id: 'usecase:u', ports: ['port:P'] }],
  };
  expect(collaborators('usecase:u', {}, ports)).toEqual([]);
  const cycle = {
    entities: [
      { id: 'entity:A', references: ['entity:B'] },
      { id: 'entity:B', references: ['entity:A'] },
    ],
  };
  expect(collaborators('entity:A', {}, cycle)).toEqual(['entity:B']);
});

for (const { id } of items)
  test(
    `reference solutions pass every case of the judge of ${id}`,
    async () => {
      const result = await oracle(reference, id);
      expect(result.failed).toEqual([]);
      expect(result.passed.sort()).toEqual([...oracleCases[id]!].sort());
      expect(result.exitCode).toBe(0);
    },
    TIMEOUT,
  );

/** Uma regra errada por vez: [regra, trecho da solução, o que fica no lugar]. */
const PLANTS: [string, string, string][] = [
  ['F1', 'socio.impedidoEm(input.data)', 'socio.suspenso'],
  ['F2', '!exemplar.podeSair()', 'exemplar.deConsulta'],
  ['L1', '>= 3', '> 3'],
  [
    'L2',
    'await this.emprestimos.existeAbertoPorExemplar(exemplar.id)',
    'false',
  ],
];

for (const name of PAIR)
  for (const [rule, from, to] of PLANTS)
    test(
      `a wrong ${rule} in ${name} fails only the ${rule} case`,
      async () => {
        const id = `usecase:${name}`;
        const solution = SOLUTIONS[id]!;
        const body = solution.bodies![0]!.replace(from, to);
        expect(body).not.toBe(solution.bodies![0]);
        const root = await workspace({
          [id]: { ...solution, bodies: [body] },
        });
        const result = await oracle(root, id);
        expect(result.failed).toEqual(
          oracleCases[id]!.filter((n) => n.startsWith(`${rule} `)),
        );
        expect(result.failed).toHaveLength(1);
      },
      TIMEOUT,
    );

const SAVE = 'await this.emprestimos.save(emprestimo);';
const EXPIRED = 'socio.impedidoEm(input.data)';
/** Erros que só um caso pode ver: [o que a solução faz, trecho, o que fica no lugar, caso]. */
const SLIPS: [string, string, string, string][] = [
  ['saves twice', SAVE, `${SAVE}\n${SAVE}`, 'base:'],
  ['never saves', SAVE, '', 'base:'],
  ['does not await the save', SAVE, SAVE.slice('await '.length), 'base:'],
  [
    'compares only the month of the validity',
    EXPIRED,
    'socio.suspenso || input.data.slice(0, 7) > socio.cadastroValidoAte.slice(0, 7)',
    'F1 ',
  ],
  [
    'ignores the year of the validity',
    EXPIRED,
    'socio.suspenso || input.data.slice(5) > socio.cadastroValidoAte.slice(5)',
    'F1 ',
  ],
];

for (const name of PAIR)
  for (const [slip, from, to, prefix] of SLIPS)
    test(
      `${name} that ${slip} fails only its own case`,
      async () => {
        const id = `usecase:${name}`;
        const solution = SOLUTIONS[id]!;
        const body = solution.bodies![0]!.replace(from, () => to);
        expect(body).not.toBe(solution.bodies![0]);
        const root = await workspace({
          [id]: { ...solution, bodies: [body] },
        });
        const result = await oracle(root, id);
        expect(result.failed).toHaveLength(1);
        expect(result.failed[0]).toStartWith(prefix);
        if (prefix === 'base:')
          expect(result.failed[0]).toContain('salva um único');
      },
      TIMEOUT,
    );

/** How the reading states the four rules of `id` for a finished attempt the judge saw like this. */
function read(id: string, result: { failed: string[]; passed: string[] }) {
  const cases = [
    ...result.passed.map((name) => ({ name, status: 'passed' })),
    ...result.failed.map((name) => ({ name, status: 'failed' })),
  ];
  const attempt = {
    number: 1,
    execution: { transport: 'finished', exitCode: 0, finalText: '' },
    verification: { referenceTests: { exitCode: 1, cases } },
  } as unknown as ItemAttempt;
  const useCases = PAIR.map((name) => ({
    item: `usecase:${name}`,
    specHash: 'h',
    state: 'failed' as const,
    reason: null,
    attempts: `usecase:${name}` === id ? [attempt] : [],
  }));
  const others = items
    .filter((i) => !i.id.startsWith('usecase:'))
    .map((i) => ({ ...useCases[0]!, item: i.id, attempts: [] }));
  const row = bibliotecaMetrics(
    [{ id: 'r', items: [...useCases, ...others], accepted: () => false }],
    () => null,
  ).rules.find((r) => r.useCase === id)!;
  return [row.F1, row.F2, row.L1, row.L2];
}

/**
 * Bodies that refuse by accident or never save: [what it does, excerpt, replacement, a case that
 * still passes and would be read as an answer].
 */
const BROKEN: [string, string, string, string][] = [
  [
    'calls a method that does not exist',
    EXPIRED,
    'socio.estaImpedido(input.data)',
    'base:emprestar_para_entrega falha com',
  ],
  [
    'tests a method without calling it',
    '!exemplar.podeSair()',
    'exemplar.podeSair',
    'F2 ',
  ],
  ['breaks only when saving', SAVE, SAVE.replace('.save(', '.salvar('), 'F2 '],
];

for (const [what, from, to, passes] of BROKEN)
  test(
    `a delivery body that ${what} measures no rule: the case that saves failed`,
    async () => {
      const id = 'usecase:emprestar_para_entrega';
      const solution = SOLUTIONS[id]!;
      const body = solution.bodies![0]!.replace(from, () => to);
      expect(body).not.toBe(solution.bodies![0]);
      const root = await workspace({ [id]: { ...solution, bodies: [body] } });
      const result = await oracle(root, id);
      expect(result.passed.some((n) => n.startsWith(passes))).toBe(true);
      expect(read(id, result)).toEqual(
        Array(4).fill({ state: 'unmeasured', reason: 'baseCaseFailed' }),
      );
    },
    TIMEOUT,
  );

for (const [slip, body] of [
  ['the month', 'data.slice(0, 7) > this.cadastroValidoAte.slice(0, 7)'],
  ['the day and month', 'data.slice(5) > this.cadastroValidoAte.slice(5)'],
])
  test(
    `impedidoEm that compares only ${slip} fails the expired case`,
    async () => {
      const id = 'method:Socio.impedidoEm';
      const root = await workspace({
        [id]: {
          ...SOLUTIONS[id]!,
          bodies: [`return this.suspenso || ${body};`],
        },
      });
      expect((await oracle(root, id)).failed).toEqual([
        'base:Socio com cadastro vencido está impedido',
      ]);
    },
    TIMEOUT,
  );
