import { describe, expect, test } from 'bun:test';
import { renameIn } from './rename';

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
