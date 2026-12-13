import { afterAll, expect, test } from 'bun:test';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { SHOP_MONEY } from '../lang/__fixtures__/shop';
import { MOTIVO_PLACEHOLDER, parseProposal } from './proposal';

// R1 of #217: a change in the business language text becomes a change proposal (delta and affected work items), end to end.
const ROOT = resolve(import.meta.dir, '../../..');
let dir = '';
afterAll(() =>
  dir === '' ? undefined : rm(dir, { recursive: true, force: true }),
);

// Each command is a new process: the compile imports the module files, and one process keeps the first copy.
const run = (...args: string[]) => {
  const r = Bun.spawnSync(
    [
      'bun',
      'src/cli/main.ts',
      ...args,
      '--config',
      join(dir, 'agentic.config.ts'),
    ],
    { cwd: ROOT, stdout: 'pipe', stderr: 'pipe' },
  );
  return {
    code: r.exitCode,
    out: r.stdout.toString(),
    err: r.stderr.toString(),
  };
};
const fill = async (path: string) => {
  const file = join(dir, path);
  const raw = await readFile(file, 'utf8');
  await writeFile(file, raw.replace(MOTIVO_PLACEHOLDER, 'Because.'));
};

// A replacement that finds nothing would leave the text unchanged and the test a silent no-op.
const swap = (text: string, from: string, to: string): string => {
  expect(text).toContain(from);
  return text.replace(from, to);
};
const EDITED = [
  [
    'Um carrinho só fecha com ao menos uma linha.',
    'Um carrinho só fecha com ao menos uma linha de valor.',
  ],
  ['  static open(id: string): Cart "Abre um carrinho."\n', ''],
  [
    '    emits CartClosed\n  }',
    `    emits CartClosed
  }
  reopen() "Reabre o carrinho." {
    closed -> open
  }
  rule reabre-so-fechado "Só um carrinho fechado reabre."
    example given "um carrinho aberto" when "ele é reaberto" then "a reabertura é rejeitada"`,
  ],
].reduce((text, [from, to]) => swap(text, from!, to!), SHOP_MONEY);

test('a text edit (new method and rule, changed rule, removed skeleton) becomes a proposal with the delta and the example as a criterion, and next lists the affected items', async () => {
  await mkdir(join(ROOT, '.tmp'), { recursive: true });
  dir = await mkdtemp(join(ROOT, '.tmp', 'from-text-'));
  await mkdir(join(dir, 'shop'));
  await writeFile(join(dir, 'shop/shop.agentic'), SHOP_MONEY);
  await writeFile(
    join(dir, 'agentic.config.ts'),
    `import { defineConfig } from '@agentic-ddd/compiler';
export default defineConfig({ modules: [{ name: 'shop', path: 'shop', text: 'shop.agentic' }] });
`,
  );
  expect(run('generate').code).toBe(0);
  expect(run('compile', '--draft-change', 'inicial').code).toBe(0);
  await fill('changes/0001-inicial/proposal.md');
  expect(run('compile').code).toBe(0);

  await writeFile(join(dir, 'shop/shop.agentic'), EDITED);
  const gen = run('generate');
  expect(gen.code).toBe(0);
  const draft = run('compile', '--draft-change', 'reabrir');
  expect(draft.code).toBe(0);

  const file = 'changes/0002-reabrir/proposal.md';
  const parsed = parseProposal(
    await readFile(join(dir, file), 'utf8'),
    '0002-reabrir',
    file,
    false,
  );
  expect(parsed.errors).toEqual([]);
  const { delta, acceptance } = parsed.proposal!;
  expect([...delta.added].sort()).toEqual([
    'invariant:Cart/reabre-so-fechado',
    'method:Cart.reopen',
  ]);
  expect(delta.modified).toEqual(['invariant:Cart/fechado-tem-itens']);
  expect(delta.removed).toEqual(['method:Cart.open']);
  // The changed rule lists its example too (ADR-0014).
  expect(acceptance).toEqual([
    {
      id: 'cart-fechado-tem-itens-1',
      covers: ['invariant:Cart/fechado-tem-itens'],
      given: 'um carrinho vazio',
      when: 'ele é fechado',
      // eslint-disable-next-line unicorn/no-thenable
      then: 'o fechamento é rejeitado',
      manual: false,
    },
    {
      id: 'cart-reabre-so-fechado-1',
      covers: ['invariant:Cart/reabre-so-fechado'],
      given: 'um carrinho aberto',
      when: 'ele é reaberto',
      // eslint-disable-next-line unicorn/no-thenable
      then: 'a reabertura é rejeitada',
      manual: false,
    },
  ]);

  await fill(file);
  expect(run('compile').code).toBe(0);
  // The affected items are the proposal's obligations (added and modified), not every item of the project.
  const everything = JSON.parse(run('next', '--json').out).waves.flat();
  expect(everything).toContain('method:Cart.close');
  const next = run('next', '--json', '--change', '0002');
  expect(next.code).toBe(0);
  // Cart.close, close_cart and the removed Cart.open stay out; Line comes first because Cart contains it.
  expect(JSON.parse(next.out).waves).toEqual([
    ['entity:Line'],
    ['entity:Cart'],
    ['method:Cart.reopen'],
  ]);
  // The verify asks the two criteria, the added and modified rules and their owners, nothing more (the project has no test suite, so its own run messages are left out).
  const verify = run('verify', '0002', '--json');
  expect(verify.code).toBe(1);
  const messages = JSON.parse(verify.out).gates.flatMap(
    (g: { findings: { message: string }[] }) =>
      g.findings.map((f) => f.message),
  );
  const asked = messages.filter(
    (m: string) => !/^(JUnit|the test suite)/.test(m),
  );
  expect(asked.sort()).toEqual([
    'criterion criterion:0002/cart-fechado-tem-itens-1 has no test',
    'criterion criterion:0002/cart-reabre-so-fechado-1 has no test',
    'entity:Cart is blocked(implemented)',
    'invariant:Cart/fechado-tem-itens has no test with covers',
    'invariant:Cart/reabre-so-fechado has no test with covers',
    'method:Cart.reopen has no test with covers',
    'method:Cart.reopen is blocked(declared)',
  ]);
}, 90_000);
