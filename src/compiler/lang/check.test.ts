import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { checkLang } from './check';
import { positionOf } from './parse';
import { SHOP, SHOP_OPERATOR } from './__fixtures__/shop';

const ordersSource = readFileSync(
  join(import.meta.dir, '../../../examples/orders/orders.agentic'),
  'utf8',
);

const errorsOf = (source: string) => {
  const r = checkLang(source);
  if (r.ok) throw new Error('expected errors');
  return r.errors;
};

const SM = `module m
entity Order "d" {
  states pending | done
  go() "d" {
    pending -> nowhere
  }
}`;

describe('checkLang', () => {
  test('the orders example is valid', () => {
    expect(checkLang(ordersSource).ok).toBe(true);
  });

  test('a valid file returns the IR built with the given file', () => {
    const r = checkLang(ordersSource, {
      file: 'examples/orders/orders.agentic',
    });
    if (!r.ok) throw new Error('expected ok');
    expect(r.ir.entities[0]!.id).toBe('entity:Order');
    expect(r.ir.modules[0]!.path).toBe('examples/orders');
  });

  test('a transition to an unknown state points at the state', () => {
    expect(errorsOf(SM)).toEqual([
      expect.objectContaining({
        code: 'delta.reference-unknown',
        line: 5,
        column: 16,
      }),
    ]);
  });

  test('an event of an undeclared entity points at the entity name', () => {
    const src = `module m\nevent Done of Ghost "d" {\n  a: string\n}`;
    const [e] = errorsOf(src);
    expect(e).toMatchObject({ line: 2, column: 15 });
    expect(e?.code).toBe('delta.reference-unknown');
  });

  test('an accented entity name is invalid, an accented state is fine', () => {
    const [e] = errorsOf(`module m\nentity Pedído "d" {\n}`);
    expect(e).toMatchObject({
      code: 'delta.invalid-identifier',
      line: 2,
      column: 8,
    });
    expect(
      checkLang(`module m\nentity Order "d" {\n  states pendênte | done\n}`).ok,
    ).toBe(true);
  });

  test('errors are ordered by line, not by the Delta path order', () => {
    // The Delta lists the entity error (line 8) before the event error (line 2).
    const src = `module m
event Done of Ghost "d" {
  a: string
}
entity Order "d" {
  states a | b
  go() "d" {
    a -> x
  }
}`;
    expect(errorsOf(src).map((e) => e.line)).toEqual([2, 8]);
  });

  test('errors on one line are ordered by column', () => {
    // The Delta lists the method error (column 36) before the name error (column 8).
    const src = `module m
entity order "d" { states a  go(p: Nope) "d" { a -> a } }`;
    expect(errorsOf(src).map((e) => [e.code, e.line, e.column])).toEqual([
      ['delta.invalid-identifier', 2, 8],
      ['delta.reference-unknown', 2, 36],
    ]);
  });

  test('a use case without emits that uses two emitting methods gets one error per event, on the usecase word', () => {
    const src = `module m
entity Order "d" {
  a() "d" {
    emits EvA
  }
  b() "d" {
    emits EvB
  }
}
event EvA of Order "d" {
  x: string
}
event EvB of Order "d" {
  x: string
}
usecase do_both "d" {
  when "w"
  uses Order.a, Order.b
}`;
    const errors = errorsOf(src);
    expect(errors.map((e) => [e.line, e.column])).toEqual([
      [16, 1],
      [16, 1],
    ]);
    expect(errors[0]!.message).toContain('"method:Order.a"');
    expect(errors[1]!.message).toContain('"method:Order.b"');
  });

  test('a syntax error passes through', () => {
    expect(errorsOf('module')[0]?.code).toBe('lang.syntax');
  });
});

