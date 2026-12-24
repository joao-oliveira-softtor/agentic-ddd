import { formatCoded } from '../../contracts/codes';
import { Registry } from '@agentic-ddd/decorators';
import {
  dataName,
  fieldErrors,
  pascalOfSnake,
  splitOptional,
  validateDelta,
  type Delta,
} from '../delta/schema';
import type { ErrorCode } from '../../contracts/codes';
import type { IR } from '../../contracts/ir';
import { holding, type Unholdable } from '../graph';
import { validate } from '../validate';
import { langIR } from './build-ir';
import { constrainedFields, constraintErrors } from './constraints';
import {
  parseLang,
  positionOf,
  type LangExtras,
  type Positions,
  type Written,
} from './parse';
import { shown, tokenize, type LangError, type Position } from './tokens';
import { languageOf, localize } from './wording';

export type CheckResult =
  | {
      ok: true;
      delta: Delta;
      ir: IR;
      extras: LangExtras;
      written: Written;
    }
  | { ok: false; errors: LangError[] };

// Same position keeps the production order: the sort is stable.
const compareErrors = (a: Position, b: Position): number =>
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
  data: 'data',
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

/** The class names the declarations of the file take. */
const classNames = (delta: Delta): Set<string> =>
  new Set([
    ...[
      ...delta.entities,
      ...delta.valueObjects,
      ...delta.ports,
      ...delta.events,
    ].map((x) => x.name),
    ...delta.useCases.map((u) => pascalOfSnake(u.name)),
  ]);

// The fields as the ones of a value, and the names the generated class needs for itself.
function dataErrors(
  delta: Delta,
  { data }: LangExtras,
  positions: Positions,
): LangError[] {
  const taken = classNames(delta);
  return delta.entities.flatMap((e, i) => {
    const fields = data.get(e.name);
    if (!fields) return [];
    const at = `entities[${i}]`;
    const name = (path: string, message: string) => ({
      code: 'delta.invalid-identifier' as const,
      path,
      message,
    });
    const own = fields.flatMap((f, j) => {
      const { id } = splitOptional(f.name);
      const path = `${at}.data[${j}].name`;
      if (id === 'id') return [name(path, ID_FIELD)];
      return id === 'state' && e.states ? [name(path, STATE_FIELD)] : [];
    });
    const methods = e.methods.flatMap((m, j) =>
      m.name === 'data' && !m.static
        ? [name(`${at}.methods[${j}].name`, DATA_METHOD)]
        : [],
    );
    const clash = taken.has(dataName(e.name))
      ? [
          {
            code: 'delta.name-collision' as const,
            path: `${at}.name`,
            message: `the data of entity ${shown(e.name)} takes the name ${shown(dataName(e.name))}, which another declaration in this file has`,
          },
        ]
      : [];
    return positionedErrors(
      [...fieldErrors(delta, `${at}.data`, fields), ...own, ...methods, ...clash],
      positions,
    );
  });
}
const ID_FIELD =
  '"id" cannot be a data field: every entity already has its id';
const STATE_FIELD =
  '"state" cannot be a data field: the current state already comes from the states of the entity';
const DATA_METHOD =
  '"data" cannot name a method of an entity that declares data: the generated class already uses it';

// Gate T sees only `#data: LoanData`, never the fields: what the entity may hold is settled here, by the same rule.
const UNHOLDABLE: Readonly<Record<Unholdable, readonly [ErrorCode, string]>> = {
  'foreign-root': [
    'verify.tactical-foreign-root',
    'it is the root of another aggregate: keep its id, as text',
  ],
  'foreign-child': [
    'verify.tactical-foreign-child',
    'it belongs to another aggregate: keep its id, as text',
  ],
  'vo-outside-contains': [
    'verify.tactical-vo-outside-contains',
    'it is not in the contains of the entity: add it there',
  ],
};

const heldErrors = (
  delta: Delta,
  { data }: LangExtras,
  ir: IR,
  positions: Positions,
): LangError[] =>
  delta.entities.flatMap((e, i) => {
    const problemOf = holding(ir, e.name);
    return (data.get(e.name) ?? []).flatMap((f, j) => {
      const type = f.type.replace(/(\[\])+$/, '');
      const problem = problemOf(type);
      if (!problem) return [];
      const [code, why] = UNHOLDABLE[problem];
      return [
        {
          code,
          message: `${shown(type)} cannot be the type of a data field of ${shown(e.name)}: ${why}`,
          ...positionOf(positions, `entities[${i}].data[${j}].type`),
        },
      ];
    });
  });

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
  for (const { message, path } of constraintErrors(delta, extras))
    add('lang.constraint-invalid', message, path);
  return [...errors, ...dataErrors(delta, extras, positions)];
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
  return { ok: false, errors: translate(source, result.errors) };
}

function translate(source: string, errors: readonly LangError[]): LangError[] {
  const language = languageOf(source);
  return errors.map((e) => ({ ...e, message: localize(e, language) }));
}

// A proposal is read against the project too: the item may live in the text or in the base.
const forProposal = (source: string, errors: readonly LangError[]) =>
  translate(source, errors).map((e) =>
    e.code === 'delta.reference-unknown'
      ? {
          ...e,
          message: e.message
            .replaceAll('in this file', 'in this text or in the project')
            .replaceAll('neste arquivo', 'neste texto nem no projeto'),
        }
      : e,
  );

type ProposalRead =
  | {
      ok: true;
      delta: unknown;
      positions: Positions;
      extras: LangExtras;
      module: string;
    }
  | { ok: false; errors: LangError[] };

