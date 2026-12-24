import { describe, expect, mock, spyOn, test } from 'bun:test';
import * as fs from 'node:fs/promises';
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
import {
  generateModule,
  loadModuleText,
  moduleFiles,
  untrackedDrift,
} from './generate';
import { isSkeleton } from './remove';
import type { IR } from '../../contracts/ir';

const module = { name: 'shop', path: 'shop', text: 'shop.agentic' };

function checked(source: string) {
  const r = checkLang(source, { file: 'shop/shop.agentic' });
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return r;
}

function generate(codeIR: IR, files = new Map<string, string>(), text = SHOP_MONEY) {
  return generateModule({
    module,
    text: checked(text),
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

  test('refuses a removed item that has no source file (code has more than the text)', () => {
    const more = checked(
      SHOP_MONEY + '\nentity Extra "Extra." {\n  states on\n}\n',
    ).ir;
    expect(codeOf(() => generate(more))).toBe('lang.remove-implemented');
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

const untracked = (
  code: ReturnType<typeof codeOfText>,
  text: string,
  files: ReadonlyMap<string, string> = code.files,
) =>
  untrackedDrift({
    module,
    text: checked(text),
    codeIR: code.ir,
    files,
    conventions: DEFAULT_CONVENTIONS,
  });

const driftOf = (...args: Parameters<typeof untracked>) =>
  untracked(...args).drift;

/** Generates, checks that nothing is left to do and that a second run writes nothing, and returns the files. */
function settle(
  code: ReturnType<typeof codeOfText>,
  text: string,
  files: ReadonlyMap<string, string> = code.files,
) {
  const r = over(code, text, new Map(files));
  const after = new Map(files);
  r.write.forEach((w) => after.set(w.path, w.content));
  expect(driftOf(code, text, after)).toEqual([]);
  expect(over(code, text, after).write).toEqual([]);
  return { after, hints: r.hints, wrote: r.write.map((w) => w.path) };
}

/** What the schemas of a text say, which move with the fields of the values they use. */
const pick = ({ events, useCases }: IR) => ({ events, useCases });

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

  test.each([
    ['public static async open', 'public async open', 'open(id'],
    ['static override open', 'override open', 'open(id'],
    ['public async close', 'public static async close', 'static close('],
    ['close', 'static close', 'static close('],
  ])('static flips alone: %s', (hand, want, method) => {
    const code = codeOfText(SHOP_MONEY);
    const name = hand.split(' ').at(-1)!;
    const files = withFile(code, CART, (c) =>
      c.replace(new RegExp(`(static )?${name}\\(`), `${hand}(`),
    );
    const text = SHOP_MONEY.replace(
      new RegExp(`(static )?${name}\\(`),
      method.replace(/\(.*/, '('),
    );
    const out = contentOf(over(code, text, files), CART);
    expect(out).toContain(`  ${want}(`);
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

    test('a parameter the body uses that the text renames: the list follows, the body stays, and a hint says what is left', () => {
      const text = SHOP_MONEY.replace('open(id: string)', 'open(key: string)');
      const files = handFiles(code);
      const r = over(code, text, files);
      const out = contentOf(r, CART);
      expect(out).toBe(
        files.get(CART)!.replace('open(id: string)', 'open(key: string)'),
      );
      expect(r.hints).toEqual([
        'hint: method:Cart.open parameters changed; the body still uses id, fix it',
      ]);
      const again = over(code, text, new Map(files).set(CART, out));
      expect(again).toMatchObject({ write: [], hints: [] });
    });

    test.each([
      ['removed', '', ''],
      ['retyped', 'id: Money', 'id: Money'],
    ])('a parameter %s in the text', (_, params, want) => {
      const text = SHOP_MONEY.replace('open(id: string)', `open(${params})`);
      const r = over(code, text);
      const out = contentOf(r, CART);
      expect(out).toContain(`static open(${want}): Cart {`);
      expect(out.includes("import { type Money } from './money';")).toBe(
        params !== '',
      );
      expect(r.hints).toEqual([]);
      expect(over(code, text, new Map(code.files).set(CART, out)).write).toEqual(
        [],
      );
    });

    const openAs = (params: string) =>
      SHOP_MONEY.replace('open(id: string)', `open(${params})`);
    /** `open` written by hand, then generated from a text with other parameters. */
    const rewritten = (hand: string, params: string) => {
      const files = withFile(code, CART, (c) => c.replace(OPEN, hand));
      const { after, hints } = settle(code, openAs(params), files);
      const line = /^.*\bopen\([^{]*(\{ a[^{]*)?\{.*$/m.exec(after.get(CART)!)![0];
      return { line: line.trim(), hints };
    };

    test.each([
      // parameters of the code, parameters of the text, the ones after
      ['b: number, a: string', 'a: string, b: number', 'a: string, b: number'],
      ['id: string', 'id?: string', 'id?: string'],
      ['id?: string', 'id: string', 'id: string'],
      ['id: string', '', ''],
      // the text has no word for these: no difference
      ['id: string | null', 'id: string', 'id: string | null'],
      ['id: string | undefined', 'id?: string', 'id: string | undefined'],
      ['id?: string | null', 'id?: string', 'id?: string | null'],
      // but a `?` the text dropped goes
      ['id?: string | null', 'id: string', 'id: string | null'],
      ['id: readonly string[]', 'id: string[]', 'id: readonly string[]'],
      ['id: ReadonlyArray<Money>', 'id: Money[]', 'id: ReadonlyArray<Money>'],
      ['id: Array<string[]>', 'id: string[][]', 'id: Array<string[]>'],
      // they stay when the type changes, or the parameter moves
      ['id: string | null', 'n: number, id: number', 'n: number, id: number | null'],
      ['id: string | null', 'id: number', 'id: number | null'],
      [
        'id: string | null',
        'n: number, id: string',
        'n: number, id: string | null',
      ],
    ])('(%s) with (%s) in the text', (hand, params, want) => {
      const line = (p: string) => `static open(${p}): Cart { return f(); }`;
      expect(rewritten(line(hand), params)).toEqual({
        line: line(want),
        hints: [],
      });
    });

    test.each([
      ['id: readonly string[]', 'id: number[]', 'readonly string[]'],
      ['id: string, by: string | null', 'id: string', 'by: string | null'],
    ])('(%s) with (%s): the hint says what went', (hand, params, gone) => {
      const line = `static open(${hand}): Cart { return f(); }`;
      expect(rewritten(line, params).hints).toEqual([
        `hint: method:Cart.open parameters changed; gone from the code: ${gone}`,
      ]);
    });

    test.each([
      ['{ a }: Money', '`{ a }: Money` is not `name: type`'],
      ["id: string = 'x'", "`id: string = 'x'` is not `name: type`"],
      ['id', '`id` is not `name: type`'],
      ['this: Cart, id: string', '`this: Cart` is not `name: type`'],
      ['...id: string[]', '`...id: string[]` is not `name: type`'],
      ['@In() id: string', '`@In() id: string` is not `name: type`'],
      ['id: string /* key */', 'its parameters have a comment'],
      ['id: string, // key\n  ', 'its parameters have a comment'],
    ])('(%s) is written by hand: not compared, not touched, and said', (hand, why) => {
      const line = `static open(${hand}): Cart { return f(); }`;
      const files = withFile(code, CART, (c) => c.replace(OPEN, line));
      const said = `parameters and return of method Cart.open are not compared with the text: ${why}; check them by hand`;
      for (const text of [SHOP_MONEY, openAs('key: string')]) {
        expect(untracked(code, text, files)).toEqual({
          drift: [],
          warnings: [said],
        });
        const r = over(code, text, files);
        expect(r.write).toEqual([]);
        expect(r.hints).toEqual([`warning: ${said}`]);
      }
    });

    test('an overloaded method is not compared', () => {
      const files = withFile(code, CART, (c) =>
        c.replace(OPEN, `static open(id: number): Cart;\n  ${OPEN}`),
      );
      expect(untracked(code, openAs('key: string'), files)).toEqual({
        drift: [],
        warnings: [
          'parameters and return of method Cart.open are not compared with the text: it has overloads; check them by hand',
        ],
      });
      // `static` is in the IR, so it still follows, in every overload
      const text = SHOP_MONEY.replace('static open(', 'open(');
      const { after } = settle(code, text, files);
      expect(after.get(CART)).not.toContain('static open');
    });

    test.each([
      ["'a' | 'b'", "`'a' | 'b'`"],
      ['Alias', '`Alias`'],
      ['keyof Money', '`keyof Money`'],
      ['string | number', '`string | number`'],
    ])('a type the text cannot say (%s) is left alone, and the other parameters follow', (type, said) => {
      const line = `static open(id: ${type}, n: number): Cart { return f(); }`;
      const files = withFile(code, CART, (c) => c.replace(OPEN, line));
      const { after, hints } = settle(code, openAs('id: string, n: string'), files);
      expect(after.get(CART)).toContain(`open(id: ${type}, n: string): Cart`);
      expect(hints).toEqual([
        `warning: parameter id of method Cart.open is not compared with the text: the text cannot say ${said}; check it by hand`,
      ]);
    });

    test('a type in scope from an index is not imported again', () => {
      const files = withFile(
        code,
        CART,
        (c) => `import { Money } from './index';\n${c}`,
      );
      const { after } = settle(code, openAs('id: Money'), files);
      expect(after.get(CART)).toContain('static open(id: Money): Cart {');
      expect(after.get(CART)).not.toContain("from './money'");
    });

    test.each([
      ['this.id', false],
      ['{ id: 1 }', false],
      ['id.trim()', true],
      ['{ x: id }', true],
      ['{ id }', true],
      ['f() as ns.id', false],
      ['f() as id.T', true],
    ])('%s in the body uses the parameter id: %p', (body, uses) => {
      const hand = `static open(id: string): Cart { return ${body}; }`;
      expect(rewritten(hand, 'key: string').hints).toHaveLength(uses ? 1 : 0);
    });

    test('a decorator between those of the framework does not stop the comparison', () => {
      const files = withFile(code, CART, (c) =>
        c.replace(
          /( {2}@AgentMethod\(\{[^@]*?\}\)\n)( {2}static open)/,
          "$1  @Log()\n  @Invariant({ id: 'x', text: 'y' })\n$2",
        ),
      );
      expect(files.get(CART)).toContain('@Log()');
      expect(driftOf(code, SHOP_MONEY, files)).toEqual([]);
      expect(driftOf(code, openAs('key: string'), files)).toEqual([
        'method:Cart.open parameters',
      ]);
      expect(
        contentOf(over(code, openAs('key: string'), files), CART),
      ).toContain('static open(key: string): Cart {');
    });

    test('the parameters of a port method follow the text', () => {
      const withPort = (params: string) =>
        `${SHOP_MONEY}\nport Carts of Cart "Guarda." {\n  find(${params}): Cart "Acha."\n}\n`;
      const port = codeOfText(withPort('id: string'));
      const r = over(port, withPort('key: string, price: Money'));
      expect(r.write).toHaveLength(1);
      expect(r.write[0]!.content).toContain(
        'abstract find(key: string, price: Money): Promise<Cart>;',
      );
      expect(r.write[0]!.content).toContain("from './money';");
      expect(r.hints).toEqual([]);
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
      expect(r.hints).toEqual([
        'warning: parameters and return of method Cart.open are not compared with the text: the class declares no such method; check them by hand',
      ]);
    });

    test('a parameter the body does not use may be renamed', () => {
      const text = SHOP_MONEY.replace('open(id: string)', 'open(key: string)');
      expect(contentOf(over(code, text), CART)).toContain(
        'open(key: string): Cart',
      );
    });
  });

  describe('the return type follows the text', () => {
    const port = (returns: string) =>
      `\nport Carts of Cart "Guarda." {\n  find(id: string)${returns} "Acha."\n}\n`;
    const TOTAL = '  close() "Fecha o carrinho." {';
    const text = (open: string, total: string, find = ': Cart') =>
      SHOP_MONEY.replace('open(id: string): Cart', `open(id: string)${open}`)
        .replace(TOTAL, `  total()${total} "Soma."\n${TOTAL}`) + port(find);
    const code = codeOfText(text(': Cart', ': number'));
    const CARTS = [...code.files.keys()].find((p) => p.includes('carts'))!;

    test('of a method and of a port, named by the drift and then written', () => {
      const next = text(': Cart[]', ': string', ': Money');
      expect(driftOf(code, next)).toEqual([
        'method:Cart.open return',
        'method:Cart.total return',
        'port:Carts.find return',
      ]);
      const r = over(code, next);
      const cart = contentOf(r, CART);
      expect(cart).toContain('static open(id: string): Cart[] {');
      expect(cart).toContain('total(): string {');
      const carts = contentOf(r, CARTS);
      expect(carts).toContain('abstract find(id: string): Promise<Money>;');
      expect(carts).toContain("import { type Money } from './money';");
      expect(r.hints).toEqual([]);
      const after = new Map(code.files).set(CART, cart).set(CARTS, carts);
      expect(driftOf(code, next, after)).toEqual([]);
      expect(over(code, next, after).write).toEqual([]);
    });

    test.each([
      // the method by hand, the return in the text, the method after
      ['async total(): Promise<number>', ': number', undefined],
      ['async total(): Promise<number>', ': string', 'async total(): Promise<string>'],
      ['public total(): number', ': string', 'public total(): string'],
      ['async total(): Promise<void>', '', undefined],
      ['total(): number', '', 'total(): void'],
      ['total(): number | null', ': number', undefined],
      ['total(): readonly Money[]', ': Money[]', undefined],
    ])('%s with "%s" in the text', (hand, returns, want) => {
      const files = withFile(code, CART, (c) =>
        c.replace('total(): number', hand),
      );
      const next = text(': Cart', returns);
      const r = over(code, next, files);
      expect(r.write).toHaveLength(want === undefined ? 0 : 1);
      const out = r.write[0]?.content ?? files.get(CART)!;
      expect(out).toContain(`  ${want ?? hand} {\n    return notImplemented();`);
      expect(r.hints).toEqual([]);
      expect(driftOf(code, next, new Map(files).set(CART, out))).toEqual([]);
    });

    test.each([
      ['find(id: string): Cart;', 'find(id: string): Money;'],
      [
        'find(id: string): Promise<Cart | null>;',
        'find(id: string): Promise<Money | null>;',
      ],
    ])('a port with %s', (hand, want) => {
      const files = withFile(code, CARTS, (c) =>
        c.replace('find(id: string): Promise<Cart>;', hand),
      );
      const next = text(': Cart', ': number', ': Money');
      if (hand.includes('Cart'))
        expect(driftOf(code, text(': Cart', ': number'), files)).toEqual([]);
      expect(contentOf(over(code, next, files), CARTS)).toContain(want);
    });

    test.each(['total()', 'async total()'])('%s has no return type: not compared, not touched, and said', (hand) => {
      const files = withFile(code, CART, (c) =>
        c.replace('total(): number', hand),
      );
      const said =
        'return of method Cart.total is not compared with the text: it has no type; check it by hand';
      for (const returns of [': number', ': string', '']) {
        const next = text(': Cart', returns);
        expect(untracked(code, next, files)).toEqual({
          drift: [],
          warnings: [said],
        });
        const r = over(code, next, files);
        expect(r.write).toEqual([]);
        expect(r.hints).toEqual([`warning: ${said}`]);
      }
    });

    test('a return that leaves the text leaves no null behind', () => {
      const files = withFile(code, CART, (c) =>
        c.replace('total(): number', 'async total(): Promise<Cart | null>'),
      );
      const { after, hints } = settle(code, text(': Cart', ''), files);
      expect(after.get(CART)).toContain('async total(): Promise<void> {');
      expect(hints).toEqual([
        'hint: method:Cart.total return changed; gone from the code: Cart | null',
      ]);
    });

    test('a return the text cannot say is left alone, and said', () => {
      const files = withFile(code, CARTS, (c) =>
        c.replace('Promise<Cart>', 'Promise<Cart | Line>'),
      );
      const next = text(': Cart', ': number', ': Money');
      expect(untracked(code, next, files)).toEqual({
        drift: [],
        warnings: [
          'return of port Carts.find is not compared with the text: the text cannot say `Cart | Line`; check it by hand',
        ],
      });
      expect(over(code, next, files).write).toEqual([]);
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

  describe('the fields of a value follow the text when nothing else of it changed', () => {
    const MONEY = 'shop/domain/money.ts';
    const code = codeOfText(SHOP_MONEY);
    const NOTE = '  note?: string\n';

    test.each([
      ['renamed', '  remark?: string\n', 'readonly remark?: string;'],
      ['retyped', '  note?: Tag[]\n', 'readonly note?: Tag[];'],
      ['made required', '  note: string\n', 'readonly note: string;'],
      ['added', `${NOTE}  code: string\n`, 'readonly code: string;'],
      ['removed', '', undefined],
    ])('a field %s', (_, fields, line) => {
      const tag = '\nvalue Tag "Etiqueta." {\n  name: string\n}\n';
      const base = codeOfText(SHOP_MONEY + tag);
      const text = SHOP_MONEY.replace(NOTE, fields) + tag;
      // as when no schema uses the value: the IRs are equal
      const same = { ...base, ir: { ...base.ir, ...pick(codeOfText(text).ir) } };
      const hand = '\n\nexport const mine = 1;\n';
      const files = withFile(base, MONEY, (c) => c + hand);
      const r = over(same, text, files);
      const out = contentOf(r, MONEY);
      expect(r.changed).toEqual([]);
      expect(r.write.map((w) => w.path)).toEqual([MONEY]);
      expect(out.endsWith(hand)).toBe(true);
      if (line) expect(out).toContain(line);
      expect(out.includes('note?: string')).toBe(fields.includes(NOTE));
      expect(out.includes("from './tag';")).toBe(fields.includes('Tag'));
      expect(over(same, text, new Map(files).set(MONEY, out)).write).toEqual(
        [],
      );
    });

    test('a nullable field made required loses its `?`, and one made optional needs none', () => {
      const required = SHOP_MONEY.replace(NOTE, '  note: string\n');
      const files = withFile(code, MONEY, (c) =>
        c.replace('note?: string;', 'note?: string | null;'),
      );
      expect(driftOf(code, required, files)).toEqual([
        'valueobject:Money fields',
      ]);
      const { after } = settle(code, required, files);
      expect(after.get(MONEY)).toContain('readonly note: string | null;');
      expect(driftOf(code, SHOP_MONEY, after)).toEqual([]);
    });

    test('the same fields without semicolons write nothing', () => {
      const files = withFile(code, MONEY, (c) => c.replaceAll(';', ''));
      expect(over(code, SHOP_MONEY, files).write).toEqual([]);
    });

    const PROPS = /export interface MoneyProps \{[^}]*\}\n/;
    const FIELDS = '{ amount: number; note?: string }';
    const ADDED = SHOP_MONEY.replace(NOTE, `${NOTE}  code: string\n`);
    const notThis =
      'the class is not `Money extends ValueObject<MoneyProps>`';
    const notPlain = '`MoneyProps` is not one plain interface in shop/domain/money.ts';
    const base = (props: string, type: string) => (c: string) =>
      c
        .replace(PROPS, props)
        .replace('extends ValueObject<MoneyProps>', `extends ${type}`);

    test.each([
      ['inline', base('', `ValueObject<${FIELDS}>`), notThis],
      ['an alias', base(`type P = ${FIELDS};`, 'ValueObject<P>'), notThis],
      [
        'a renamed import',
        base("import { type XProps as P } from './x';", 'ValueObject<P>'),
        notThis,
      ],
      [
        'an argument of a base class',
        base(`export interface MoneyProps ${FIELDS}`, 'Base<"BRL", MoneyProps>'),
        notThis,
      ],
      ['a base class with no type', base('', 'Base'), notThis],
      ['no class at the top of the file', (c: string) => c.replace('class Money', 'class Other'), notThis],
      ['a type', base(`type MoneyProps = ${FIELDS};`, 'ValueObject<MoneyProps>'), notPlain],
      [
        'z.infer',
        base('type MoneyProps = z.infer<typeof schema>;', 'ValueObject<MoneyProps>'),
        notPlain,
      ],
      [
        'an import',
        base("import { type MoneyProps } from './x';", 'ValueObject<MoneyProps>'),
        notPlain,
      ],
      [
        'an interface that extends another',
        base('interface MoneyProps extends B { amount: number }', 'ValueObject<MoneyProps>'),
        notPlain,
      ],
      [
        'an interface in two pieces',
        base(
          'interface MoneyProps { amount: number }\ninterface MoneyProps { note?: string }',
          'ValueObject<MoneyProps>',
        ),
        notPlain,
      ],
      [
        'an interface with an alias',
        (c: string) => `${c}\ntype Other = MoneyProps;\n`,
        'another class or type is built on `MoneyProps`',
      ],
    ])('%s: written by hand, not compared, not touched, and said', (_, edit, why) => {
      const files = withFile(code, MONEY, edit);
      const said = `fields of value Money are not compared with the text: ${why}; check them by hand`;
      for (const text of [SHOP_MONEY, ADDED]) {
        expect(untracked(code, text, files)).toEqual({
          drift: [],
          warnings: [said],
        });
        const r = over(code, text, files);
        expect(r.write.map((w) => w.path)).not.toContain(MONEY);
        expect(r.hints).toEqual([`warning: ${said}`]);
      }
    });

    test('two files with an `interface Props` of their own are two shapes by hand', () => {
      const tag = '\nvalue Tag "Etiqueta." {\n  name: string\n}\n';
      const both = codeOfText(SHOP_MONEY + tag);
      const files = new Map(both.files);
      for (const [path, name] of [
        [MONEY, 'Money'],
        ['shop/domain/tag.ts', 'Tag'],
      ] as const)
        files.set(path, files.get(path)!.replaceAll(`${name}Props`, 'Props'));
      const found = untracked(both, SHOP_MONEY + tag, files);
      expect(found.drift).toEqual([]);
      expect(found.warnings).toHaveLength(2);
    });

    test('an interface that a class of another file is built on is not changed for one value', () => {
      const files = new Map(code.files).set(
        'shop/domain/coin.ts',
        "import { type MoneyProps } from './money';\nclass Coin extends ValueObject<MoneyProps> {}\n",
      );
      expect(untracked(code, ADDED, files).warnings).toHaveLength(1);
      // naming it is no reason to stop
      files.set('shop/domain/coin.ts', "export { type MoneyProps } from './money';\n");
      expect(untracked(code, ADDED, files).warnings).toEqual([]);
    });

    test.each([
      ['type Rest = { a: string } & MoneyProps', 1],
      ['type Keys = { [K in keyof MoneyProps]: K }', 1],
      ['interface Coin extends MoneyProps {}', 1],
      ['function f() { type P = MoneyProps; }', 1],
      ['// extends the idea of MoneyProps', 0],
      ['const s = "type X = MoneyProps"', 0],
      ['export type Cur = "BRL"\nexport const f = (p: MoneyProps) => p', 0],
      ['type Box = { props: MoneyProps }', 0],
      ['class Coin implements MoneyProps {}', 0],
      ['type MoneyProps = { other: string }', 0],
    ])('%s in another file: built on the interface %d times', (line, times) => {
      const files = new Map(code.files).set('shop/domain/coin.ts', `${line}\n`);
      expect(untracked(code, ADDED, files).warnings).toHaveLength(times);
    });

    test('a member with no name stays, and the fields still follow', () => {
      const files = withFile(code, MONEY, (c) =>
        c.replace('note?: string;', 'note?: string;\n  [key: string]: unknown;'),
      );
      const { after, hints } = settle(code, ADDED, files);
      expect(after.get(MONEY)).toContain('[key: string]: unknown;');
      expect(after.get(MONEY)).toContain('readonly code: string;');
      expect(hints).toEqual([]);
    });

    test.each([
      'amount(): number',
      'get amount(): number',
      "'amount'(): number",
      "['amount']: number",
    ])('a member by hand with the name of a field (%s): not compared, not touched, and said', (member) => {
      const files = withFile(code, MONEY, (c) =>
        c.replace('readonly amount: number', member),
      );
      expect(files.get(MONEY)).toContain(member);
      const said = `fields of value Money are not compared with the text: \`${member};\` is not \`name: type\`; check them by hand`;
      for (const text of [SHOP_MONEY, ADDED]) {
        expect(untracked(code, text, files)).toEqual({
          drift: [],
          warnings: [said],
        });
        const r = over(code, text, files);
        expect(r.write.map((w) => w.path)).not.toContain(MONEY);
        expect(r.hints).toEqual([`warning: ${said}`]);
      }
    });

    test('a description that changes keeps fields written by hand', () => {
      const files = withFile(code, MONEY, base('', `ValueObject<${FIELDS}>`));
      const text = SHOP_MONEY.replace('"Um valor."', '"Valor."');
      const out = contentOf(over(code, text, files), MONEY);
      expect(out).toContain("description: 'Valor.'");
      expect(out).toContain(`extends ValueObject<${FIELDS}>`);
    });

    test('a field the text cannot say is left alone, and the others follow', () => {
      const files = withFile(code, MONEY, (c) =>
        c
          .replace('note?: string;', "note?: 'a' | 'b';")
          .replace('amount: number;', 'amount;\n  old: string | null;'),
      );
      const { after, hints } = settle(code, ADDED, files);
      expect(PROPS.exec(after.get(MONEY)!)![0]).toBe(`export interface MoneyProps {
  readonly amount;
  readonly note?: 'a' | 'b';
  readonly code: string;
}
`);
      expect(hints).toEqual([
        'hint: valueobject:Money fields changed; gone from the code: old: string | null',
        'warning: field amount of value Money is not compared with the text: it has no type; check it by hand',
        "warning: field note of value Money is not compared with the text: the text cannot say `'a' | 'b'`; check it by hand",
      ]);
    });

    // --- what is written by hand ---
    test('the order of the fields is not drift', () => {
      const files = withFile(code, MONEY, (c) =>
        c.replace(
          /( {2}readonly amount: number;\n)( {2}readonly note\?: string;\n)/,
          '$2$1',
        ),
      );
      expect(files.get(MONEY)).not.toBe(code.files.get(MONEY));
      expect(driftOf(code, SHOP_MONEY, files)).toEqual([]);
      expect(over(code, SHOP_MONEY, files).write).toEqual([]);
    });

    test('comments and members that are not fields are kept; what goes is named in the hint', () => {
      const files = withFile(code, MONEY, (c) =>
        c.replace(
          PROPS,
          `export interface MoneyProps {
  /** In cents. */
  amount: string | null; // never negative
  // Shown to the customer.
  readonly note?: string; // short
  /** By hand. */
  format(): string;
}
`,
        ),
      );
      const { after, hints } = settle(code, SHOP_MONEY.replace(NOTE, ''), files);
      expect(PROPS.exec(after.get(MONEY)!)![0]).toBe(`export interface MoneyProps {
  /** In cents. */
  amount: number | null; // never negative
  /** By hand. */
  format(): string;
}
`);
      expect(hints).toEqual([
        'hint: valueobject:Money fields changed; gone from the code: // Shown to the customer. readonly note?: string; // short',
      ]);
    });

    test('a file with CRLF lines stays so', () => {
      const files = withFile(code, MONEY, (c) => c.replaceAll('\n', '\r\n'));
      const out = settle(code, ADDED, files).after.get(MONEY)!;
      expect(out).toContain('readonly code: string;\r\n}');
      expect(out.replaceAll('\r\n', '')).not.toContain('\n');
    });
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

describe('generateModule, removal', () => {
  const CART = 'shop/domain/cart.ts';
  const refused = (fn: () => unknown): string => {
    try {
      fn();
    } catch (error) {
      const e = error as { code?: string; message: string };
      return `${e.code}: ${e.message}`;
    }
    return 'no error';
  };
  /** The code of `text + extra`, generated from `text`: the extra is what left the business text. */
  const dropping = (
    text: string,
    extra: string,
    edit: (files: Map<string, string>) => void = () => {},
    allowRemove = false,
  ) => {
    const code = codeOfText(text + extra);
    edit(code.files);
    return () =>
      generateModule({
        module,
        text: checked(text),
        codeIR: code.ir,
        files: code.files,
        allowRemove,
        conventions: DEFAULT_CONVENTIONS,
      });
  };
  const body =
    (path: string, from: string, to: string) => (f: Map<string, string>) => {
      const c = f.get(path)!;
      expect(c).toContain(from);
      f.set(path, c.replace(from, to));
    };

  const OPEN = 'static open(id: string): Cart "Abre um carrinho."';
  const NO_OPEN = SHOP_MONEY.replace(`  ${OPEN}\n`, '');
  const SKELETON_OPEN =
    'static open(id: string): Cart {\n    return notImplemented();';

  test('a skeleton method with parameters leaves the text and the file loses it', () => {
    const code = codeOfText(SHOP_MONEY);
    const result = generateModule({
      module,
      text: checked(NO_OPEN),
      codeIR: code.ir,
      files: code.files,
      allowRemove: false,
      conventions: DEFAULT_CONVENTIONS,
    });
    const out = result.write.find((w) => w.path === CART)!.content;
    expect(out).not.toContain('open(');
    expect(out).toContain('close(): void');
    expect(result.changed).toContain('method:Cart.open');
    expect(result.remove).toEqual([]);
  });

  const run = (
    text: string,
    files: Map<string, string>,
    ir: IR,
    allowRemove = false,
  ) =>
    generateModule({
      module,
      text: checked(text),
      codeIR: ir,
      files,
      allowRemove,
      conventions: DEFAULT_CONVENTIONS,
    });

  test('a method with a written body is refused with its id and nothing is written; --allow-remove removes it', () => {
    const code = codeOfText(SHOP_MONEY);
    body(
      CART,
      SKELETON_OPEN,
      'static open(id: string): Cart {\n    return new Cart(id);',
    )(code.files);
    const message = refused(() => run(NO_OPEN, code.files, code.ir));
    expect(message).toStartWith('lang.remove-implemented: ');
    expect(message).toContain('method:Cart.open');
    const out = run(NO_OPEN, code.files, code.ir, true).write.find(
      (w) => w.path === CART,
    )!;
    expect(out.content).not.toContain('new Cart(id)');
  });

  const EXTRA_ENTITY =
    '\nentity Extra "Extra." {\n  states on\n  ping() "Pings."\n}\n';
  const EXTRA = 'shop/domain/extra.ts';

  test('an entity of skeleton methods goes, its file is deleted, and nothing else is rewritten', () => {
    const result = dropping(SHOP_MONEY, EXTRA_ENTITY)();
    expect(result.remove).toEqual([EXTRA]);
    expect(result.write).toEqual([]);
    expect(result.changed).toContain('entity:Extra');
  });

  test('an entity with one more member is refused; --allow-remove removes the class whole', () => {
    const add = body(EXTRA, 'export class Extra', 'export class Extra');
    const getter = (f: Map<string, string>) => {
      add(f);
      f.set(
        EXTRA,
        f
          .get(EXTRA)!
          .replace(
            /(export class Extra [^{]*\{)/,
            '$1\n  get total(): number {\n    return 1;\n  }\n',
          ),
      );
    };
    const message = refused(dropping(SHOP_MONEY, EXTRA_ENTITY, getter));
    expect(message).toStartWith('lang.remove-implemented: ');
    expect(message).toContain('entity:Extra');
    const result = dropping(SHOP_MONEY, EXTRA_ENTITY, getter, true)();
    expect(result.remove).toEqual([EXTRA]);
  });

  test('an entity whose method has a written body is refused', () => {
    const hand = body(EXTRA, 'return notImplemented();', 'return undefined;');
    const message = refused(dropping(SHOP_MONEY, EXTRA_ENTITY, hand));
    expect(message).toContain('entity:Extra');
    expect(message).not.toContain('method:Extra.ping');
  });

  test.each([
    [
      'inside the class',
      (c: string) =>
        c.replace(/(export class Extra [^{]*\{)/, '$1\n  // TODO: migrar\n'),
    ],
    [
      'above a statement of a method',
      (c: string) =>
        c.replace(
          'return notImplemented();',
          '// note\n    return notImplemented();',
        ),
    ],
    [
      'as a JSDoc on the class',
      (c: string) =>
        c.replace('@AgentEntity', '/** Regra legada. */\n@AgentEntity'),
    ],
    [
      'as a comment on a method',
      (c: string) => c.replace('ping()', '/** Pings. */\n  ping()'),
    ],
  ])(
    'a comment %s is hand-written: refused; --allow-remove removes it',
    (_, change) => {
      const hand = (f: Map<string, string>) => {
        const c = f.get(EXTRA)!;
        expect(change(c)).not.toBe(c);
        f.set(EXTRA, change(c));
      };
      expect(refused(dropping(SHOP_MONEY, EXTRA_ENTITY, hand))).toContain(
        'entity:Extra',
      );
      expect(dropping(SHOP_MONEY, EXTRA_ENTITY, hand, true)().remove).toEqual([
        EXTRA,
      ]);
    },
  );

  test.each([
    [
      'a property in place of a method',
      'ping(): void {\n    return notImplemented();\n  }',
      'ping = () => 1;',
    ],
    [
      'an overload signature',
      '  @AgentMethod({',
      '  ping(): void;\n  @AgentMethod({',
    ],
    [
      'a call to another function',
      'return notImplemented();',
      'return other();',
    ],
  ])('an entity with %s is refused', (_, from, to) => {
    const hand = body(EXTRA, from, to);
    expect(refused(dropping(SHOP_MONEY, EXTRA_ENTITY, hand))).toContain(
      'entity:Extra',
    );
  });

  test('a comment after the class is not part of it; an anonymous class before it does not stop the lookup', () => {
    const tail = (f: Map<string, string>) =>
      f.set(
        EXTRA,
        `export default class {}\n${f.get(EXTRA)!}// something else, below\n`,
      );
    expect(dropping(SHOP_MONEY, EXTRA_ENTITY, tail)().write).toHaveLength(1);
  });

  test('isSkeleton: a class that is not in the file is not a skeleton, and an unknown kind throws', () => {
    const ir = codeOfText(SHOP_MONEY).ir;
    expect(
      isSkeleton('export class Other {}', 'entity:Extra', 'Extra', ir),
    ).toBe(false);
    expect(() => isSkeleton('export class A {}', 'adapter:A', 'A', ir)).toThrow(
      'Unhandled kind: adapter',
    );
  });

  test('the rule of a removed entity goes with it', () => {
    const extra =
      '\nentity Extra "Extra." {\n  states on\n  rule extra-rule "Extra." example given "a" when "b" then "c"\n}\n';
    const result = dropping(SHOP_MONEY, extra)();
    expect(result.remove).toEqual([EXTRA]);
    expect(result.write).toEqual([]);
  });

  test('a value object with fields and no written member goes with its props', () => {
    const result = dropping(
      SHOP_MONEY,
      '\nvalue Tag "Tag." {\n  name: string\n}\n',
    )();
    expect(result.remove).toEqual(['shop/domain/tag.ts']);
  });

  test('a value object with a written member is refused', () => {
    const extra = '\nvalue Tag "Tag." {\n  name: string\n}\n';
    const hand = (f: Map<string, string>) => {
      const c = f.get('shop/domain/tag.ts')!;
      f.set(
        'shop/domain/tag.ts',
        c
          .replace(
            /\n\}\n$/,
            '\n  label(): string {\n    return this.props.name;\n  }\n}\n',
          )
          .replace(
            'super(props);\n  }\n  label',
            'super(props);\n  }\n\n  label',
          ),
      );
    };
    expect(refused(dropping(SHOP_MONEY, extra, hand))).toContain(
      'valueobject:Tag',
    );
  });

  test('a value object whose constructor changes what it passes to super is refused', () => {
    const extra = '\nvalue Tag "Tag." {\n  name: string\n}\n';
    const hand = body(
      'shop/domain/tag.ts',
      'super(props);',
      'super(normalize(props));',
    );
    expect(refused(dropping(SHOP_MONEY, extra, hand))).toContain(
      'valueobject:Tag',
    );
  });

  test('a value object whose constructor parameter declares a field is refused', () => {
    const extra = '\nvalue Tag "Tag." {\n  name: string\n}\n';
    const hand = body(
      'shop/domain/tag.ts',
      'constructor(props: TagProps)',
      'constructor(private props: TagProps)',
    );
    expect(refused(dropping(SHOP_MONEY, extra, hand))).toContain(
      'valueobject:Tag',
    );
  });

  test.each([
    ['a statement that is not a call', 'super(props);', 'return;'],
    ['another function', 'super(props);', 'other(props);'],
    [
      'a literal that reads like the parameter',
      'super(props);',
      "super('props');",
    ],
    [
      'a method that calls super',
      'constructor(props: TagProps) {\n    super(props);\n  }',
      'label(props: TagProps) {\n    super(props);\n  }',
    ],
    [
      'a signature without a body',
      'constructor(props: TagProps) {\n    super(props);\n  }',
      'constructor(props: TagProps);',
    ],
  ])(
    'a value object with %s in place of the generated constructor is refused',
    (_, from, to) => {
      const extra = '\nvalue Tag "Tag." {\n  name: string\n}\n';
      const hand = body('shop/domain/tag.ts', from, to);
      expect(refused(dropping(SHOP_MONEY, extra, hand))).toContain(
        'valueobject:Tag',
      );
    },
  );

  test('an import of the same name from another path survives the removal', () => {
    const other = (f: Map<string, string>) =>
      f.set(CART, `import { Extra } from '@other/pkg';\n${f.get(CART)!}`);
    const result = dropping(SHOP_MONEY, EXTRA_ENTITY, other)();
    expect(result.remove).toEqual([EXTRA]);
    expect(result.write).toEqual([]);
  });

  test('an event goes from a shared events file with its payload constant', () => {
    const extra = '\nevent CartPinged of Cart "Pinged." {\n  at: string\n}\n';
    const result = dropping(SHOP_MONEY, extra)();
    const [only] = result.write;
    expect(result.write).toHaveLength(1);
    expect(only!.path).toBe('shop/domain/cart.events.ts');
    expect(only!.content).not.toContain('CartPinged');
    expect(only!.content).not.toContain('cartPingedPayload');
    expect(only!.content).toContain('class CartClosed');
    expect(result.remove).toEqual([]);
  });

  test('an event with an extra member is refused', () => {
    const extra = '\nevent CartPinged of Cart "Pinged." {\n  at: string\n}\n';
    const hand = body(
      'shop/domain/cart.events.ts',
      'export class CartPinged extends DomainEvent<z.infer<typeof cartPingedPayload>> {}',
      'export class CartPinged extends DomainEvent<z.infer<typeof cartPingedPayload>> {\n  extra = 1;\n}',
    );
    expect(refused(dropping(SHOP_MONEY, extra, hand))).toContain(
      'event:CartPinged',
    );
  });

  const LISTING =
    '\nusecase list_products "Lists." {\n  when "When asked."\n  input {\n    q: string\n  }\n  output {\n    n: number\n  }\n  needs ProductRepository\n}\n';
  const WITH_UC = SHOP_OPERATOR.replace(
    '  can create_product\n',
    '  can create_product, list_products\n',
  );
  const LIST = 'shop/application/list-products.ts';
  const OPERATOR = 'shop/operators/shop.operator.ts';

  test('a skeleton use case with a port goes with its constants and types; its file is deleted; the operator is regenerated', () => {
    const code = codeOfText(WITH_UC + LISTING);
    const result = run(SHOP_OPERATOR, code.files, code.ir);
    expect(result.remove).toEqual([LIST]);
    const operator = result.write.find((w) => w.path === OPERATOR)!.content;
    expect(operator).not.toContain('ListProducts');
    expect(operator).toContain('CreateProduct');
  });

  test('a use case with a written body, or a changed constructor, is refused', () => {
    const code = codeOfText(WITH_UC + LISTING);
    const hand = (to: string, from = 'return notImplemented();') => {
      const files = new Map(code.files);
      files.set(LIST, files.get(LIST)!.replace(from, to));
      return () => run(SHOP_OPERATOR, files, code.ir);
    };
    expect(refused(hand('return { n: 1 };'))).toContain(
      'usecase:list_products',
    );
    expect(refused(hand('{ this.x = 1; }', '{}'))).toContain(
      'usecase:list_products',
    );
  });

  test.each([
    [
      'a constructor parameter that is public',
      'private readonly ',
      'public readonly ',
    ],
    ['a constructor parameter with no modifier', 'private readonly ', ''],
    [
      'a constructor signature without a body',
      '  constructor(',
      '  constructor(r: ProductRepository);\n  constructor(',
    ],
    ['no execute method', /\n\n  async execute[\s\S]*?\n  \}\n/, '\n'],
  ])('a use case with %s is refused', (_, from, to) => {
    const code = codeOfText(WITH_UC + LISTING);
    const files = new Map(code.files);
    const c = files.get(LIST)!;
    files.set(LIST, c.replace(from, to));
    expect(files.get(LIST)).not.toBe(c);
    expect(refused(() => run(SHOP_OPERATOR, files, code.ir))).toContain(
      'usecase:list_products',
    );
  });

  test('a use case with a port goes with its port, and one without a port goes too', () => {
    const extra =
      '\nport ThingRepo of Cart "Stores." {\n  save(cart: Cart) "Saves."\n}\n\nusecase list_things "Lists." {\n  when "When."\n  input {\n    q: string\n  }\n  output {\n    n: number\n  }\n  needs ThingRepo\n}\n\nusecase ping_it "Pings." {\n  when "When."\n  input {\n    q: string\n  }\n  output {\n    n: number\n  }\n}\n';
    expect(dropping(SHOP_MONEY, extra)().remove).toEqual([
      'shop/application/list-things.ts',
      'shop/application/ping-it.ts',
      'shop/domain/thing-repo.ts',
    ]);
  });

  test('a port of abstract signatures goes; one with a body is refused', () => {
    const extra =
      '\nport CartRepository of Cart "Stores carts." {\n  save(cart: Cart) "Saves."\n}\n';
    expect(dropping(SHOP_MONEY, extra)().remove).toEqual([
      'shop/domain/cart-repository.ts',
    ]);
    const hand = body(
      'shop/domain/cart-repository.ts',
      'abstract save(cart: Cart): Promise<void>;',
      'async save(cart: Cart): Promise<void> {}',
    );
    expect(refused(dropping(SHOP_MONEY, extra, hand))).toContain(
      'port:CartRepository',
    );
  });

  test('a skeleton operator goes with its file', () => {
    const extra =
      '\noperator extra-operator "Extra." {\n  instructions "Do."\n  can close_cart\n}\n';
    expect(dropping(SHOP_MONEY, extra)().remove).toEqual([
      'shop/operators/extra.operator.ts',
    ]);
  });

  test('an operator with one more member is refused', () => {
    const extra =
      '\noperator extra-operator "Extra." {\n  instructions "Do."\n  can close_cart\n}\n';
    const file = 'shop/operators/extra.operator.ts';
    const hand = (f: Map<string, string>) => {
      const c = f.get(file)!;
      f.set(
        file,
        c.replace(/(export class ExtraOperator \{)/, '$1\n  extra = 1;'),
      );
      expect(f.get(file)).not.toBe(c);
    };
    expect(refused(dropping(SHOP_MONEY, extra, hand))).toContain(
      'operator:extra-operator',
    );
  });

  test('a removed item and a new one of the same kind give the rename hint', () => {
    const code = codeOfText(SHOP_MONEY);
    const text = NO_OPEN.replace(
      '  close()',
      '  reopen() "Reabre."\n  close()',
    );
    const result = run(text, code.files, code.ir);
    expect(result.hints).toContain(
      'hint: to keep the body, run generate --rename method:Cart.open=method:Cart.reopen',
    );
  });

  const BASKET = SHOP_MONEY.replace(/\bCart\b/g, 'Basket');

  test('a refused removal whose run adds an item of the kind suggests the rename', () => {
    const code = codeOfText(SHOP_MONEY);
    body(
      CART,
      SKELETON_OPEN,
      'static open(id: string): Cart {\n    return new Cart(id);',
    )(code.files);
    expect(refused(() => run(BASKET, code.files, code.ir))).toEndWith(
      '; if it was renamed, run generate --rename entity:Cart=entity:Basket',
    );
  });

  test('a rename hint pairs a method only with one of its own class, and an entity with the new entity', () => {
    const code = codeOfText(SHOP_MONEY);
    const { hints } = run(BASKET, code.files, code.ir);
    expect(hints).toContain(
      'hint: to keep the body, run generate --rename entity:Cart=entity:Basket',
    );
    expect(hints.filter((h) => h.includes('method:'))).toEqual([]);
  });

  test('a removal with nothing added of its kind has no suggestion', () => {
    const code = codeOfText(SHOP_MONEY);
    body(
      CART,
      SKELETON_OPEN,
      'static open(id: string): Cart {\n    return new Cart(id);',
    )(code.files);
    expect(refused(() => run(NO_OPEN, code.files, code.ir))).not.toContain(
      'renamed',
    );
  });

  test('an item with no source in the code is refused with its id, even with --allow-remove', () => {
    const code = codeOfText(SHOP_MONEY + EXTRA_ENTITY);
    const ir = {
      ...code.ir,
      entities: code.ir.entities.map((e) =>
        e.name === 'Extra' ? { ...e, source: '' } : e,
      ),
    };
    for (const allow of [false, true])
      expect(refused(() => run(SHOP_MONEY, code.files, ir, allow))).toContain(
        'entity:Extra',
      );
  });
});

describe('moduleFiles', () => {
  test('a file that cannot be read is refused with its path, never taken as empty', async () => {
    const root = await mkdtemp(join(tmpdir(), 'module-files-'));
    try {
      await mkdir(join(root, 'shop'));
      await writeFile(join(root, 'shop/cart.ts'), 'x');
      await mkdir(join(root, 'shop/folder.ts'));
      expect(await moduleFiles(root, 'shop')).toEqual(
        new Map([['shop/cart.ts', 'x']]),
      );
      await rm(join(root, 'shop/folder.ts'), { recursive: true });
      const failing = (code: string) =>
        spyOn(fs, 'readFile').mockRejectedValue(
          Object.assign(new Error(code), { code }),
        );
      failing('EACCES');
      await expect(moduleFiles(root, 'shop')).rejects.toThrow(
        'shop/cart.ts: cannot be read (EACCES)',
      );
      // a broken link, as the lock an editor leaves (`.#cart.ts`)
      failing('ENOENT');
      expect(await moduleFiles(root, 'shop')).toEqual(new Map());
    } finally {
      mock.restore();
      await rm(root, { recursive: true });
    }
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

describe('generateModule, value objects used only inside a schema', () => {
  const CLOSE = 'shop/application/close-cart.ts';
  const LINE = "import '../domain/money';";
  const TEXT = SHOP_MONEY.replace('"Fecha um carrinho."', '"Fecha já."');
  const count = (s: string, part: string) => s.split(part).length - 1;
  const without = (code: ReturnType<typeof codeOfText>, edit: (s: string) => string) =>
    new Map(code.files).set(CLOSE, edit(code.files.get(CLOSE)!));
  const dropLine = (s: string) => s.replace(`${LINE}\n`, '');
  const written = (r: ReturnType<typeof over>) =>
    r.write.find((w) => w.path === CLOSE)!.content;

  test('a payload with a value object field imports it for its registration', () => {
    const events = generate(EMPTY_IR).write.find(
      (w) => w.path === 'shop/domain/cart.events.ts',
    )!.content;
    expect(count(events, "import './money';")).toBe(1);
  });

  test('value objects nested through many fields are walked once each', () => {
    const levels = 9;
    const vo = (n: number) =>
      `value A${n} "Nivel ${n}." {\n${[0, 1, 2, 3, 4, 5].map((i) => `  f${i}: ${n < levels ? `A${n + 1}` : 'string'}`).join('\n')}\n}\n`;
    const text = `module shop

entity Cart "C." {
  states open | closed

  close() "Fecha." {
    open -> closed
  }
}

${Array.from({ length: levels }, (_, i) => vo(i + 1)).join('\n')}
usecase go "Go." {
  when "w"
  input {
    a: A1
  }
  output {
    ok: string
  }
  uses Cart.close
}
`;
    const t = checked(text);
    const start = Date.now();
    const files = renderText(t.delta, t.extras, { conventions: DEFAULT_CONVENTIONS });
    // before the fix this walk took about 2 s: every path through the fields was followed
    expect(Date.now() - start).toBeLessThan(500);
    const useCase = files.find((f) => f.path.endsWith('go.ts'))!.content;
    for (let n = 1; n <= levels; n++)
      expect(count(useCase, `import '../domain/a${n}';`)).toBe(1);
  });

  test('updating a use case that lacks the value object import adds it once', () => {
    const code = codeOfText(SHOP_MONEY);
    expect(code.files.get(CLOSE)).toContain(LINE);
    const files = without(code, dropLine);
    const out = written(over(code, TEXT, files));
    expect(count(out, LINE)).toBe(1);
    expect(out).toContain("description: 'Fecha já.'");
    // after the last import declaration
    expect(out.indexOf(LINE)).toBeGreaterThan(
      out.indexOf("from '../domain/cart.events'"),
    );
    expect(out.indexOf(LINE)).toBeLessThan(out.indexOf('export const'));
    const next = { ...code, ir: codeOfText(TEXT).ir };
    expect(over(next, TEXT, new Map(files).set(CLOSE, out)).write).toEqual([]);
  });

  test.each([
    ['a type-only', "import type { Money } from '../domain/money';"],
    ['a named', "import { Money } from '../domain/money';"],
  ])('%s import of the same module does not count: the line is added', (_n, imp) => {
    const code = codeOfText(SHOP_MONEY);
    const files = without(code, (s) => dropLine(s).replace('import', `${imp}\nimport`));
    const out = written(over(code, TEXT, files));
    expect(count(out, imp)).toBe(1);
    expect(count(out, LINE)).toBe(1);
  });

  test('a side-effect import of the same module already in the file is not repeated', () => {
    const code = codeOfText(SHOP_MONEY);
    const out = written(over(code, TEXT, code.files));
    expect(count(out, LINE)).toBe(1);
  });

  test('a value object that lives outside its convention file gets no line', () => {
    const code = codeOfText(SHOP_MONEY, {
      'shop/domain/money.ts': 'shop/domain/values.ts',
    });
    const files = without(code, dropLine);
    const out = written(over(code, TEXT, files));
    expect(out).not.toMatch(/import '\.\.?\//);
    expect(out).toContain("description: 'Fecha já.'");
  });
});

describe('generateModule over code, imports of names a kept declaration uses', () => {
  const CART = 'shop/domain/cart.ts';
  const OPEN = 'static open(id: string): Cart';
  const WITH_MONEY = SHOP_MONEY.replace(OPEN, 'static open(id: string, price: Money): Cart');
  const MONEY_IMPORT = /import \{[^}]*\bMoney\b[^}]*\} from '([^']+)';/g;
  const DESCRIBED = WITH_MONEY.replace('"Um carrinho."', '"Outro."');
  const code = codeOfText(WITH_MONEY);
  const cart = (c: string) => c.replace(MONEY_IMPORT, '');
  const edited = (edit: (s: string) => string) =>
    new Map(code.files).set(CART, edit(code.files.get(CART)!));
  const written = (r: ReturnType<typeof over>) =>
    r.write.find((w) => w.path === CART)!.content;
  const imports = (s: string) => [...s.matchAll(MONEY_IMPORT)].map((m) => m[0]);

  test('the entity rendered from nothing imports the type its signature uses', () => {
    expect(imports(code.files.get(CART)!)).toHaveLength(1);
  });

  test('updating an entity brings back the import of a type used by a kept declaration', () => {
    const out = written(over(code, DESCRIBED, edited(cart)));
    expect(out).toContain("description: 'Outro.'");
    expect(imports(out)).toEqual(["import { type Money } from './money';"]);
  });

  test('a method added to an entity brings back the import of a type a kept declaration uses', () => {
    const text = WITH_MONEY.replace(
      '  close() "Fecha o carrinho."',
      '  reopen() "Reabre." {\n    closed -> open\n  }\n  close() "Fecha o carrinho."',
    );
    const out = written(over(code, text, edited(cart)));
    expect(out).toContain('reopen()');
    expect(imports(out)).toHaveLength(1);
  });

  test('a method added with a type its own signature uses brings the import', () => {
    const text = WITH_MONEY.replace(
      '  close() "Fecha o carrinho."',
      '  reopen(price: Money) "Reabre." {\n    closed -> open\n  }\n  close() "Fecha o carrinho."',
    );
    const out = written(over(code, text, edited(cart)));
    expect(out).toContain('reopen(price: Money)');
    expect(imports(out)).toHaveLength(1);
  });

  test('the word import in a comment does not make a name look imported', () => {
    const out = written(
      over(code, DESCRIBED, edited((c) => `// import Money later\n${cart(c)}`)),
    );
    expect(imports(out)).toEqual(["import { type Money } from './money';"]);
  });

  test('a file without semicolons that imports the name is left alone', () => {
    const files = edited((c) =>
      cart(c).replace('import', "import { Money } from './money'\nimport"),
    );
    const out = written(over(code, DESCRIBED, files));
    expect(out.match(/\bMoney\b[^\n]*from/g)).toHaveLength(1);
  });

  test('an event changed in an existing events file gets the value object import once', () => {
    const EVENTS = 'shop/domain/cart.events.ts';
    const line = "import './money';";
    const events = codeOfText(SHOP_MONEY);
    expect(events.files.get(EVENTS)).toContain(line);
    const files = new Map(events.files).set(
      EVENTS,
      events.files.get(EVENTS)!.replace(`${line}\n`, ''),
    );
    const text = SHOP_MONEY.replace('"Fechado."', '"Fechado já."');
    const out = over(events, text, files).write.find((w) => w.path === EVENTS)!.content;
    expect(out).toContain('Fechado já.');
    expect(out.split(line).length - 1).toBe(1);
  });

  // `emits: [CartClosed]` sits in a method decorator that a class description change leaves alone.
  const EMITS = "    emits: [CartClosed],\n";
  const IMPORT = "import { CartClosed } from './cart.events';";
  const closed = (out: string) => out.match(/\bCartClosed\b[^\n]*from/g) ?? [];

  test('a name only a comment or a string mentions is not imported', () => {
    const files = edited((c) =>
      c.replace(EMITS, '').replace(IMPORT, '') + '\n// CartClosed\nconst note = "CartClosed";\n',
    );
    expect(closed(written(over(code, DESCRIBED, files)))).toEqual([]);
  });

  test('a name the file imports under another name is not imported as well', () => {
    const files = edited((c) =>
      c.replace(EMITS, '').replace(IMPORT, "import { CartClosed as Closed } from './cart.events';"),
    );
    const out = written(over(code, DESCRIBED, files));
    expect(closed(out)).toEqual(["CartClosed as Closed } from"]);
  });

  test('a name only a kept body uses as a value comes back as a value import', () => {
    const files = edited((c) =>
      cart(c).replace('    return notImplemented();', '    new Money();\n    return notImplemented();'),
    );
    expect(imports(written(over(code, DESCRIBED, files)))).toEqual([
      "import { Money } from './money';",
    ]);
  });

  test('a kept value use wins over a written signature that only needs the type', () => {
    const text = WITH_MONEY.replace(
      '  close() "Fecha o carrinho."',
      '  reopen(price: Money) "Reabre." {\n    closed -> open\n  }\n  close() "Fecha o carrinho."',
    );
    const files = edited((c) =>
      cart(c).replace('    return notImplemented();', '    new Money();\n    return notImplemented();'),
    );
    expect(imports(written(over(code, text, files)))).toEqual([
      "import { Money } from './money';",
    ]);
  });

  test('interfaces the kept code only uses as types come back type-only', () => {
    const CLOSE = 'shop/application/close-cart.ts';
    const plain = codeOfText(SHOP_MONEY);
    const files = new Map(plain.files).set(
      CLOSE,
      plain.files.get(CLOSE)!.replace('type UseCase, type UseCaseContext, ', ''),
    );
    const text = SHOP_MONEY.replace('"Fecha um carrinho."', '"Fecha já."');
    const out = over(plain, text, files).write.find((w) => w.path === CLOSE)!.content;
    expect(out).toContain("description: 'Fecha já.'");
    expect(out).toMatch(/type UseCase\b/);
    expect(out).toMatch(/type UseCaseContext\b/);
  });

  test('a name reached through a namespace import is not imported', () => {
    const files = edited((c) =>
      c
        .replace(EMITS, '    emits: [events.CartClosed],\n')
        .replace(IMPORT, "import * as events from './cart.events';"),
    );
    expect(closed(written(over(code, DESCRIBED, files)))).toEqual([]);
  });

  test('a name that is only an object key is not imported', () => {
    const files = edited((c) =>
      c.replace(EMITS, '').replace(IMPORT, '') + '\nconst keys = { CartClosed: 1 };\n',
    );
    expect(closed(written(over(code, DESCRIBED, files)))).toEqual([]);
  });

  test('a name the file declares itself is not imported again', () => {
    const files = edited((c) => cart(c) + '\ninterface Money { amount: number }\n');
    const out = written(over(code, DESCRIBED, files));
    expect(out).toContain("description: 'Outro.'");
    expect(imports(out)).toEqual([]);
  });

  test('a name imported from another module is not imported from the convention file', () => {
    const files = edited((c) =>
      cart(c).replace('import', "import { Money } from '../other/money';\nimport"),
    );
    const out = written(over(code, DESCRIBED, files));
    expect(out).toContain("description: 'Outro.'");
    expect(imports(out)).toEqual(["import { Money } from '../other/money';"]);
  });
});

describe('generateModule, value object files that move or go', () => {
  const MOVED = { 'shop/domain/money.ts': 'shop/domain/values.ts' };
  const code = codeOfText(SHOP_MONEY, MOVED);
  const REOPEN = `
usecase reclose_cart "Fecha de novo." {
  when "Quando precisa."
  input {
    items: Money[] min 1
  }
  output {
    status: string values "closed"
  }
  uses Cart.close
  emits CartClosed
}
`;

  test('a new use case writes no line for a value object that lives outside its convention file', () => {
    const out = over(code, SHOP_MONEY + REOPEN).write.find(
      (w) => w.path === 'shop/application/reclose-cart.ts',
    )!.content;
    expect(out).not.toMatch(/import '\.\.?\//);
  });

  test('removing a value object leaves no side-effect import of its deleted file', () => {
    const plain = codeOfText(SHOP_MONEY);
    const text = SHOP_MONEY.replace(/value Money[^}]*\}\n\n/, '').replace(
      /items: Money\[\]( min 1)?/g,
      (_m, min) => `items: string[]${min ?? ''}`,
    );
    const r = generateModule({
      module,
      text: checked(text),
      codeIR: plain.ir,
      files: plain.files,
      allowRemove: true,
      conventions: DEFAULT_CONVENTIONS,
    });
    expect(r.remove).toContain('shop/domain/money.ts');
    const left = [...plain.files]
      .map(([path, content]) => r.write.find((w) => w.path === path)?.content ?? content)
      .filter((c) => c.includes("domain/money'") || c.includes("'./money'"));
    expect(left).toEqual([]);
  });
});

describe('generateModule, the data of an entity', () => {
  const CART = 'shop/domain/cart.ts';
  const DATA = '  data {\n    total: number min 0 "Sum"\n    note?: text\n  }\n';
  const withData = (data: string) =>
    SHOP_MONEY.replace(
      '  contains Line\n',
      `  contains Line${data.includes('Money') ? ', Money' : ''}\n${data}`,
    );
  const TEXT = withData(DATA);
  const BODY = 'close(): void {\n    this.#data = { ...this.#data, total: 0 };';
  const MEMBERS = `  #data: CartData;

  constructor(id: string, data: CartData) {
    super(id);
    this.#data = data;
  }

  get data(): CartData {
    return this.#data;
  }
`;
  const change = (
    files: ReadonlyMap<string, string>,
    from: string,
    to: string,
  ) => {
    const before = files.get(CART)!;
    expect(before).toContain(from);
    return new Map(files).set(CART, before.replace(from, to));
  };
  const written = (code: ReturnType<typeof codeOfText>) =>
    change(code.files, 'close(): void {\n    return notImplemented();', BODY);
  const removing = (files: Map<string, string>, allowRemove: boolean) => {
    const code = codeOfText(TEXT);
    const text = SHOP_MONEY.replace(/entity Cart [\s\S]*?\n}\n/, '')
      .replace(/event CartClosed [\s\S]*?\n}\n/, '')
      .replace(/usecase close_cart [\s\S]*/, '');
    return generateModule({
      module,
      text: checked(text),
      codeIR: code.ir,
      files,
      allowRemove,
      conventions: DEFAULT_CONVENTIONS,
    });
  };

  test('a new entity gets one interface, with the current state, and the members that hold it', () => {
    const out = codeOfText(TEXT).files.get(CART)!;
    expect(out).toContain(`export interface CartData {
  readonly note?: string;
  readonly state: 'open' | 'closed';
  readonly total: number;
}

@AgentEntity({`);
    expect(out).toContain(
      `export class Cart extends AggregateRoot<string> {\n${MEMBERS}\n  @AgentMethod({`,
    );
    expect(settle(codeOfText(TEXT), TEXT).wrote).toEqual([]);
  });

  test('an entity without states has no state; empty data still holds the state of one that has them', () => {
    const line = (data: string, states: string) =>
      codeOfText(
        SHOP_MONEY.replace('  states active\n', `${states}${data}`),
      ).files.get('shop/domain/line.ts')!;
    expect(line(DATA, '')).not.toContain('state');
    expect(line('  data { }\n', '  states active\n')).toContain(
      "export interface LineData {\n  readonly state: 'active';\n}",
    );
    expect(line('  data { }\n', '')).toContain('export interface LineData {\n\n}');
  });

  test('the section does not change the IR, so no hash changes', () => {
    const noSource = (ir: IR) =>
      JSON.parse(JSON.stringify(ir, (k, v) => (k === 'source' ? '' : v)));
    expect(noSource(checked(TEXT).ir)).toEqual(noSource(checked(SHOP_MONEY).ir));
  });

  test.each([
    ['added', `${DATA.slice(0, -4)}    lines: list of Money\n  }\n`, 'readonly lines: readonly Money[];'],
    ['retyped', DATA.replace('note?: text', 'note?: Money'), 'readonly note?: Money;'],
    ['made required', DATA.replace('note?', 'note'), 'readonly note: string;'],
    ['renamed', DATA.replace('note', 'remark'), 'readonly remark?: string;'],
    ['removed', DATA.replace('    note?: text\n', ''), undefined],
  ])('a field %s reaches the code and the bodies stay', (_, data, line) => {
    const code = codeOfText(TEXT);
    const files = written(code);
    const text = withData(data);
    expect(driftOf(code, text, files)).toEqual(['entity:Cart data']);
    const { after, wrote } = settle(code, text, files);
    const out = after.get(CART)!;
    expect(wrote).toEqual([CART]);
    expect(out).toContain(BODY);
    if (line) expect(out).toContain(line);
    expect(out.includes('note?: string')).toBe(data.includes('note?: text'));
    expect(out.includes("from './money';")).toBe(data.includes('Money'));
  });

  test('a state added to the entity reaches the data; the same states in another layout or order do not', () => {
    const code = codeOfText(TEXT);
    const text = TEXT.replace('open | closed', "open | closed | lost");
    const { after } = settle(code, text, written(code));
    expect(after.get(CART)).toContain(
      "readonly state: 'open' | 'closed' | 'lost';",
    );
    const same = change(
      code.files,
      "state: 'open' | 'closed';",
      "state:\n    | 'closed'\n    | \"open\";",
    );
    expect(settle(code, TEXT, same).wrote).toEqual([]);
  });

  test('states that go take the state with them', () => {
    const text = TEXT.replace('  states open | closed\n', '').replace(
      '    open -> closed\n',
      '',
    );
    const { after } = settle(codeOfText(TEXT), text);
    expect(after.get(CART)).not.toContain('readonly state');
  });

  test('the only state of an entity is renamed', () => {
    const text = SHOP_MONEY.replace(
      '  states active\n',
      `  states active\n${DATA}`,
    );
    const { after } = settle(
      codeOfText(text),
      text.replace('states active', 'states idle'),
    );
    expect(after.get('shop/domain/line.ts')).toContain(
      "readonly state: 'idle';",
    );
  });

  test.each([
    ['an alias', 'state: CartStatus;', 'the text cannot say `CartStatus`'],
    [
      'a name and an alias',
      "state: 'open' | Closed;",
      "the text cannot say `'open' | Closed`",
    ],
    ['nothing', 'state;', 'it has no type'],
  ])('a state typed by hand as %s is left alone, and said', (_, line, why) => {
    const code = codeOfText(TEXT);
    const files = change(code.files, "state: 'open' | 'closed';", line);
    expect(untracked(code, TEXT, files)).toEqual({
      drift: [],
      warnings: [
        `field state of entity Cart is not compared with the text: ${why}; check it by hand`,
      ],
    });
  });

  test('a class its file no longer declares is left alone, with data or without', () => {
    const files = new Map(codeOfText(SHOP_MONEY).files).set(CART, '');
    for (const text of [TEXT, SHOP_MONEY])
      expect(
        driftOf(codeOfText(SHOP_MONEY), text, files),
      ).not.toContain('entity:Cart data');
  });

  test('data added to a class with no written code gives it the whole shape', () => {
    const code = codeOfText(SHOP_MONEY);
    expect(untracked(code, TEXT)).toEqual({
      drift: ['entity:Cart data'],
      warnings: [],
    });
    const { after, hints } = settle(code, TEXT);
    expect(hints).toEqual([]);
    expect(after.get(CART)).toBe(codeOfText(TEXT).files.get(CART)!);
  });

  test('data added to an entity with no methods', () => {
    const text = SHOP_MONEY.replace('  states active\n', `  states active\n${DATA}`);
    const { after } = settle(codeOfText(SHOP_MONEY), text);
    expect(after.get('shop/domain/line.ts')).toBe(
      codeOfText(text).files.get('shop/domain/line.ts')!,
    );
  });

  const missing = (what = 'keeps state of its own') =>
    `warning: code is missing in entity Cart: its class ${what}, so generate did not write the members that hold the data of the text. Write them by hand: \`#data: CartData;\`, a constructor \`(id: string, data: CartData)\` that sets it, and \`get data(): CartData\``;
  const inClass = (files: ReadonlyMap<string, string>, code: string) =>
    change(
      files,
      'AggregateRoot<string> {\n',
      `AggregateRoot<string> {\n${code}\n`,
    );
  const bodyBefore = (files: ReadonlyMap<string, string>, body: string) =>
    change(files, 'close(): void {\n    return notImplemented();', body);

  test.each([
    ['a body', 'close(): void {\n    this.#log();', '  #log(): void {}\n'],
    ['a comment', 'close(): void {\n    // todo\n    return notImplemented();', '  // todo\n'],
    ['a getter and a static field', 'close(): void {', '  static total = 0;\n\n  static {}\n\n  get size(): number {\n    return 1;\n  }\n'],
  ])('data added to a class with %s by hand: the members go in and the rest stays', (_, body, more) => {
    const code = codeOfText(SHOP_MONEY);
    const hand = inClass(
      body.endsWith('{') ? code.files : bodyBefore(code.files, body),
      more,
    );
    const { after, hints } = settle(code, TEXT, hand);
    const out = after.get(CART)!;
    expect(hints).toEqual([]);
    expect(out).toContain(
      `export class Cart extends AggregateRoot<string> {\n${MEMBERS}\n${more}`,
    );
    expect(out).toContain(body);
    expect(out.replace(`${MEMBERS}\n`, '').replace(/export interface CartData [^}]*}\n\n/, '')).toBe(
      hand.get(CART)!,
    );
  });

  test.each(MEMBERS.trimEnd().split('\n\n'))(
    'a member deleted by hand comes back: %s',
    (member) => {
      const code = codeOfText(TEXT);
      const files = change(written(code), `${member}\n`, '');
      expect(driftOf(code, TEXT, files)).toEqual(['entity:Cart data']);
      const { after, hints } = settle(code, TEXT, files);
      expect(hints).toEqual([]);
      expect(after.get(CART)).toContain(member);
      expect(after.get(CART)).toContain(BODY);
    },
  );

  test.each([
    ['a constructor', '  constructor(id: string, readonly total: number) {\n    super(id);\n  }\n'],
    ['an instance property', '  total = 0;\n'],
    ['a member named data', '  get data(): number {\n    return 1;\n  }\n'],
    ['a field named #data', '  #data = 1;\n'],
  ])('data added to a class with %s by hand: only the interface, and what to write', (_, member) => {
    const code = codeOfText(SHOP_MONEY);
    const hand = change(
      inClass(code.files, member),
      '@AgentEntity({',
      '// The cart.\n@AgentEntity({',
    );
    const { after, hints } = settle(code, TEXT, hand);
    const [head, rest] = hand.get(CART)!.split('// The cart.');
    expect(after.get(CART)).toStartWith(`${head}export interface CartData {`);
    expect(after.get(CART)).toEndWith(`}\n\n// The cart.${rest}`);
    expect(hints).toEqual([missing()]);
    expect(untracked(code, TEXT, after).drift).toEqual([]);
  });

  test.each([1, 2])('a field of its own does not stop a deleted member (%i) from coming back', (n) => {
    const code = codeOfText(TEXT);
    const getter = MEMBERS.trimEnd().split('\n\n')[n]!;
    const files = change(
      inClass(written(code), '  #log: string[] = [];\n'),
      `${getter}\n`,
      '',
    );
    const { after, hints } = settle(code, TEXT, files);
    expect(hints).toEqual([]);
    expect(after.get(CART)).toContain(getter);
    expect(after.get(CART)).toContain('#log: string[] = [];');
  });

  test('a class on another base is by hand too', () => {
    const code = codeOfText(SHOP_MONEY);
    const files = change(
      code.files,
      'extends AggregateRoot<string>',
      'extends Tracked<string>',
    );
    expect(settle(code, TEXT, files).hints).toEqual([
      missing('does not extend `AggregateRoot<string>`'),
    ]);
  });

  test('a class that holds the data in a shape of its own is left alone, without a warning', () => {
    const { files } = codeOfText(TEXT);
    const code = codeOfText(TEXT);
    for (const held of [
      change(files, 'super(id);', 'super(id.trim());'),
      change(files, MEMBERS, '  constructor(id: string, private state: CartData) {\n    super(id);\n  }\n'),
    ])
      expect(untracked(code, TEXT, held)).toEqual({ drift: [], warnings: [] });
  });

  test('a list is read-only, at every level, and stays so', () => {
    const code = codeOfText(
      withData('  data {\n    tags: list of list of text\n    lines: list of Money\n  }\n'),
    );
    expect(code.files.get(CART)).toContain(
      'readonly tags: readonly (readonly string[])[];',
    );
    const text = withData('  data {\n    tags: list of list of text\n    lines: list of Money\n  }\n');
    expect(settle(code, text).wrote).toEqual([]);
    const loose = change(code.files, 'lines: readonly Money[]', 'lines: Money[]');
    expect(settle(code, text, loose).after.get(CART)).toContain(
      'lines: readonly Money[];',
    );
    const inner = change(code.files, '(readonly string[])[]', 'string[][]');
    expect(settle(code, text, inner).after.get(CART)).toContain(
      'tags: readonly (readonly string[])[];',
    );
    const same = change(code.files, 'lines: readonly Money[]', 'lines: ReadonlyArray<Money>');
    expect(settle(code, text, same).wrote).toEqual([]);
  });

  test.each([
    ['a type', "export type CartData = { total: number };"],
    ['an import', "import type { CartData } from './cart-data';"],
    ['an interface on another', 'interface Base {}\nexport interface CartData extends Base {}'],
  ])('%s of that name is by hand: nothing is written', (_, line) => {
    const code = codeOfText(SHOP_MONEY);
    const files = change(code.files, '@AgentEntity({', `${line}\n\n@AgentEntity({`);
    const { wrote, hints } = settle(code, TEXT, files);
    expect(wrote).toEqual([]);
    expect(hints).toEqual([
      'warning: data of entity Cart is not compared with the text: `CartData` is not one plain interface in shop/domain/cart.ts; check it by hand',
    ]);
  });

  test('another type built on the interface does not stop it from following the text', () => {
    const code = codeOfText(TEXT);
    const files = new Map(written(code)).set(
      'shop/infra/row.ts',
      "import type { CartData } from '../domain/cart';\nexport type Row = CartData & { id: string };\n",
    );
    expect(driftOf(code, withData(DATA.replace('note', 'remark')), files)).toEqual([
      'entity:Cart data',
    ]);
  });

  test('a section that leaves the text is said, and the code stays', () => {
    const code = codeOfText(TEXT);
    const { wrote, hints } = settle(code, SHOP_MONEY);
    expect(wrote).toEqual([]);
    expect(hints).toEqual([
      'warning: data of entity Cart is not compared with the text: the text declares none and the class still holds `CartData`; check it by hand',
    ]);
  });

  test('a section that leaves with a rename of the entity is said too', () => {
    const code = codeOfText(SHOP_MONEY.replace(/\bCart\b/g, 'Basket'));
    const BASKET = 'shop/domain/basket.ts';
    const files = new Map(code.files).set(
      BASKET,
      code.files
        .get(BASKET)!
        .replace('AggregateRoot<string> {\n', `AggregateRoot<string> {\n${MEMBERS}\n`),
    );
    expect(
      untracked(code, SHOP_MONEY.replace(/\bCart\b/g, 'Basket'), files).warnings,
    ).toEqual([
      'data of entity Basket is not compared with the text: the text declares none and the class still holds `CartData`; check it by hand',
    ]);
  });

  test('without the section, a type of that name written by hand says nothing', () => {
    const code = codeOfText(SHOP_MONEY);
    const files = change(
      code.files,
      '@AgentEntity({',
      'export interface CartData {\n  a: string;\n}\n\n@AgentEntity({',
    );
    expect(untracked(code, SHOP_MONEY, files)).toEqual({ drift: [], warnings: [] });
  });

  test('an entity as generated goes with its interface; one whose constructor changed is refused', () => {
    const { files } = codeOfText(TEXT);
    expect(removing(files, false).remove).toContain(CART);
    const hand = change(files, 'super(id);', 'super(id.trim());');
    expect(codeOf(() => removing(hand, false))).toBe('lang.remove-implemented');
  });

  test('an entity with written code but no data in it keeps an interface of that name when it goes', () => {
    const files = change(
      codeOfText(SHOP_MONEY).files,
      '@AgentEntity({',
      'export interface CartData {\n  a: string;\n}\n\n@AgentEntity({',
    );
    const out = removing(files, true).write.find((w) => w.path === CART)!;
    expect(out.content).toContain('interface CartData');
    expect(out.content).not.toContain('class Cart');
  });
});

describe('generateModule, the class of a static method that `uses` names', () => {
  const PARK = `module shop

entity Zoo "A zoo." {
  static build(id: string): Zoo "Builds a zoo."
  shut() "Shuts it."
}

entity Gate "The gate." {
  open(zoo: Zoo, name: string) "Opens."
  static make(id: string): Gate "Makes a gate."
}

usecase shut_all "Shuts all." {
  when "At night."
}
`;
  const GATE = 'shop/domain/gate.ts';
  const SHUT = 'shop/application/shut-all.ts';
  const gateUses = (uses: string) =>
    PARK.replace('"Opens."', `"Opens." {\n    uses ${uses}\n  }`);
  const code = codeOfText(PARK);
  const after = (text: string, files = code.files, from = code) => {
    const r = over(from, text, files);
    return (path: string) =>
      r.write.find((w) => w.path === path)?.content ?? files.get(path)!;
  };
  /** The import lines that bring `Zoo`. */
  const zoo = (source: string) =>
    source.split('\n').filter((l) => l.startsWith('import') && /\bZoo\b/.test(l));
  const gateFile = (edit: (s: string) => string) =>
    new Map(code.files).set(GATE, edit(code.files.get(GATE)!));
  const TYPE_ONLY = "import { type Zoo } from './zoo';";
  const VALUE = "import { Zoo } from './zoo';";

  test('a new file brings it as a value, also for a use case', () => {
    const text = gateUses('Zoo.build').replace(
      'when "At night."',
      'when "At night."\n  uses Zoo.build, Gate.open',
    );
    const files = new Map(
      generate(EMPTY_IR, new Map(), text).write.map((w) => [w.path, w.content]),
    );
    expect(zoo(files.get(GATE)!)).toEqual([VALUE]);
    expect(zoo(files.get(SHUT)!)).toEqual(["import { Zoo } from '../domain/zoo';"]);
    // an instance arrives through a parameter or a port
    expect(files.get(SHUT)).not.toMatch(/import .*Gate/);
  });

  test('an instance method, and a static one of the same class, bring nothing', () => {
    expect(zoo(after(gateUses('Zoo.shut'))(GATE))).toEqual([TYPE_ONLY]);
    const own = after(gateUses('Gate.make'))(GATE);
    expect(own).toContain("uses: ['method:Gate.make']");
    expect(own).not.toMatch(/import .*Gate/);
  });

  test('added to a method that exists, the type-only import becomes a value and the body stays', () => {
    const files = gateFile((s) => s.replace('return notImplemented();', '// by hand'));
    const out = after(gateUses('Zoo.build'), files)(GATE);
    expect(zoo(out)).toEqual([VALUE]);
    expect(out).toContain('// by hand');
    const next = codeOfText(gateUses('Zoo.build'));
    expect(over(next, gateUses('Zoo.build'), new Map(next.files).set(GATE, out)).write).toEqual([]);
  });

  test('added to a use case that exists', () => {
    const text = PARK.replace('when "At night."', 'when "At night."\n  uses Zoo.build');
    expect(zoo(after(text)(SHUT))).toEqual(["import { Zoo } from '../domain/zoo';"]);
  });

  test.each([
    ["import type { Zoo } from './zoo';", "import { Zoo } from './zoo';"],
    ["import type { Other, Zoo } from './zoo';", "import { type Other, Zoo } from './zoo';"],
    ["import { Other, type Zoo } from './zoo';", "import { Other, Zoo } from './zoo';"],
    ["import type Zoo from './zoo';", "import Zoo from './zoo';"],
    ["import Zoo from './zoo';", "import Zoo from './zoo';"],
    ["import type { Zoo } from './index';", "import { Zoo } from './index';"],
    ["import { Zoo } from './index';", "import { Zoo } from './index';"],
  ])('%s becomes %s', (before, want) => {
    const out = after(gateUses('Zoo.build'), gateFile((s) => s.replace(TYPE_ONLY, before)))(GATE);
    expect(out).toContain("uses: ['method:Zoo.build']");
    expect(zoo(out)).toEqual([want]);
  });

  test('a type-only name of the signatures is not made a value: the class comes beside it', () => {
    const files = gateFile((s) =>
      s.replace(TYPE_ONLY, "import { type Zoo as ZooType } from './zoo';").replace('zoo: Zoo', 'zoo: ZooType'),
    );
    const out = after(gateUses('Zoo.build'), files)(GATE);
    expect(zoo(out)).toEqual(["import { Zoo, type Zoo as ZooType } from './zoo';"]);
    expect(out).toContain('open(zoo: ZooType, name: string)');
  });

  test('imported under another name, or declared in the same file, it is not imported again', () => {
    const alias = "import { type Zoo, Zoo as Park } from './zoo';";
    expect(
      zoo(after(gateUses('Zoo.build'), gateFile((s) => s.replace(TYPE_ONLY, alias)))(GATE)),
    ).toEqual([alias]);
    const ir = JSON.parse(JSON.stringify(code.ir).replaceAll('shop/domain/zoo.ts', GATE)) as IR;
    const both = `${code.files.get(GATE)!.replace(TYPE_ONLY, '')}\n${code.files
      .get('shop/domain/zoo.ts')!
      .replace(/^import.*$/gm, '')}`;
    const out = after(gateUses('Zoo.build'), gateFile(() => both), { ...code, ir })(GATE);
    expect(out).toContain("uses: ['method:Zoo.build']");
    expect(zoo(out)).toEqual([]);
  });

  test('a used method that becomes static brings its class to who uses it', () => {
    const from = codeOfText(gateUses('Zoo.shut'));
    expect(zoo(from.files.get(GATE)!)).toEqual([TYPE_ONLY]);
    const text = gateUses('Zoo.shut').replace('  shut() "Shuts', '  static shut() "Shuts');
    expect(zoo(after(text, from.files, from)(GATE))).toEqual([VALUE]);
  });

  test('an item that does not change keeps its imports', () => {
    const text = gateUses('Zoo.build');
    const from = codeOfText(text);
    const r = over(from, text.replace('"At night."', '"By night."'));
    expect(r.write.map((w) => w.path)).toEqual([SHUT]);
  });
});