describe('positionOf', () => {
  const positions = new Map([
    ['entities[0]', { line: 2, column: 1 }],
    ['entities[0].methods[1]', { line: 4, column: 3 }],
    ['entities[0].methods[1].name', { line: 4, column: 3 }],
    ['events[0]', { line: 9, column: 1 }],
  ]);

  test('an exact path', () => {
    expect(positionOf(positions, 'events[0]')).toEqual({ line: 9, column: 1 });
  });

  test('falls back to the parent after an [n]', () => {
    expect(positionOf(positions, 'entities[0].methods[1].params[3]')).toEqual({
      line: 4,
      column: 3,
    });
  });

  test('falls back to the parent after a .key', () => {
    expect(positionOf(positions, 'entities[0].zzz')).toEqual({
      line: 2,
      column: 1,
    });
  });

  test('falls back across several segments', () => {
    expect(
      positionOf(positions, 'entities[0].methods[1].params[3].type'),
    ).toEqual({ line: 4, column: 3 });
  });

  test('a path with no parent is 1:1', () => {
    expect(positionOf(positions, 'ports')).toEqual({ line: 1, column: 1 });
    expect(positionOf(positions, '')).toEqual({ line: 1, column: 1 });
  });
});

const BASE = `module m
entity A "a." {
  go() "g."
}
usecase u "x" {
  when "w"
  uses A.go
}
`;

const codes = (source: string) => errorsOf(source).map((e) => e.code);

describe('checkLang extras', () => {
  test('contains an unknown name points at the name', () => {
    const src = `module m\nentity A "a." {\n  contains Ghost\n}`;
    expect(errorsOf(src)).toEqual([
      {
        code: 'delta.reference-unknown',
        message: '"Ghost" is not an entity or value declared in this file',
        line: 3,
        column: 12,
      },
    ]);
  });

  test('references an unknown name is unknown too', () => {
    const src = `module m\nentity A "a." {\n  references Ghost\n}`;
    expect(errorsOf(src)[0]).toMatchObject({
      code: 'delta.reference-unknown',
      line: 3,
      column: 14,
    });
  });

  test('can an undeclared use case points at the name', () => {
    const src = `${BASE}operator op "x" {\n  instructions "i"\n  can ghost_case\n}`;
    expect(errorsOf(src)).toEqual([
      {
        code: 'delta.reference-unknown',
        message: 'use case "ghost_case" is not declared in this file',
        line: 11,
        column: 7,
      },
    ]);
  });

  test('a repeated contains name is a collision at the second one', () => {
    const src = `module m\nentity B "b." {\n}\nentity A "a." {\n  contains B, B\n}`;
    expect(errorsOf(src)).toEqual([
      {
        code: 'delta.name-collision',
        message: '"B" is listed twice',
        line: 5,
        column: 15,
      },
    ]);
  });

  test('a repeated can name is a collision at the second one', () => {
    const src = `${BASE}operator op "x" {\n  instructions "i"\n  can u, u\n}`;
    expect(errorsOf(src)).toEqual([
      {
        code: 'delta.name-collision',
        message: '"u" is listed twice',
        line: 11,
        column: 10,
      },
    ]);
  });

  test('a repeated approval name is a collision', () => {
    const src = `${BASE}operator op "x" {\n  instructions "i"\n  can u\n  approval u, u\n}`;
    expect(codes(src)).toEqual(['delta.name-collision']);
  });

  test('a repeated references name is a collision', () => {
    const src = `module m\nentity B "b." {\n}\nentity A "a." {\n  references B, B\n}`;
    expect(codes(src)).toEqual(['delta.name-collision']);
  });

  test('delta and extras errors come together, sorted by line', () => {
    const src = `module m\nentity A "a." {\n  states s\n  contains Ghost\n  go() "g." {\n    s -> nowhere\n  }\n}`;
    expect(errorsOf(src).map((e) => [e.line, e.code])).toEqual([
      [4, 'delta.reference-unknown'],
      [6, 'delta.reference-unknown'],
    ]);
  });
});

