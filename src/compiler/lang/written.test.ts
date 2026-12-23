import { describe, expect, test } from 'bun:test';
import { checkLang } from './check';
import { writtenItem } from './written';

const TEXT = `module shop

// About money.
value Money "An amount." {
  cents: number integer min 0 "Cents"
}

value Line "A line." {
  price: Money
  quantity: number
}

value Unused "Nobody cites it." {
  x: string
}

entity Cart "A cart." {
  states open | closed
  // The first check.
  rule zeta "Z."
    example given "a" when "b" then "c"

  // About close, not about the cart.
  close(reason: string) "Closes." {
    open -> closed
    rule second "Written first."
      example given "x" when "y" then "z"
    rule first "Written last."
      example given "1" when "2" then "3"
  }
  static open(lines: Line[]): Cart "Opens." {
    rule beta "B."
      example given "a" when "b" then "c"
  }
  empty() "Empties."
  rule alpha "A."
    example given "a" when "b" then "c"
}

usecase close_cart "Closes a cart." {
  when "The customer is done."
  input {
    total: Money
  }
  uses Cart.close
}

operator clerk "Runs carts." {
  instructions "Close carts."
  can close_cart
}
`;
const written = (id: string, text = TEXT) => {
  const r = checkLang(text);
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return writtenItem(r.written, id);
};
const MONEY = `value Money "An amount." {
  cents: number integer min 0 "Cents"
}`;

describe('writtenItem', () => {
  test('a method is its own block, with its rules and examples in the written order', () => {
    expect(written('method:Cart.close')).toBe(`close(reason: string) "Closes." {
  open -> closed
  rule second "Written first."
    example given "x" when "y" then "z"
  rule first "Written last."
    example given "1" when "2" then "3"
}`);
    expect(written('method:Cart.empty')).toBe('empty() "Empties."');
  });

  test('an entity keeps class and static rules in the written order, leaves the other methods out and brings the values it cites, also through another value', () => {
    expect(written('entity:Cart')).toBe(`entity Cart "A cart." {
  states open | closed
  // The first check.
  rule zeta "Z."
    example given "a" when "b" then "c"
  static open(lines: Line[]): Cart "Opens." {
    rule beta "B."
      example given "a" when "b" then "c"
  }
  rule alpha "A."
    example given "a" when "b" then "c"
}

value Line "A line." {
  price: Money
  quantity: number
}

${MONEY}`);
  });

  test('use case, value and operator', () => {
    expect(written('usecase:close_cart'))
      .toBe(`usecase close_cart "Closes a cart." {
  when "The customer is done."
  input {
    total: Money
  }
  uses Cart.close
}

${MONEY}`);
    expect(written('valueobject:Money')).toBe(MONEY);
    expect(written('operator:clerk')).toBe(`operator clerk "Runs carts." {
  instructions "Close carts."
  can close_cart
}`);
  });

  test('values that cite each other appear once', () => {
    const text = `module m
value A "a" { b: B }
value B "b" { a: A }
`;
    expect(written('valueobject:A', text)).toBe(
      'value A "a" { b: B }\n\nvalue B "b" { a: A }',
    );
  });

  test('BOM, CRLF, a lone CR, tabs and a decomposed accent do not move the cut', () => {
    const text =
      '\uFEFFmodule m\r\nvalue Cafe "Cafe\u0301" {\r\n  x: string // n\r```\r\n}\r\nentity E "e" {\r\n\tgo(c: Cafe) "g" {\r\n\t\trule r "R"\r\n\t\t\texample given "a" when "b" then "c"\r\n\t}\r\n}\r\n';
    expect(written('method:E.go', text)).toBe(
      'go(c: Cafe) "g" {\n\trule r "R"\n\t\texample given "a" when "b" then "c"\n}\n\nvalue Cafe "Café" {\n  x: string // n```\n}',
    );
  });

  test('an id the text does not have gives nothing', () => {
    expect(written('adapter:MemoryCarts')).toBeUndefined();
  });
});
