import { afterAll, describe, expect, test } from 'bun:test';
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { SHOP_MONEY } from '../lang/__fixtures__/shop';
import type { DiffItem } from '../diff';
import { checkLang } from '../lang/check';
import type { ResolvedConfig } from '../config';
import { criteriaFromExamples, writeDraft } from './draft';
import { MOTIVO_PLACEHOLDER } from './proposal';

const TEXT = `module shop

entity Cart "A cart." {
  states open | closed

  rule has-lines "A cart closes with a line."
    example given "an empty cart" when "it is closed" then "closing is rejected"
    example given "a cart with a line" when "it is closed" then "it closes"
}

entity Order "An order." {
  states open | closed

  rule has-lines "An order closes with a line."
    example given "an \\"empty\\" order é" when "closed" then "rejected"
}
`;

const delta = (source: string) => {
  const r = checkLang(source);
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return r.delta;
};

const item = (
  id: string,
  kind: DiffItem['kind'],
  module = 'shop',
): DiffItem => ({
  id,
  kind,
  classification: 'behavioral',
  module,
});

describe('criteriaFromExamples', () => {
  const texts = new Map([['shop', delta(TEXT)]]);

  test('one criterion per example of each added or modified rule, in text order', () => {
    const got = criteriaFromExamples(
      [item('invariant:Cart/has-lines', 'added')],
      texts,
    );
    expect(got.map((c) => c.id)).toEqual([
      'cart-has-lines-1',
      'cart-has-lines-2',
    ]);
    expect(got[0]).toEqual({
      id: 'cart-has-lines-1',
      covers: ['invariant:Cart/has-lines'],
      given: 'an empty cart',
      when: 'it is closed',
      // eslint-disable-next-line unicorn/no-thenable
      then: 'closing is rejected',
      manual: false,
    });
  });

  test('a modified rule gives its current examples', () => {
    const got = criteriaFromExamples(
      [item('invariant:Order/has-lines', 'modified')],
      texts,
    );
    expect(got.map((c) => c.given)).toEqual(['an "empty" order é']);
  });

  test('a removed rule, a non-rule item and a module without text give nothing', () => {
    expect(
      criteriaFromExamples(
        [
          item('invariant:Cart/has-lines', 'removed'),
          item('entity:Cart', 'added'),
          item('invariant:Cart/has-lines', 'added', 'other'),
        ],
        texts,
      ),
    ).toEqual([]);
  });

  test('the same rule id in two entities gives different criterion ids', () => {
    const got = criteriaFromExamples(
      [
        item('invariant:Cart/has-lines', 'added'),
        item('invariant:Order/has-lines', 'added'),
      ],
      texts,
    );
    expect(new Set(got.map((c) => c.id)).size).toBe(3);
  });

  test('entities that differ only in case give the same id once: the second falls back to criterion-<k>', () => {
    const two = structuredClone(delta(TEXT));
    two.entities[1]!.name = 'CART';
    two.entities[1]!.invariants![0]!.id = 'has-lines';
    const got = criteriaFromExamples(
      [
        item('invariant:Cart/has-lines', 'added'),
        item('invariant:CART/has-lines', 'added'),
      ],
      new Map([['shop', two]]),
    );
    expect(got.map((c) => c.id)).toEqual([
      'cart-has-lines-1',
      'criterion-2',
      'cart-has-lines-2',
    ]);
  });

  test('a rule id that is not kebab-case gives criterion-<k>, counted over the whole draft', () => {
    const bad = structuredClone(delta(TEXT));
    bad.entities[0]!.invariants![0]!.id = 'Not_Kebab';
    const got = criteriaFromExamples(
      [
        item('invariant:Order/has-lines', 'added'),
        item('invariant:Cart/Not_Kebab', 'added'),
      ],
      new Map([['shop', bad]]),
    );
    expect(got.map((c) => c.id)).toEqual([
      'criterion-1',
      'criterion-2',
      'order-has-lines-1',
    ]);
  });
});

describe('compile --draft-change from a text', () => {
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
    return { code: r.exitCode, err: r.stderr.toString() };
  };
  const fill = async (path: string) => {
    const file = join(dir, path);
    const raw = await readFile(file, 'utf8');
    await writeFile(file, raw.replace(MOTIVO_PLACEHOLDER, 'Because.'));
  };
  const RULE = `    rule fecha-com-itens "Fecha só com itens."
      example given "um carrinho \\"vazio\\" é" when "fechado" then "rejeita: não"
      example given "um carrinho com linha" when "fechado" then "fecha"
`;

  test('two examples of a rule added to Cart.close become two criteria the verify asks tests for', async () => {
    await mkdir(join(ROOT, '.tmp'), { recursive: true });
    dir = await mkdtemp(join(ROOT, '.tmp', 'draft-'));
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

    await writeFile(
      join(dir, 'shop/shop.agentic'),
      SHOP_MONEY.replace(
        '    emits CartClosed\n  }',
        `    emits CartClosed\n${RULE}  }`,
      ),
    );
    expect(run('generate').code).toBe(0);
    expect(run('compile', '--draft-change', 'regra').code).toBe(0);
    const raw = await readFile(
      join(dir, 'changes/0002-regra/proposal.md'),
      'utf8',
    );
    expect(raw).toContain('id: "cart-fecha-com-itens-1"');
    expect(raw).toContain('id: "cart-fecha-com-itens-2"');
    expect(raw).toContain('covers: ["invariant:Cart/fecha-com-itens"]');
    expect(raw).toContain('given: "um carrinho \\"vazio\\" é"');

    const verified = run('verify', '0002');
    expect(verified.code).toBe(1);
    expect(verified.err.match(/verify\.criterion-untested/g)).toHaveLength(2);

    await fill('changes/0002-regra/proposal.md');
    expect(run('compile').code).toBe(0);
  }, 60_000);
});

describe('writeDraft', () => {
  test('a draft the proposal parser rejects is refused before anything is written', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'agentic-draft-'));
    try {
      const r = checkLang(TEXT);
      if (!r.ok) throw new Error('text');
      const blank = structuredClone(r.delta);
      for (const e of blank.entities)
        for (const i of e.invariants ?? [])
          for (const x of i.examples ?? []) x.when = '';
      const config = { outRoot: dir, changesDir: 'changes' } as ResolvedConfig;
      await expect(
        writeDraft(config, r.ir, null, [], 'x', new Map([['shop', blank]])),
      ).rejects.toMatchObject({
        code: 'proposal.criterion-given-when-missing',
        message: expect.stringContaining(
          '--draft-change: the draft is invalid',
        ),
      });
      expect(await readdir(dir)).toEqual([]);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