describe('checkLang IR rules', () => {
  const op = (head: string, body = 'can u') =>
    `${BASE}operator ${head} {\n  instructions "i"\n  ${body}\n}`;
  const at = (src: string) => {
    const [e] = errorsOf(src);
    return [e?.code, e?.message, e?.line, e?.column];
  };

  test('approval outside can', () => {
    const src = `${BASE}usecase v "x" {\n  when "w"\n  uses A.go\n}\noperator op "x" {\n  instructions "i"\n  can u\n  approval v\n}`;
    expect(at(src)).toEqual([
      'validate.operator-approval-unknown',
      'operator:op: requiresApproval cites usecase:v, which is not in useCases',
      13,
      1,
    ]);
  });

  test('a one-line file with 800k positions reports instead of throwing', () => {
    // 700k still passes with Math.min(...columns); 800k overflows the call stack.
    const names = Array.from({ length: 800_000 }, (_, i) => `x${i}`).join(', ');
    const r = checkLang(
      `module m usecase u "x" { when "w" } operator op "x" { instructions "i" can u approval ${names} }`,
    );
    expect(r.ok).toBe(false);
    expect(
      !r.ok &&
        r.errors.some((e) => e.code === 'validate.operator-approval-unknown'),
    ).toBe(true);
  }, 30_000);

  test('operator name format', () => {
    expect(at(op('Order_Operator "x"'))).toEqual([
      'validate.operator-name-format',
      'operator:Order_Operator: name must be kebab-case with up to 64 characters',
      9,
      1,
    ]);
  });

  test('empty instructions', () => {
    const src = `${BASE}operator op "x" {\n  instructions ""\n  can u\n}`;
    expect(at(src)).toEqual([
      'validate.required-empty',
      'operator:op: instructions is required and cannot be empty',
      9,
      1,
    ]);
  });

  test('duplicate operator points at the second', () => {
    const src = `${op('op "x"')}\n${op('op "x"').slice(BASE.length)}`;
    expect(at(src)).toEqual([
      'validate.duplicate-id',
      'duplicate ID operator:op (also declared in module.agentic:9)',
      13,
      1,
    ]);
  });

  test('references a value object', () => {
    const src = `module m\nvalue Money "x" {\n  a: number\n}\nentity O "o." {\n  references Money\n}`;
    expect(at(src)).toEqual([
      'validate.references-value-object',
      'entity:O: references can only point to an entity, not to valueobject:Money',
      5,
      1,
    ]);
  });

  test('two owners point at the first owner by id', () => {
    const src = `module m\nentity B "b." {\n  contains C\n}\nentity A "a." {\n  contains C\n}\nentity C "c." {\n}`;
    expect(at(src)).toEqual([
      'validate.contains-multiple-owners',
      'entity:C is in the contains of more than one owner (entity:A, entity:B)',
      5,
      1,
    ]);
  });

  test('a contains cycle points at the entity that closes it', () => {
    const src = `module m\nentity A "a." {\n  contains B\n}\nentity B "b." {\n  contains A\n}`;
    expect(at(src)).toEqual([
      'validate.contains-cycle',
      'entity:B: contains cycle between entities',
      5,
      1,
    ]);
  });

  test('a port of a contained entity points at port', () => {
    const src = `module m\nentity A "a." {\n  contains B\n}\nentity B "b." {\n}\nport Repo of B "x" {\n}`;
    expect(at(src)).toEqual([
      'validate.port-root-not-aggregate',
      'port:Repo: root cites entity:B, which is not an aggregate root',
      7,
      1,
    ]);
  });

  test('empty description, empty instructions and approval outside can: three errors, one position', () => {
    const src = `${BASE}usecase v "x" {\n  when "w"\n  uses A.go\n}\noperator op "" {\n  instructions ""\n  can u\n  approval v\n}`;
    const errors = errorsOf(src);
    expect(errors.map((e) => e.code)).toEqual([
      'validate.required-empty',
      'validate.required-empty',
      'validate.operator-approval-unknown',
    ]);
    expect(new Set(errors.map((e) => `${e.line}:${e.column}`)).size).toBe(1);
  });

  test('an error of step 2 stops step 3', () => {
    const src = `${BASE}operator op "x" {\n  instructions "i"\n  can u\n  approval ghost\n}\nentity Z "z." {\n  contains Ghost\n}`;
    expect(codes(src)).toEqual(['delta.reference-unknown']);
  });

  test.each([
    ['orders.agentic', ordersSource],
    ['Appendix B, port and use case', SHOP],
    ['Appendix B, relations and operator', SHOP_OPERATOR],
  ])('%s passes without error', (_name, source) => {
    expect(checkLang(source)).toMatchObject({ ok: true });
  });
});
