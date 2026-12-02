import { describe, expect, test } from 'bun:test';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, posix } from 'node:path';
import { DEFAULT_CONVENTIONS } from '../config';
import { checkLang } from './check';
import { SHOP_MONEY, SHOP_OPERATOR } from './__fixtures__/shop';
import { EMPTY_IR } from '../diff';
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

const messageOf = (fn: () => unknown): string => {
  try {
    fn();
  } catch (error) {
    return (error as Error).message;
  }
  return '';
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
    expect(messageOf(run)).toContain('entity:Cart');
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
    ports: t.ir.ports?.map((p) => ({ ...p, source: at(p.name) })),
    operators: t.ir.operators.map((o) => ({
      ...o,
      source: at(
        `${pascalOfSnake(o.name.replace(/-operator$/, '').replace(/-/g, '_'))}Operator`,
      ),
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

describe('generateModule over code, regions', () => {
  const CART = 'shop/domain/cart.ts';
  const rule =
    '    rule fechado-tem-itens "Um carrinho só fecha com ao menos uma linha." example given "a" when "b" then "c"\n';
  const MOVED = SHOP_MONEY.replace(
    /  rule fechado[^\n]*\n[^\n]*\n\n/,
    '',
  ).replace('    emits CartClosed\n  }', `    emits CartClosed\n${rule}  }`);
  const withFile = (
    code: ReturnType<typeof codeOfText>,
    path: string,
    edit: (s: string) => string,
  ) => new Map(code.files).set(path, edit(code.files.get(path)!));
  const contentOf = (r: ReturnType<typeof over>, path: string) =>
    r.write.find((w) => w.path === path)!.content;

  test('a rule that moves from the entity to a method appears once', () => {
    const code = codeOfText(SHOP_MONEY);
    const out = contentOf(over(code, MOVED), CART);
    expect(out.split('fechado-tem-itens')).toHaveLength(2);
    expect(regionsOf(out).get('method:Cart.close:decorators')!.text).toContain(
      'fechado-tem-itens',
    );
    expect(
      over({ ...code, ir: codeOfText(MOVED).ir }, MOVED, new Map([[CART, out]]))
        .write,
    ).toEqual([]);
  });

  test('a decorator-only change keeps a hand-written signature and body', () => {
    const code = codeOfText(SHOP_MONEY);
    const hand =
      'async close(): Promise<void> {\n    await Promise.resolve();\n  }';
    const files = withFile(code, CART, (c) =>
      c.replace('close(): void {\n    return notImplemented();\n  }', hand),
    );
    const out = contentOf(
      over(
        code,
        SHOP_MONEY.replace('"Fecha o carrinho."', '"Fecha já."'),
        files,
      ),
      CART,
    );
    expect(out).toContain(hand);
    expect(out).toContain("description: 'Fecha já.'");
  });

  test('the signature is replaced when static changes', () => {
    const code = codeOfText(SHOP_MONEY);
    const text = SHOP_MONEY.replace('static open(id', 'open(id');
    const out = contentOf(over(code, text), CART);
    expect(out).not.toContain('static open');
    expect(out).toContain('open(id: string): Cart {');
  });

  describe('parameters follow the text', () => {
    const OPEN =
      'static open(id: string): Cart {\n    return notImplemented();\n  }';
    const hand =
      'static async open(id: string): Promise<Cart> {\n    return Promise.resolve(new Cart(id));\n  }';
    const handFiles = (code: ReturnType<typeof codeOfText>) =>
      withFile(code, CART, (c) => c.replace(OPEN, hand));
    const code = codeOfText(SHOP_MONEY);

    test('a parameter added in the text replaces the list only; a second run writes nothing', () => {
      const text = SHOP_MONEY.replace(
        'open(id: string)',
        'open(id: string, owner: string)',
      );
      const files = handFiles(code);
      const r = over(code, text, files);
      const out = contentOf(r, CART);
      expect(out).toContain(
        'static async open(id: string, owner: string): Promise<Cart> {\n    return Promise.resolve(new Cart(id));\n  }',
      );
      expect(r.hints).toEqual([]);
      const next = { ...code, ir: codeOfText(text).ir };
      expect(over(next, text, new Map(files).set(CART, out)).write).toEqual([]);
    });

    test('a parameter the body uses that the text drops leaves the file alone and says so', () => {
      const text = SHOP_MONEY.replace('open(id: string)', 'open(key: string)');
      const r = over(code, text, handFiles(code));
      expect(r.write).toEqual([]);
      expect(r.hints).toEqual([
        'hint: method:Cart.open parameters differ from the text; code (id: string) text (key: string); the body uses id, edit it by hand',
      ]);
    });

    test('the same parameters formatted differently write nothing', () => {
      const files = withFile(code, CART, (c) =>
        c.replace('open(id: string)', 'open(\n    id: string,\n  )'),
      );
      const r = over(code, SHOP_MONEY, files);
      expect(r.write).toEqual([]);
      expect(r.hints).toEqual([]);
    });

    test('a nameless class in the file does not stop the parameters from following the text', () => {
      const text = SHOP_MONEY.replace(
        'open(id: string)',
        'open(id: string, owner: string)',
      );
      const files = withFile(
        code,
        CART,
        (c) => `export default class {}\n${c}`,
      );
      expect(contentOf(over(code, text, files), CART)).toContain(
        'open(id: string, owner: string): Cart',
      );
    });

    test('a method the code lists but its file no longer declares is left alone', () => {
      const files = withFile(code, CART, (c) =>
        c.replace(OPEN, 'readonly open = 1;'),
      );
      const r = over(code, SHOP_MONEY, files);
      expect(r.write).toEqual([]);
      expect(r.hints).toEqual([]);
    });

    test('a parameter the body does not use may be renamed', () => {
      const text = SHOP_MONEY.replace('open(id: string)', 'open(key: string)');
      expect(contentOf(over(code, text), CART)).toContain(
        'open(key: string): Cart',
      );
    });
  });

  test('an unparsable file of the module is named in the error', () => {
    const code = codeOfText(SHOP_MONEY);
    const files = withFile(code, CART, () => 'class {{{');
    const run = () =>
      over(code, SHOP_MONEY.replace('"Um carrinho."', '"Outro."'), files);
    expect(messageOf(run)).toContain(CART);
  });

  test('a value object gets its props interface and decorators replaced', () => {
    const code = codeOfText(SHOP_MONEY);
    const text = SHOP_MONEY.replace('"Um valor."', '"Valor."').replace(
      '  note?: string\n}',
      '  note?: string\n  currency: string\n}',
    );
    const out = contentOf(over(code, text), 'shop/domain/money.ts');
    expect(out).toContain('readonly currency: string;');
    expect(out).toContain("description: 'Valor.'");
  });

  test('a port and an operator get their decorators replaced', () => {
    const code = codeOfText(SHOP_OPERATOR);
    const text = SHOP_OPERATOR.replace(
      '"Stores products."',
      '"Keeps products."',
    ).replace('"Operates the shop."', '"Runs the shop."');
    const result = over(code, text);
    expect(contentOf(result, 'shop/domain/product-repository.ts')).toContain(
      "description: 'Keeps products.'",
    );
    expect(contentOf(result, 'shop/operators/shop.operator.ts')).toContain(
      "description: 'Runs the shop.'",
    );
  });

  test('a use case whose input constant is missing gets it back before the class', () => {
    const code = codeOfText(SHOP_OPERATOR);
    const path = 'shop/application/create-product.ts';
    const files = withFile(code, path, (c) =>
      c.replace(/export const createProductInput = [\s\S]*?\n\}\);\n/, ''),
    );
    expect(files.get(path)).not.toContain('createProductInput =');
    const text = SHOP_OPERATOR.replace(
      '"Creates a product."',
      '"Makes a product."',
    );
    const out = contentOf(over(code, text, files), path);
    expect(out.indexOf('const createProductInput')).toBeGreaterThan(-1);
    expect(out.indexOf('const createProductInput')).toBeLessThan(
      out.indexOf('export class CreateProduct'),
    );
  });

  test('a new method with a new event import points at the files the classes live in', () => {
    const code = codeOfText(SHOP_MONEY, {
      'shop/domain/cart.ts': 'shop/domain/cart-entity.ts',
      'shop/domain/cart.events.ts': 'shop/domain/closed.ts',
    });
    const text =
      SHOP_MONEY.replace(
        '  static open(id',
        '  reopen() "Reabre." {\n    closed -> open\n    emits CartOpened\n  }\n  static open(id',
      ) + '\nevent CartOpened of Cart "Aberto." {\n  at: string\n}\n';
    const out = contentOf(over(code, text), 'shop/domain/cart-entity.ts');
    expect(out).toContain("import { CartOpened } from './closed';");
  });

  test('hand-written code around the regions survives a replace byte for byte', () => {
    const code = codeOfText(SHOP_MONEY);
    const hand = (c: string) =>
      '// hand note\n' +
      c
        .replace('@AgentEntity', '@Sealed()\n@AgentEntity')
        .replace(
          'AggregateRoot<string> {',
          'AggregateRoot<string> implements Hand {\n  get total(): number {\n    return 1;\n  }\n',
        )
        .replace(/$/, '\nfunction helper(): void {}\n');
    const files = withFile(code, CART, hand);
    const out = contentOf(
      over(code, SHOP_MONEY.replace('"Um carrinho."', '"Outro."'), files),
      CART,
    );
    expect(out).toBe(
      files
        .get(CART)!
        .replace("description: 'Um carrinho.'", "description: 'Outro.'"),
    );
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
