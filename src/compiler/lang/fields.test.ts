import { describe, expect, test } from 'bun:test';
import { z } from 'zod';
import { literal } from '../delta/render';
import {
  fieldSteps,
  toSource,
  toZod,
  type FieldRules,
  type FieldRulesMap,
  type Step,
} from './fields';

const OWNER = 'usecase:u/input';
const json = (s: z.ZodType) => {
  const { $schema: _, ...rest } = z.toJSONSchema(s, { io: 'input' });
  return rest;
};
const rulesFor = (entries: Record<string, FieldRules>): FieldRulesMap =>
  new Map(Object.entries(entries).map(([k, v]) => [`${OWNER}/${k}`, v]));

// One schema from fields+rules through both back ends.
const both = (
  fields: readonly { name: string; type: string }[],
  rules: FieldRulesMap,
  values?: ReadonlyMap<string, readonly { name: string; type: string }[]>,
) => {
  const steps: Step[] = [
    { kind: 'object', fields: fieldSteps(fields, OWNER, rules, values) },
  ];
  const src = toSource(steps);
  // eslint-disable-next-line typescript/no-implied-eval
  const fromSource = new Function('z', 'return ' + src)(z) as z.ZodType;
  return { zod: json(toZod(steps)), source: json(fromSource), src };
};

describe('fieldSteps, toZod and toSource', () => {
  test('the brief example gives the measured JSON Schema, in name order', () => {
    const { zod, source } = both(
      [
        { name: 'q', type: 'number' },
        { name: 'p', type: 'number' },
        { name: 'id', type: 'string' },
        { name: 'st', type: 'string' },
        { name: 'it', type: 'string[]' },
      ],
      rulesFor({
        q: { integer: true, min: 1, description: 'Q' },
        p: { min: 0 },
        id: { min: 1, description: 'Id' },
        st: { values: ['pending'] },
        it: { min: 1 },
      }),
    );
    expect(JSON.stringify(zod)).toBe(
      '{"type":"object","properties":{"id":{"type":"string","minLength":1,"description":"Id"},"it":{"minItems":1,"type":"array","items":{"type":"string"}},"p":{"type":"number","minimum":0},"q":{"type":"integer","minimum":1,"maximum":9007199254740991,"description":"Q"},"st":{"type":"string","enum":["pending"]}},"required":["id","it","p","q","st"]}',
    );
    expect(source).toEqual(zod);
  });

  const table: [string, string, FieldRules, object][] = [
    ['string min', 'string', { min: 2 }, { type: 'string', minLength: 2 }],
    [
      'string values',
      'string',
      { values: ['a', 'b'] },
      { type: 'string', enum: ['a', 'b'] },
    ],
    [
      'string description',
      'string',
      { description: 'D' },
      { type: 'string', description: 'D' },
    ],
    [
      'number integer',
      'number',
      { integer: true },
      {
        type: 'integer',
        minimum: -9007199254740991,
        maximum: 9007199254740991,
      },
    ],
    ['number min', 'number', { min: 0 }, { type: 'number', minimum: 0 }],
    [
      'boolean description',
      'boolean',
      { description: 'B' },
      { type: 'boolean', description: 'B' },
    ],
    [
      'timestamp description',
      'Date',
      { description: 'T' },
      { type: 'string', format: 'date-time', description: 'T' },
    ],
    [
      'list min',
      'number[]',
      { min: 1 },
      { type: 'array', items: { type: 'number' }, minItems: 1 },
    ],
    [
      'list of named type',
      'Thing[]',
      { min: 1, description: 'L' },
      { type: 'array', items: {}, minItems: 1, description: 'L' },
    ],
  ];
  for (const [title, type, rules, expected] of table) {
    test(title, () => {
      const { zod, source } = both(
        [{ name: 'f', type }],
        rulesFor({ f: rules }),
      );
      const prop = (zod as unknown as { properties: { f: object } }).properties
        .f;
      expect(prop).toMatchObject(expected);
      expect(source).toEqual(zod);
    });
  }

  test('chain order: type, int, min, enum instead of string, describe, optional', () => {
    const { src } = both(
      [
        { name: 'a?', type: 'number' },
        { name: 'b?', type: 'string' },
      ],
      rulesFor({
        a: { integer: true, min: 1, description: 'A' },
        b: { values: ['x'], description: 'B' },
      }),
    );
    expect(src).toBe(
      `z.object({ a: z.number().int().min(1).describe('A').optional(), b: z.enum(['x']).describe('B').optional() })`,
    );
  });

  test('description with quotes and backslashes round-trips through literal', () => {
    const text = `it's "q" \\ \${x} \`t\``;
    const { src, zod } = both(
      [{ name: 'f', type: 'string' }],
      rulesFor({ f: { description: text } }),
    );
    expect(src).toContain(literal(text));
    expect(
      (zod as unknown as { properties: { f: { description: string } } })
        .properties.f.description,
    ).toBe(text);
  });

  test('enum values go through literal too', () => {
    const v = `a'b`;
    const { source } = both(
      [{ name: 'f', type: 'string' }],
      rulesFor({ f: { values: [v] } }),
    );
    expect(
      (source as unknown as { properties: { f: { enum: string[] } } })
        .properties.f.enum,
    ).toEqual([v]);
  });

  test('fields come in raw-name order with the ? included', () => {
    const names = fieldSteps(
      [
        { name: 'b', type: 'string' },
        { name: 'a?', type: 'string' },
        { name: 'a', type: 'string' },
      ],
      OWNER,
      new Map(),
    ).map((f) => f.name);
    expect(names).toEqual(['a', 'a', 'b']);
    expect(
      fieldSteps([{ name: 'a?', type: 'string' }], OWNER, new Map())[0]!.steps,
    ).toEqual([{ kind: 'base', name: 'string' }, { kind: 'optional' }]);
  });

  test('a named type without value objects is unknown; with one it expands, reading valueobject rules', () => {
    const values = new Map([['Money', [{ name: 'amount', type: 'number' }]]]);
    const rules = new Map([
      ['valueobject:Money/fields/amount', { min: 0 } as FieldRules],
    ]);
    expect(
      fieldSteps([{ name: 'm', type: 'Money' }], OWNER, rules)[0]!.steps,
    ).toEqual([{ kind: 'base', name: 'unknown' }]);
    const { zod } = both([{ name: 'm', type: 'Money' }], rules, values);
    expect(zod).toMatchObject({
      properties: {
        m: { properties: { amount: { type: 'number', minimum: 0 } } },
      },
    });
  });

  test('an empty list of fields renders z.object({})', () => {
    expect(toSource([{ kind: 'object', fields: [] }])).toBe('z.object({})');
  });
});
