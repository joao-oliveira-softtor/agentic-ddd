import { describe, expect, test } from 'bun:test';
import { checkLang } from './check';
import { declaresData, writtenItem } from './written';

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
  return writtenItem(r.written, r.ir, id);
};
const MONEY = `// About money.
value Money "An amount." {
  cents: number integer min 0 "Cents"
}`;

describe('writtenItem', () => {
  test('a method is its own block, with its rules and examples in the written order', () => {
    expect(written('method:Cart.close'))
      .toBe(`// About close, not about the cart.
close(reason: string) "Closes." {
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

  test('a method brings the data of its entity, with the values it cites; an entity has it in place', () => {
    const DATA = 'data {\n  // In cents.\n  total: Money\n}';
    const text = TEXT.replace(
      '  states open',
      `  contains Money\n  ${DATA.replaceAll('\n', '\n  ')}\n  states open`,
    );
    expect(written('method:Cart.empty', text)).toBe(
      `empty() "Empties."\n\n${DATA}\n\n${MONEY}`,
    );
    expect(written('entity:Cart', text)!.split('total: Money')).toHaveLength(2);
    expect(written('usecase:close_cart', text)).not.toContain('data {');
  });

  test('declaresData: only the section, not a method, a field, a text or a comment of that word', () => {
    for (const yes of ['data { }', 'x() "d"\n\ndados{\n}', 'entity A "a" { data {} }'])
      expect(declaresData(yes)).toBe(true);
    for (const no of ['data() "d" { }', 'input { data: text }', '// data {', 'x() "data {"', 'metadata { }'])
      expect(declaresData(no)).toBe(false);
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

// Cart.close
// About close, not about the cart.
close(reason: string) "Closes." {
  open -> closed
  rule second "Written first."
    example given "x" when "y" then "z"
  rule first "Written last."
    example given "1" when "2" then "3"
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
      'go(c: Cafe) "g" {\n\trule r "R"\n\t\texample given "a" when "b" then "c"\n}\n\nvalue Cafe "Café" {\n  x: string // n\\r```\n}',
    );
  });

  test('a comment goes with the element right under it or on its line, and a detached one stays where it is', () => {
    const text = `module m
// Detached.

// Two lines,
// both about E.
entity E "e" { // Same line.
  states a | b // About the states.

  // Detached inside.

  // About go.
  go() "g" // After go.
  // About r.
  rule r "R"
    example given "a" when "b" then "c"
  stop() "s" // After stop.
} // End of E.
// About u.
usecase u "u" {
  when "w"
}
`;
    expect(written('entity:E', text)).toBe(`// Two lines,
// both about E.
entity E "e" { // Same line.
  states a | b // About the states.

  // Detached inside.
  // About r.
  rule r "R"
    example given "a" when "b" then "c"
} // End of E.`);
    expect(written('method:E.go', text)).toBe(
      '// About go.\ngo() "g" // After go.',
    );
    expect(written('usecase:u', text)).toBe(
      '// About u.\nusecase u "u" {\n  when "w"\n}',
    );
  });

  test('taking methods out never joins what was around them', () => {
    const text =
      'module m\nentity E "e" { states open | closed close() "c" { open -> closed }stop() "s" {}rule r "R" example given "a" when "b" then "c" }';
    expect(written('entity:E', text)).toBe(
      'entity E "e" { states open | closed\nrule r "R" example given "a" when "b" then "c" }',
    );
  });

  test('a lone CR inside a text is shown, one between words is a space', () => {
    const text =
      'module m\nvalue V "a\rb \\"q\\""\r{ x: W }\nvalue W "w" { y: string }';
    expect(written('valueobject:V', text)).toBe(
      'value V "a\\rb \\"q\\"" { x: W }\n\nvalue W "w" { y: string }',
    );
  });

  test('an id the text does not have gives nothing', () => {
    expect(written('adapter:MemoryCarts')).toBeUndefined();
  });
});
