import { describe, expect, test } from 'bun:test';
import { checkPair, renameIn, renameModule } from './rename';
import { AgenticError } from '../../contracts/codes';

const FILES = new Map([
  [
    'm/domain/cart.ts',
    "export class Cart {\n  close() {\n    return 'body';\n  }\n  copy(): Cart {\n    return new Cart();\n  }\n}\n",
  ],
  [
    'm/application/close.ts',
    "import { Cart } from '../domain/cart';\nexport const run = (c: Cart) => c.close();\n",
  ],
  [
    'm/test/cart.test.ts',
    "import { Cart } from '../domain/cart';\nnew Cart().close();\n",
  ],
]);

describe('the in-memory rename service', () => {
  test('renames a class across declaration, self references, imports and tests', () => {
    const out = renameIn(FILES, 'm/domain/cart.ts', 'Cart', 'Basket');
    expect(out.get('m/domain/cart.ts')).toContain('class Basket');
    expect(out.get('m/domain/cart.ts')).toContain('copy(): Basket');
    expect(out.get('m/domain/cart.ts')).toContain('new Basket()');
    expect(out.get('m/application/close.ts')).toContain(
      "import { Basket } from '../domain/cart'",
    );
    expect(out.get('m/application/close.ts')).toContain('(c: Basket)');
    expect(out.get('m/test/cart.test.ts')).toContain('new Basket().close()');
    expect(out.get('m/test/cart.test.ts')).not.toContain('as ');
  });

  test('renames a method and the calls in other files and in a test, keeping its body', () => {
    const out = renameIn(FILES, 'm/domain/cart.ts', 'close', 'void', 'Cart');
    expect(out.get('m/domain/cart.ts')).toContain(
      "void() {\n    return 'body';",
    );
    expect(out.get('m/application/close.ts')).toContain('c.void()');
    expect(out.get('m/test/cart.test.ts')).toContain('.void();');
  });
});

describe('the in-memory rename service, scope', () => {
  const two = new Map([
    [
      'm/a.ts',
      "export default class {}\nexport class A {\n  go() {}\n}\nexport class B {\n  go() {}\n}\nconst label = 'A';\n// A and go\n",
    ],
  ]);

  test('a method is renamed in its own class only, past a nameless class; strings and comments stay', () => {
    const out = renameIn(two, 'm/a.ts', 'go', 'run', 'B');
    expect(out.get('m/a.ts')).toBe(
      two.get('m/a.ts')!.replace('class B {\n  go()', 'class B {\n  run()'),
    );
  });

  test('a class and a string with its name: only the class is renamed', () => {
    const out = renameIn(two, 'm/a.ts', 'A', 'Z');
    expect(out.get('m/a.ts')).toBe(
      two.get('m/a.ts')!.replace('class A', 'class Z'),
    );
  });

  test('a class that is not in the file leaves the files as they were', () => {
    expect(renameIn(two, 'm/a.ts', 'go', 'run', 'Nope')).toEqual(two);
  });
});

const sources = (ids: string[]) => new Map(ids.map((id) => [id, 'm/a.ts:1']));

describe('checkPair', () => {
  const code = sources([
    'method:Cart.close',
    'usecase:a',
    'port:P',
    'entity:A',
  ]);
  const text = sources([
    'method:Other.void',
    'method:Cart.void',
    'usecase:b',
    'port:Q',
    'entity:B',
  ]);
  const check = (arg: string) => checkPair(arg, code, text);

  test('accepts full ids of the same kind', () => {
    expect(check('method:Cart.close=method:Cart.void')).toEqual({
      from: 'method:Cart.close',
      to: 'method:Cart.void',
    });
    expect(check('usecase:a=usecase:b')).toEqual({
      from: 'usecase:a',
      to: 'usecase:b',
    });
  });

  test('refuses an old id that is still in the text, and a new id another pair already takes', () => {
    const still = sources(['usecase:a', 'usecase:b']);
    expect(checkPair('usecase:a=usecase:b', code, still)).toContain(
      'is still in the text',
    );
    expect(
      checkPair('entity:A=entity:B', code, text, new Set(['entity:B'])),
    ).toContain('already the new id of another pair');
  });

  test.each([
    ['usecase:a', '<old-id>=<new-id>'],
    ['usecase:a=usecase:b=x', '<old-id>=<new-id>'],
    ['usecase:a=b', '<old-id>=<new-id>'],
    ['a=usecase:b', '<old-id>=<new-id>'],
    ['=usecase:b', '<old-id>=<new-id>'],
    ['usecase:a=', '<old-id>=<new-id>'],
    ['usecase:zz=usecase:b', 'is not in the code'],
    ['usecase:a=usecase:zz', 'is not in the text'],
    ['usecase:a=entity:B', 'different kinds'],
    ['port:P=port:Q', 'port'],
    ['entity:A=entity:A', 'is already in the code'],
    ['method:Cart.close=method:Other.void', 'same class'],
  ])('refuses %s', (arg, why) => {
    const result = check(arg);
    expect(typeof result).toBe('string');
    expect(result).toContain(why);
  });
});

