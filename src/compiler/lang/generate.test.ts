import { describe, expect, test } from 'bun:test';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DEFAULT_CONVENTIONS } from '../config';
import { checkLang } from './check';
import { SHOP_MONEY } from './__fixtures__/shop';
import { EMPTY_IR } from '../diff';
import { posix } from 'node:path';
import { regionsOf } from '../delta/splice';
import { renderText } from '../delta/render';
import { pascalOfSnake } from '../delta/schema';
import { generateModule, loadModuleText } from './generate';
import type { IR } from '../../contracts/ir';

const module = { name: 'shop', path: 'shop', text: 'shop.agentic' };

function checked(source: string) {
  const r = checkLang(source, { file: 'shop/shop.agentic' });
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return r;
}

function generate(codeIR: IR, files = new Map<string, string>()) {
  return generateModule({
    module,
    text: checked(SHOP_MONEY),
    codeIR,
    files,
    allowRemove: false,
    conventions: DEFAULT_CONVENTIONS,
  });
}

const codeOf = (fn: () => unknown): unknown => {
  try {
    fn();
  } catch (error) {
    return (error as { code?: string }).code;
  }
  return undefined;
};

describe('generateModule', () => {
  test('writes every file of a text module with no code, under the module folder', () => {
    const result = generate(EMPTY_IR);
    const paths = result.write.map((w) => w.path);
    expect(paths).toContain('shop/operators/cart.operator.ts');
    expect(paths.every((p) => p.startsWith('shop/'))).toBe(true);
    expect(result.remove).toEqual([]);
    expect(result.changed.length).toBeGreaterThan(0);
  });

  test('writes nothing when the code already equals the text', () => {
    const result = generate(checked(SHOP_MONEY).ir);
    expect(result.write).toEqual([]);
    expect(result.changed).toEqual([]);
  });

  test('writes nothing, and does not refuse, when the code equals the text and its files exist', () => {
    const first = generate(EMPTY_IR);
    const files = new Map(first.write.map((w) => [w.path, w.content]));
    expect(generate(checked(SHOP_MONEY).ir, files).write).toEqual([]);
  });

  test('refuses a removed item (code has more than the text)', () => {
    const more = checked(
      SHOP_MONEY + '\nentity Extra "Extra." {\n  states on\n}\n',
    ).ir;
    expect(codeOf(() => generate(more))).toBe('lang.generate-unsupported');
  });

  test('refuses a modified item whose code has no source file', () => {
    const other = checked(
      SHOP_MONEY.replace('states open | closed', 'states open | closed | gone'),
    ).ir;
    const run = () => generate(other);
    expect(codeOf(run)).toBe('lang.not-expressible');
    expect(
      String(
        (() => {
          try {
            run();
          } catch (e) {
            return (e as Error).message;
          }
        })(),
      ),
    ).toContain('entity:Cart');
  });
});

const EXTRA = '\nentity Extra "Extra." {\n  states on\n}\n';

/** The code of a text, as `generate` would have left it: its files and its IR with sources pointing at them. */
function codeOfText(source: string, rename: Record<string, string> = {}) {
  const t = checked(source);
  const rendered = renderText(t.delta, t.extras, {
    conventions: DEFAULT_CONVENTIONS,
  });
  const files = new Map(
    rendered.map((f) => {
      const path = posix.join('shop', f.path);
      return [rename[path] ?? path, f.content];
    }),
  );
  const where = new Map<string, string>();
  for (const [path, content] of files)
    for (const key of regionsOf(content).keys()) {
      const m = /^class:(.+):decorators$/.exec(key);
      if (m) where.set(m[1]!, path);
    }
  const at = (cls: string): string => `${where.get(cls)}:1`;
  const ir: IR = {
    ...t.ir,
    entities: t.ir.entities.map((e) => ({
      ...e,
      source: at(e.name),
      methods: e.methods.map((m) => ({ ...m, source: at(e.name) })),
    })),
    events: t.ir.events.map((e) => ({ ...e, source: at(e.name) })),
    useCases: t.ir.useCases.map((u) => ({
      ...u,
      source: at(pascalOfSnake(u.name)),
    })),
    operators: t.ir.operators.map((o) => ({
      ...o,
      source: at('CartOperator'),
    })),
    valueObjects: t.ir.valueObjects?.map((v) => ({ ...v, source: at(v.name) })),
  };
  return { files, ir };
}

function over(
  code: ReturnType<typeof codeOfText>,
  text: string,
  files = code.files,
) {
  return generateModule({
    module,
    text: checked(text),
    codeIR: code.ir,
    files,
    allowRemove: false,
    conventions: DEFAULT_CONVENTIONS,
  });
}

const messageOf = (fn: () => unknown): string => {
  try {
    fn();
  } catch (error) {
    return (error as Error).message;
  }
  return '';
};

