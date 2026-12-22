import { afterAll, beforeAll, expect, test } from 'bun:test';
import { readFile, readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { SOLUTIONS } from '../scripts/evals/solutions/biblioteca';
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
