import type { Delta } from '../delta/schema';
import type { FieldRules, FieldRulesMap } from './fields';

type Kind = 'string' | 'number' | 'flag' | 'list' | 'named';

const kindOf = (type: string): Kind => {
  if (type.endsWith('[]')) return 'list';
  if (type === 'string' || type === 'number') return type;
  return type === 'boolean' || type === 'Date' ? 'flag' : 'named';
};

// The first reason `rules` do not fit a field of `type` (the table of decision A), or null.
export function constraintProblem(
  type: string,
  rules: FieldRules,
): string | null {
  const kind = kindOf(type);
  if (kind === 'named') {
    return 'a field of a declared type cannot have constraints or a description';
  }
  if (rules.min !== undefined && rules.min > Number.MAX_SAFE_INTEGER)
    return '"min" is above 9007199254740991';
  if (rules.integer && kind !== 'number')
    return '"integer" applies only to number fields';
  if (rules.min !== undefined && kind === 'flag')
    return '"min" applies only to text, number and list fields';
  if (rules.values && kind !== 'string')
    return '"values" applies only to text fields';
  if (rules.values && rules.min !== undefined)
    return '"min" and "values" cannot be combined on a text field';
  const repeated = rules.values?.find((v, i, all) => all.indexOf(v) !== i);
  return repeated === undefined
    ? null
    : `values lists ${JSON.stringify(repeated)} twice`;
}

/** One entry per field whose rules do not fit its type; `path` is the field's. */
export function constraintErrors(
  delta: Delta,
  rules: FieldRulesMap,
): { message: string; path: string }[] {
  const sections = [
    ...delta.useCases.flatMap((u, i) => [
      {
        owner: `usecase:${u.name}/input`,
        path: `useCases[${i}].input`,
        fields: u.input,
      },
      {
        owner: `usecase:${u.name}/output`,
        path: `useCases[${i}].output`,
        fields: u.output,
      },
    ]),
    ...delta.events.map((e, i) => ({
      owner: `event:${e.name}/payload`,
      path: `events[${i}].payload`,
      fields: e.payload,
    })),
    ...delta.valueObjects.map((v, i) => ({
      owner: `valueobject:${v.name}/fields`,
      path: `valueObjects[${i}].fields`,
      fields: v.fields,
    })),
  ];
  return sections.flatMap(({ owner, path, fields }) =>
    fields.flatMap((f, j) => {
      const r = rules.get(`${owner}/${f.name.replace(/\?$/, '')}`);
      const message = r && constraintProblem(f.type, r);
      return message ? [{ message, path: `${path}[${j}]` }] : [];
    }),
  );
}
