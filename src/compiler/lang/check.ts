import { Registry } from '@agentic-ddd/decorators';
import { validateDelta, type Delta } from '../delta/schema';
import type { IR } from '../../contracts/ir';
import { validate } from '../validate';
import { langIR } from './build-ir';
import {
  parseLang,
  positionOf,
  type LangExtras,
  type Positions,
} from './parse';
import { shown, type LangError } from './tokens';
import { languageOf, localize } from './wording';

export type CheckResult =
  { ok: true; delta: Delta; ir: IR } | { ok: false; errors: LangError[] };

// Same position keeps the production order: the sort is stable.
const compareErrors = (a: LangError, b: LangError): number =>
  a.line - b.line || a.column - b.column;

// #218 note 4: "The Delta caps its arrays at 200"
const MAX_EXTRAS = 200;

// English word of a list in the text, by the last non-index segment of its Delta path; the same
// word is the Keyword id, so wording.ts finds the Portuguese one in KEYWORDS.
const HAND_WORDS: Readonly<Record<string, string>> = {
  methods: 'method',
  params: 'parameter',
  fields: 'field',
  payload: 'field',
  from: 'transition',
};
const SEGMENT_WORDS: Readonly<Record<string, string>> = {
  entities: 'entity',
  valueObjects: 'value',
  events: 'event',
  useCases: 'usecase',
  ports: 'port',
  invariants: 'rule',
  examples: 'example',
  requiresApproval: 'approval',
  operators: 'operator',
  states: 'states',
  emits: 'emits',
  uses: 'uses',
  input: 'input',
  output: 'output',
  contains: 'contains',
  references: 'references',
};
function listWord(path: string): string {
  const segments = path.replaceAll(/\[\d+\]/g, '').split('.');
  const last = segments.at(-1) ?? '';
  const parent = segments.at(-2);
  if (last === 'ports' && parent === 'useCases') return 'needs';
  if (last === 'useCases' && parent === 'operators') return 'can';
  return (
    (Object.hasOwn(HAND_WORDS, last)
      ? HAND_WORDS[last]
      : SEGMENT_WORDS[last]) ?? last
  );
}

const tooMany = (word: string, limit: number) =>
  `too many items in the "${word}" list: the limit is ${limit}`;

// Names cited by `contains`, `references`, `can` and `approval` must exist and be listed once.
function checkExtras(
  delta: Delta,
  extras: LangExtras,
  positions: Positions,
): LangError[] {
  const errors: LangError[] = [];
  const add = (code: LangError['code'], message: string, path: string) =>
    errors.push({ code, message, ...positionOf(positions, path) });
  const known = new Set([
    ...delta.entities.map((e) => e.name),
    ...delta.valueObjects.map((v) => v.name),
  ]);
  const useCases = new Set(delta.useCases.map((u) => u.name));
  const list = (
    names: readonly string[],
    path: string,
    exists: ReadonlySet<string> | null,
    unknown: (name: string) => string,
  ) => {
    if (names.length > MAX_EXTRAS)
      return add(
        'delta.schema-invalid',
        tooMany(listWord(path), MAX_EXTRAS),
        `${path}[${MAX_EXTRAS}]`,
      );
    // One error per distinct name: a hostile list cannot multiply them.
    const seen = new Set<string>();
    const repeated = new Set<string>();
    names.forEach((name, n) => {
      if (exists && !seen.has(name) && !exists.has(name))
        add('delta.reference-unknown', unknown(name), `${path}[${n}]`);
      if (seen.has(name) && !repeated.has(name)) {
        repeated.add(name);
        add(
          'delta.name-collision',
          `${shown(name)} is listed twice`,
          `${path}[${n}]`,
        );
      }
      seen.add(name);
    });
  };
  const unknownName = (x: string) =>
    `${shown(x)} is not an entity or value declared in this file`;
  extras.relations.forEach((r, i) => {
    list(r.contains, `entities[${i}].contains`, known, unknownName);
    list(r.references, `entities[${i}].references`, known, unknownName);
  });
  if (extras.operators.length > MAX_EXTRAS)
    add(
      'delta.schema-invalid',
      tooMany('operator', MAX_EXTRAS),
      `operators[${MAX_EXTRAS}]`,
    );
  else
    extras.operators.forEach((o, j) => {
      list(
        o.useCases,
        `operators[${j}].useCases`,
        useCases,
        (x) => `use case ${shown(x)} is not declared in this file`,
      );
      list(
        o.requiresApproval,
        `operators[${j}].requiresApproval`,
        null,
        String,
      );
    });
  return errors;
}

// The leftmost mapped column of each line, built once (no spread: a huge line overflows the stack).
function leftmostColumns(positions: Positions) {
  const columns = new Map<number, number>();
  for (const { line, column } of positions.values())
    if (column < (columns.get(line) ?? Infinity)) columns.set(line, column);
  return columns;
}

// The line is the one after the last ":" of `source`; the column is the leftmost mapped on that line.
function irErrorPosition(
  source: string | null,
  columns: ReadonlyMap<number, number>,
) {
  const line = Number(source?.slice(source.lastIndexOf(':') + 1));
  const column = columns.get(line);
  return column === undefined ? { line: 1, column: 1 } : { line, column };
}

// Only here do messages leave their canonical English: one place, every failure path.
export function checkLang(
  source: string,
  options: { readonly file?: string } = {},
): CheckResult {
  const result = checkCanonical(source, options);
  if (result.ok) return result;
  const language = languageOf(source);
  return {
    ok: false,
    errors: result.errors.map((e) => ({
      ...e,
      message: localize(e, language),
    })),
  };
}

function checkCanonical(
  source: string,
  options: { readonly file?: string } = {},
): CheckResult {
  const parsed = parseLang(source);
  if (!parsed.ok) return parsed;
  const { positions, extras } = parsed;
  const checked = validateDelta(parsed.delta);
  const errors = [
    ...(checked.ok ? [] : checked.errors).map(({ code, message, path }) => ({
      code,
      message: message.replace(
        /^Too big: expected array to have <=(\d+) items$/,
        (_, n) => tooMany(listWord(path), Number(n)),
      ),
      ...positionOf(positions, path),
    })),
    // Only a valid Delta: the extras then hold at most 200 names per list and the Delta's own limits hold.
    ...(checked.ok ? checkExtras(checked.delta, extras, positions) : []),
  ];
  if (!checked.ok || errors.length > 0)
    return { ok: false, errors: errors.sort(compareErrors) };
  const ir = langIR({
    delta: checked.delta,
    extras,
    positions,
    file: options.file ?? 'module.agentic',
  });
  const columns = leftmostColumns(positions);
  const irErrors = validate(ir, new Registry(), '').map((e) => ({
    code: e.code,
    message: e.message,
    ...irErrorPosition(e.source, columns),
  }));
  if (irErrors.length > 0)
    return { ok: false, errors: irErrors.sort(compareErrors) };
  return { ok: true, delta: checked.delta, ir };
}
