import { LIMITS, NAME_MAX, TEXT_MAX, type Delta } from '../delta/schema';
import type { FieldRules } from './fields';
import type { LangExtras } from './parse';

type Kind = 'string' | 'number' | 'flag' | 'list' | 'named';

const kindOf = (type: string): Kind => {
  if (type.endsWith('[]')) return 'list';
  if (type === 'string' || type === 'number') return type;
  return type === 'boolean' || type === 'Date' ? 'flag' : 'named';
};

// The table of decision A, in the order the first reason is reported.
const MISFITS: readonly (readonly [
  (kind: Kind, rules: FieldRules) => boolean,
  string,
])[] = [
  [
    (kind) => kind === 'named',
    'a field of a declared type cannot have constraints or a description',
  ],
  [
    (_, r) => r.min !== undefined && r.min > Number.MAX_SAFE_INTEGER,
    '"min" is above 9007199254740991',
  ],
  [
    (kind, r) => !!r.integer && kind !== 'number',
    '"integer" applies only to number fields',
  ],
  [
    (kind, r) => r.min !== undefined && kind === 'flag',
    '"min" applies only to text, number and list fields',
  ],
  [
    (kind, r) => !!r.values && kind !== 'string',
    '"values" applies only to text fields',
  ],
  [
    (_, r) => (r.values?.length ?? 0) > LIMITS.states,
    `"values" lists more than ${LIMITS.states} values`,
  ],
  [
    (_, r) => !!r.values?.some((v) => v.trim() === '' || v.length > NAME_MAX),
    `a value of "values" is blank or longer than ${NAME_MAX} characters`,
  ],
  [
    (_, r) =>
      r.description !== undefined &&
      (r.description.trim() === '' || r.description.length > TEXT_MAX),
    `a description is blank or longer than ${TEXT_MAX} characters`,
  ],
  [
    (_, r) => !!r.values && r.min !== undefined,
    '"min" and "values" cannot be combined on a text field',
  ],
];

// The first reason `rules` do not fit a field of `type`, or null.
export function constraintProblem(
  type: string,
  rules: FieldRules,
): string | null {
  const kind = kindOf(type);
  const misfit = MISFITS.find(([misfits]) => misfits(kind, rules));
  if (misfit) return misfit[1];
  const seen = new Set<string>();
  const repeated = rules.values?.find((v) => seen.size === seen.add(v).size);
  return repeated === undefined
    ? null
    : `values lists ${JSON.stringify(repeated)} twice`;
}

/** One entry per field that has rules or a description; `path` is the field's. */
export function constrainedFields(
  delta: Delta,
  { fieldRules, data }: Pick<LangExtras, 'fieldRules' | 'data'>,
): { path: string; type: string; rules: FieldRules }[] {
  const sections = [
    ...delta.entities.map((e, i) => ({
      owner: `entity:${e.name}/data`,
      path: `entities[${i}].data`,
      fields: data.get(e.name) ?? [],
    })),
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
      const r = fieldRules.get(`${owner}/${f.name.replace(/\?$/, '')}`);
      return r ? [{ path: `${path}[${j}]`, type: f.type, rules: r }] : [];
    }),
  );
}

/** One entry per field whose rules do not fit its type; `path` is the field's. */
export const constraintErrors = (
  delta: Delta,
  extras: Pick<LangExtras, 'fieldRules' | 'data'>,
): { message: string; path: string }[] =>
  constrainedFields(delta, extras).flatMap((f) => {
    const message = constraintProblem(f.type, f.rules);
    return message ? [{ message, path: f.path }] : [];
  });
