import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { checkLang } from './check';
import { positionOf } from './parse';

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