// F2: the text may cite items of the base but cannot carry operators, relations or entity data yet.
function readProposal(source: string): ProposalRead {
  const parsed = parseLang(source);
  if (!parsed.ok) return { ok: false, errors: parsed.errors };
  const { positions, extras } = parsed;
  const { entities } = parsed.delta as Delta;
  const paths = [
    ...entities.flatMap((e, i) =>
      extras.data.has(e.name) ? [`entities[${i}].data`] : [],
    ),
    ...extras.operators.map((_, i) => `operators[${i}]`).slice(0, 1),
    ...extras.relations.flatMap((r, i) => [
      ...(r.contains.length > 0 ? [`entities[${i}].contains[0]`] : []),
      ...(r.references.length > 0 ? [`entities[${i}].references[0]`] : []),
    ]),
  ].map((path) => positionOf(positions, path));
  if (paths.length > 0) {
    const first = paths.sort(compareErrors)[0] as Position;
    return {
      ok: false,
      errors: [
        {
          code: 'lang.not-proposable',
          message: NOT_PROPOSABLE,
          line: first.line,
          column: first.column,
        },
      ],
    };
  }
  return {
    ok: true,
    delta: parsed.delta,
    positions,
    extras,
    module: (parsed.delta as { module: string }).module,
  };
}

const NOT_PROPOSABLE =
  'operators, relations (contains, references) and entity data cannot be proposed as text yet: propose only new entities, values, events, ports and use cases';

export function parseProposal(
  source: string,
): { ok: true; module: string } | { ok: false; errors: LangError[] } {
  const read = readProposal(source);
  return read.ok
    ? { ok: true, module: read.module }
    : { ok: false, errors: forProposal(source, read.errors) };
}

const NOT_PROPOSABLE_FIELDS =
  'field constraints and descriptions (min, integer, values, a field description) cannot be proposed as text for a module written in decorators';

// Decision G1: a module in decorators cannot carry a field constraint or description in text.
const fieldRefusals = (
  read: Extract<ProposalRead, { ok: true }>,
): LangError[] =>
  constrainedFields(read.delta as Delta, read.extras)
    .map((f) => positionOf(read.positions, f.path))
    .sort(compareErrors)
    .map((p) => ({
      code: 'lang.not-proposable',
      message: NOT_PROPOSABLE_FIELDS,
      line: p.line,
      column: p.column,
    }));

export function checkProposal(
  source: string,
  base: IR | null,
  options: { readonly textModule?: boolean } = {},
): { ok: true; delta: Delta } | { ok: false; errors: LangError[] } {
  const read = readProposal(source);
  if (!read.ok) return { ok: false, errors: forProposal(source, read.errors) };
  const refusals = options.textModule ? [] : fieldRefusals(read);
  if (refusals.length > 0)
    return { ok: false, errors: forProposal(source, refusals) };
  const checked = validateDelta(read.delta, { base });
  // A module in text keeps its constraints: the same check as the whole file, at the fragment's positions.
  const errors = checked.ok
    ? options.textModule
      ? constraintErrors(checked.delta, read.extras).map((e) => ({
          code: 'lang.constraint-invalid' as const,
          message: e.message,
          ...positionOf(read.positions, e.path),
        }))
      : []
    : positionedErrors(checked.errors, read.positions);
  if (checked.ok && errors.length === 0)
    return { ok: true, delta: checked.delta };
  return {
    ok: false,
    errors: forProposal(source, errors.sort(compareErrors)),
  };
}

/**
 * The text of the base with the fragment at the end, without the fragment's `module` line (found
 * by the lexer, so a comment before it or either language does not matter). The fragment was
 * checked alone and the result is checked again by the caller.
 */
export function appendFragment(base: string, fragment: string): string {
  const src = fragment.normalize('NFC').replace(/^\uFEFF/, '');
  const lexed = tokenize(src);
  // tokens: the module word, its name, then the first declaration (or the end).
  const first = lexed.ok ? lexed.tokens[2] : undefined;
  const lines = src.split('\n');
  const offset = first
    ? lines.slice(0, first.line - 1).reduce((n, l) => n + l.length + 1, 0) +
      first.column -
      1
    : 0;
  return `${base.trimEnd()}\n\n${src.slice(offset).trim()}\n`;
}

export const proposalMessage = (errors: readonly LangError[]): string =>
  `${errors.length} error(s) in the text${errors.length > 10 ? ', first 10' : ''}:\n` +
  errors
    .slice(0, 10)
    .map((e) => `${e.line}:${e.column}: ${formatCoded(e)}`)
    .join('\n');

function positionedErrors(
  errors: readonly { code: LangError['code']; message: string; path: string }[],
  positions: Positions,
): LangError[] {
  return errors.map(({ code, message, path }) => ({
    code,
    message: message.replace(
      /^Too big: expected array to have <=(\d+) items$/,
      (_, n) => tooMany(listWord(path), Number(n)),
    ),
    ...positionOf(positions, path),
  }));
}

function checkCanonical(
  source: string,
  options: { readonly file?: string } = {},
): CheckResult {
  const parsed = parseLang(source);
  if (!parsed.ok) return parsed;
  const { positions, extras, written } = parsed;
  const checked = validateDelta(parsed.delta);
  const errors = [
    ...(checked.ok ? [] : positionedErrors(checked.errors, positions)),
    // Only a valid Delta (its own limits hold); checkExtras caps the extras' lists at MAX_EXTRAS itself.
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
  const last =
    irErrors.length > 0
      ? irErrors
      : heldErrors(checked.delta, extras, ir, positions);
  if (last.length > 0) return { ok: false, errors: last.sort(compareErrors) };
  return { ok: true, delta: checked.delta, ir, extras, written };
}