describe('renameModule', () => {
  const files = new Map([
    [
      'm/application/close-cart.ts',
      "export const closeCartInput = 1;\nexport const closeCartOutput = 2;\nexport type CloseCartInput = number;\nexport type CloseCartOutput = number;\n@AgentUseCase({\n  name: 'close_cart',\n  input: closeCartInput,\n})\nexport class CloseCart {}\n",
    ],
    [
      'm/operators/cart.operator.ts',
      "import { CloseCart } from '../application/close-cart';\n@Operator({\n  name: 'cart-operator',\n  useCases: [CloseCart],\n})\nexport class CartOperator {}\n",
    ],
  ]);
  const src = new Map([
    ['usecase:close_cart', 'm/application/close-cart.ts:9'],
    ['operator:cart-operator', 'm/operators/cart.operator.ts:2'],
  ]);

  test('a use case: class, derived consts and types, name literal, and the operator that lists it', () => {
    const out = renameModule(
      files,
      [{ from: 'usecase:close_cart', to: 'usecase:reopen_cart' }],
      src,
    );
    const uc = out.get('m/application/close-cart.ts')!;
    expect(uc).toContain('class ReopenCart');
    expect(uc).toContain('const reopenCartInput = 1');
    expect(uc).toContain('type ReopenCartOutput = number');
    expect(uc).toContain("name: 'reopen_cart'");
    expect(uc).not.toMatch(/close_?cart/i);
    expect(out.get('m/operators/cart.operator.ts')).toContain(
      'useCases: [ReopenCart]',
    );
  });

  test('an operator: class and name literal', () => {
    const out = renameModule(
      files,
      [{ from: 'operator:cart-operator', to: 'operator:basket-operator' }],
      src,
    );
    const op = out.get('m/operators/cart.operator.ts')!;
    expect(op).toContain('class BasketOperator');
    expect(op).toContain("name: 'basket-operator'");
  });

  test('an entity: the `uses` entries of its methods follow', () => {
    const uc = new Map([
      [
        'm/domain/cart.ts',
        "@AgentEntity({ name: 'Cart' })\nexport class Cart {\n  close() {}\n}\n",
      ],
      [
        'm/application/close.ts',
        "@AgentUseCase({ uses: ['method:Cart.close', 'method:Other.x'] })\nexport class Close {}\n",
      ],
    ]);
    const out = renameModule(
      uc,
      [{ from: 'entity:Cart', to: 'entity:Basket' }],
      new Map([['entity:Cart', 'm/domain/cart.ts:2']]),
    );
    expect(out.get('m/application/close.ts')).toContain(
      "uses: ['method:Basket.close', 'method:Other.x']",
    );
  });

  test('the `uses` of a method follow too', () => {
    const cart = new Map([
      [
        'm/domain/cart.ts',
        "export class Cart {\n  @AgentMethod({ uses: ['method:Cart.close'] })\n  leave() {}\n  @AgentMethod({ description: 'method:Cart.close' })\n  close() {}\n}\n",
      ],
    ]);
    const out = renameModule(
      cart,
      [{ from: 'method:Cart.close', to: 'method:Cart.shut' }],
      new Map([['method:Cart.close', 'm/domain/cart.ts:4']]),
    ).get('m/domain/cart.ts')!;
    expect(out).toContain("uses: ['method:Cart.shut']");
    expect(out).toContain("description: 'method:Cart.close'");
  });

  test('a declaration the service cannot find is refused, not skipped', () => {
    const odd = new Map([['m/domain/cart.ts', 'export function Cart() {}\n']]);
    try {
      renameModule(
        odd,
        [{ from: 'entity:Cart', to: 'entity:Basket' }],
        new Map([['entity:Cart', 'm/domain/cart.ts:1']]),
      );
      throw new Error('no error');
    } catch (error) {
      expect(error).toBeInstanceOf(AgenticError);
      expect((error as AgenticError).code).toBe('lang.rename-invalid');
      expect((error as AgenticError).message).toContain('entity:Cart');
    }
  });

  test('a method: the name and the `uses` entries follow, and the text is rewritten exactly', () => {
    const m = new Map([
      [
        'm/domain/cart.ts',
        'export class Cart {\n  close() {}\n  open() {}\n}\n',
      ],
      [
        'm/application/x.ts',
        "@AgentUseCase({ description: 'method:Cart.close', uses: ['method:Cart.close', 'method:Cart.open'] })\nexport class X {}\n",
      ],
    ]);
    const out = renameModule(
      m,
      [{ from: 'method:Cart.close', to: 'method:Cart.seal' }],
      new Map([['method:Cart.close', 'm/domain/cart.ts:2']]),
    );
    expect(out.get('m/domain/cart.ts')).toBe(
      'export class Cart {\n  seal() {}\n  open() {}\n}\n',
    );
    expect(out.get('m/application/x.ts')).toBe(
      "@AgentUseCase({ description: 'method:Cart.close', uses: ['method:Cart.seal', 'method:Cart.open'] })\nexport class X {}\n",
    );
  });

  test('two `uses` entries of one entity rename, past a nameless class, and only the `name` key is read', () => {
    const m = new Map([
      [
        'm/domain/cart.ts',
        "@AgentEntity({ name: 'Cart' })\nexport class Cart {\n  close() {}\n  open() {}\n}\n",
      ],
      [
        'm/application/x.ts',
        "@AgentUseCase({ name: 'u', description: 'Cart', uses: ['method:Cart.close', 'method:Cart.open'] })\nexport class X {}\nexport default class {}\n",
      ],
    ]);
    const out = renameModule(
      m,
      [{ from: 'entity:Cart', to: 'entity:Basket' }],
      new Map([['entity:Cart', 'm/domain/cart.ts:2']]),
    );
    expect(out.get('m/application/x.ts')).toBe(
      "@AgentUseCase({ name: 'u', description: 'Cart', uses: ['method:Basket.close', 'method:Basket.open'] })\nexport class X {}\nexport default class {}\n",
    );
  });

  test('a use case name: only the `name` literal of the renamed class changes, past a nameless class', () => {
    const m = new Map([
      [
        'm/application/a.ts',
        "export default class {}\n@AgentUseCase({ description: 'close_cart', name: 'close_cart' })\nexport class CloseCart {}\n",
      ],
    ]);
    const out = renameModule(
      m,
      [{ from: 'usecase:close_cart', to: 'usecase:seal_cart' }],
      new Map([['usecase:close_cart', 'm/application/a.ts:3']]),
    );
    expect(out.get('m/application/a.ts')).toBe(
      "export default class {}\n@AgentUseCase({ description: 'close_cart', name: 'seal_cart' })\nexport class SealCart {}\n",
    );
  });

  test('the data interface follows an entity whose text declares data, and only then', () => {
    const m = new Map([
      [
        'm/domain/cart.ts',
        'export interface CartData {}\nexport class Cart {\n  #data: CartData;\n}\n',
      ],
    ]);
    const run = (data?: ReadonlySet<string>) =>
      renameModule(
        m,
        [{ from: 'entity:Cart', to: 'entity:Basket' }],
        new Map([['entity:Cart', 'm/domain/cart.ts:2']]),
        undefined,
        data,
      ).get('m/domain/cart.ts');
    expect(run(new Set(['Basket']))).toBe(
      'export interface BasketData {}\nexport class Basket {\n  #data: BasketData;\n}\n',
    );
    expect(run()).toBe(
      'export interface CartData {}\nexport class Basket {\n  #data: CartData;\n}\n',
    );
  });
});
