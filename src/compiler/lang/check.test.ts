import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { checkLang, positionOf } from './check';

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
    expect(e?.code).toStartWith('delta.');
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

  test('errors come ordered by line', () => {
    const src = `module m\nentity Order "d" {\n  states a | b\n  go() "d" {\n    a -> x\n  }\n  back() "d" {\n    b -> y\n  }\n}`;
    const lines = errorsOf(src).map((e) => e.line);
    expect(lines).toHaveLength(2);
    expect(lines).toEqual([...lines].sort((a, b) => a - b));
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

  test('a path with no parent is 1:1', () => {
    expect(positionOf(positions, 'ports')).toEqual({ line: 1, column: 1 });
    expect(positionOf(positions, '')).toEqual({ line: 1, column: 1 });
  });
});
