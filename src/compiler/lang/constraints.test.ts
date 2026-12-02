import { describe, expect, test } from 'bun:test';
import type { Delta } from '../delta/schema';
import { constrainedFields, constraintErrors } from './constraints';
import type { FieldRulesMap } from './fields';

const delta = {
  useCases: [
    {
      name: 'u',
      input: [
        { name: 'quantity?', type: 'number' },
        { name: 'plain', type: 'string' },
      ],
      output: [{ name: 'out', type: 'Money' }],
    },
  ],
  events: [{ name: 'E', payload: [{ name: 'tag', type: 'string' }] }],
  valueObjects: [{ name: 'V', fields: [{ name: 'f', type: 'boolean' }] }],
} as unknown as Delta;

const rules: FieldRulesMap = new Map([
  ['usecase:u/input/quantity', { integer: true, min: 1 }],
  ['usecase:u/output/out', { min: 1 }],
  ['event:E/payload/tag', { description: 'd' }],
  ['valueobject:V/fields/f', { min: 1 }],
]);

describe('constrainedFields', () => {
  test('lists every field with rules, with its path, type and rules', () => {
    expect(constrainedFields(delta, rules)).toEqual([
      {
        path: 'useCases[0].input[0]',
        type: 'number',
        rules: { integer: true, min: 1 },
      },
      { path: 'useCases[0].output[0]', type: 'Money', rules: { min: 1 } },
      {
        path: 'events[0].payload[0]',
        type: 'string',
        rules: { description: 'd' },
      },
      { path: 'valueObjects[0].fields[0]', type: 'boolean', rules: { min: 1 } },
    ]);
  });

  test('constraintErrors keeps only the ones that do not fit their type', () => {
    expect(constraintErrors(delta, rules).map((e) => e.path)).toEqual([
      'useCases[0].output[0]',
      'valueObjects[0].fields[0]',
    ]);
  });
});