describe('generateModule over code', () => {
  test('writes the file of a new item whole when it shares no file with existing items', () => {
    const result = over(codeOfText(SHOP_MONEY), SHOP_MONEY + EXTRA);
    expect(result.write.map((w) => w.path)).toEqual(['shop/domain/extra.ts']);
    expect(result.changed).toEqual(['entity:Extra']);
  });

  test('appends a new class to the rendered file that exists, ignoring case', () => {
    const code = codeOfText(SHOP_MONEY);
    const files = new Map(code.files).set(
      'shop/domain/EXTRA.ts',
      'export {};\n',
    );
    const [only] = over(code, SHOP_MONEY + EXTRA, files).write;
    expect(only!.path).toBe('shop/domain/EXTRA.ts');
    expect(only!.content).toContain('export {};');
    expect(only!.content).toContain('export class Extra');
  });

  test('adds a new event to the file of an existing event when the rendered file is absent', () => {
    const code = codeOfText(SHOP_MONEY, {
      'shop/domain/cart.events.ts': 'shop/domain/closed.ts',
    });
    const text =
      SHOP_MONEY + '\nevent CartOpened of Cart "Aberto." {\n  at: string\n}\n';
    const result = over(code, text);
    expect(result.write.map((w) => w.path)).toEqual(['shop/domain/closed.ts']);
    expect(result.write[0]!.content).toContain('export class CartOpened');
    expect(result.write[0]!.content).toContain('const cartOpenedPayload');
    expect(result.write[0]!.content).toContain('export class CartClosed');
  });

  test('a method that differs only in formatting keeps the user formatting; the changed region is replaced', () => {
    const code = codeOfText(SHOP_MONEY);
    const cart = code.files.get('shop/domain/cart.ts')!;
    const files = new Map(code.files).set(
      'shop/domain/cart.ts',
      cart.replace('close(): void {', 'close() : void  {'),
    );
    const text = SHOP_MONEY.replace('"Fecha o carrinho."', '"Fecha já."');
    const [only] = over(code, text, files).write;
    expect(only!.content).toContain('close() : void  {');
    expect(only!.content).toContain("description: 'Fecha já.'");
  });

  test.each([
    [
      'a use-case rule',
      (ir: IR) => ({
        ...ir,
        useCases: ir.useCases.map((u) => ({
          ...u,
          invariants: [
            {
              id: 'invariant:close_cart/r',
              text: 'r',
              on: null,
              source: 'x:1',
            },
          ],
        })),
      }),
      'invariant:close_cart/r',
    ],
    [
      'a value-object rule',
      (ir: IR) => ({
        ...ir,
        valueObjects: ir.valueObjects!.map((v) => ({
          ...v,
          invariants: [
            { id: 'invariant:Money/r', text: 'r', on: null, source: 'x:1' },
          ],
        })),
      }),
      'invariant:Money/r',
    ],
    [
      'operator limits',
      (ir: IR) => ({
        ...ir,
        operators: ir.operators.map((o) => ({
          ...o,
          limits: { ...o.limits, maxSteps: 3 },
        })),
      }),
      'operator:cart-operator',
    ],
    [
      'operator timeout',
      (ir: IR) => ({
        ...ir,
        operators: ir.operators.map((o) => ({
          ...o,
          limits: { ...o.limits, timeoutMs: 1 },
        })),
      }),
      'operator:cart-operator',
    ],
    [
      'operator model',
      (ir: IR) => ({
        ...ir,
        operators: ir.operators.map((o) => ({ ...o, model: 'big' })),
      }),
      'operator:cart-operator',
    ],
  ])(
    'refuses %s in the code with lang.not-expressible and the id',
    (_name, change, id) => {
      const code = codeOfText(SHOP_MONEY);
      const run = () => over({ ...code, ir: change(code.ir) }, SHOP_MONEY);
      expect(codeOf(run)).toBe('lang.not-expressible');
      expect(messageOf(run)).toContain(id);
    },
  );

  test('ignores an adapter of the code, which the text cannot declare', () => {
    const code = codeOfText(SHOP_MONEY);
    const adapter = {
      id: 'adapter:A',
      name: 'A',
      module: 'shop',
      description: 'a',
      implements: 'P',
      source: 'shop/a.ts:1',
    };
    const result = over(
      { ...code, ir: { ...code.ir, adapters: [adapter] } } as never,
      SHOP_MONEY,
    );
    expect(result.write).toEqual([]);
  });
});

describe('loadModuleText', () => {
  async function load(source: string, name = 'shop') {
    const root = await mkdtemp(join(tmpdir(), 'lang-text-'));
    try {
      await mkdir(join(root, 'shop'));
      await writeFile(join(root, 'shop/shop.agentic'), source);
      return await loadModuleText(root, { ...module, name });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  }

  test('returns the checked text of <module.path>/<text>', async () => {
    const r = await load(SHOP_MONEY);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.ir.modules[0]!.path).toBe('shop');
  });

  test('refuses a text whose module is not the config name', async () => {
    const r = await load(SHOP_MONEY.replace('module shop', 'module loja'));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors[0]!.code).toBe('lang.module-mismatch');
  });

  test('passes the language errors through', async () => {
    const r = await load('module shop\nwat');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors[0]!.code).toBe('lang.syntax');
  });

  test('a missing file is lang.file-unreadable', async () => {
    const root = await mkdtemp(join(tmpdir(), 'lang-text-'));
    try {
      const r = await loadModuleText(root, module);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.errors[0]!.code).toBe('lang.file-unreadable');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
