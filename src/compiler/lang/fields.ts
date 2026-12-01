import { z, type ZodType } from 'zod';
import { compareStrings } from '../canonical';
import { literal } from '../delta/render';
import { parseType, splitOptional, type TypeExpr } from '../delta/schema';

export interface FieldRules {
  readonly description?: string;
  readonly min?: number;
  readonly integer?: true;
  readonly values?: readonly string[];
}
/** Key: `<owner id>/<input|output|payload|fields>/<field name without ?>`, e.g. `usecase:create_order/input/order_id`. */
export type FieldRulesMap = ReadonlyMap<string, FieldRules>;

/** One step of a zod chain, in the order it is applied. */
export type Step =
  | {
      readonly kind: 'base';
      readonly name: 'string' | 'number' | 'boolean' | 'datetime' | 'unknown';
    }
  | { readonly kind: 'array'; readonly of: readonly Step[] }
  | {
      readonly kind: 'object';
      readonly fields: readonly {
        readonly name: string;
        readonly steps: readonly Step[];
      }[];
    }
  | { readonly kind: 'int' }
  | { readonly kind: 'min'; readonly n: number }
  | { readonly kind: 'enum'; readonly values: readonly string[] }
  | { readonly kind: 'describe'; readonly text: string }
  | { readonly kind: 'optional' };

type Field = { readonly name: string; readonly type: string };
type FieldSteps = { readonly name: string; readonly steps: readonly Step[] }[];

const MAX_OPEN_VALUES = 5; // decision A: depth, the low end of #218 note 1 (5 to 10)
const MAX_EXPANDED_FIELDS = 100; // decision A: size per schema, Delta LIMITS.fields
/** One per schema: `expanded` counts the value object fields written so far. */
interface Expansion {
  readonly values: ReadonlyMap<string, readonly Field[]>;
  readonly rules: FieldRulesMap;
  expanded: number;
}

const UNKNOWN: Step = { kind: 'base', name: 'unknown' };

function valueSteps(
  name: string,
  x: Expansion,
  open: readonly string[],
): Step[] {
  const fields = x.values.get(name);
  if (
    !fields ||
    open.includes(name) ||
    open.length >= MAX_OPEN_VALUES ||
    x.expanded + fields.length > MAX_EXPANDED_FIELDS
  ) {
    return [UNKNOWN];
  }
  x.expanded += fields.length;
  return [
    {
      kind: 'object',
      fields: stepsOf(fields, `valueobject:${name}/fields`, x, [...open, name]),
    },
  ];
}

function typeSteps(t: TypeExpr, x: Expansion, open: readonly string[]): Step[] {
  switch (t.kind) {
    case 'array':
      return [{ kind: 'array', of: typeSteps(t.of, x, open) }];
    case 'ref':
      return valueSteps(t.name, x, open);
    case 'primitive':
      return [
        // JSON Schema cannot represent a Date, so schemas carry it as an ISO string.
        { kind: 'base', name: t.name === 'Date' ? 'datetime' : t.name },
      ];
    default:
      throw new Error('Unhandled case: ' + String(t satisfies never));
  }
}

const isText = (t: TypeExpr): boolean =>
  t.kind === 'primitive' && t.name === 'string';

// The steps the rules add after the type's own.
const constraintSteps = (rule: FieldRules): Step[] =>
  [
    rule.integer ? ({ kind: 'int' } as const) : null,
    rule.min === undefined ? null : ({ kind: 'min', n: rule.min } as const),
    rule.description === undefined
      ? null
      : ({ kind: 'describe', text: rule.description } as const),
  ].filter((s) => s !== null);

// The Delta was validated, so every type parses.
function stepsOf(
  fields: readonly Field[],
  owner: string,
  x: Expansion,
  open: readonly string[],
): FieldSteps {
  // Same key as render.ts: the raw name, `?` included.
  return [...fields]
    .sort((a, b) => compareStrings(a.name, b.name))
    .map((f) => {
      const { id, optional } = splitOptional(f.name);
      const type = parseType(f.type)!;
      const rule = x.rules.get(`${owner}/${id}`);
      // z.enum takes the place of z.string().
      const own: Step[] =
        rule?.values && isText(type)
          ? [{ kind: 'enum', values: rule.values }]
          : typeSteps(type, x, open);
      const steps: Step[] = [
        ...own,
        ...(rule ? constraintSteps(rule) : []),
        ...(optional ? [{ kind: 'optional' } as const] : []),
      ];
      return { name: id, steps };
    });
}

/** The fields in raw-name order, `owner` being `<item id>/<section>`. Named types expand only with `valueObjects`. */
export function fieldSteps(
  fields: readonly Field[],
  owner: string,
  rules: FieldRulesMap,
  valueObjects: ReadonlyMap<string, readonly Field[]> = new Map(),
): FieldSteps {
  return stepsOf(
    fields,
    owner,
    { values: valueObjects, rules, expanded: 0 },
    [],
  );
}

function baseZod(name: Extract<Step, { kind: 'base' }>['name']): ZodType {
  switch (name) {
    case 'string':
      return z.string();
    case 'number':
      return z.number();
    case 'boolean':
      return z.boolean();
    case 'datetime':
      return z.iso.datetime();
    case 'unknown':
      return z.unknown();
    default:
      throw new Error('Unhandled case: ' + String(name satisfies never));
  }
}

export function toZod(steps: readonly Step[]): ZodType {
  let cur: ZodType | undefined;
  for (const s of steps) {
    switch (s.kind) {
      case 'base':
        cur = baseZod(s.name);
        break;
      case 'array':
        cur = z.array(toZod(s.of));
        break;
      case 'object':
        cur = z.object(
          Object.fromEntries(s.fields.map((f) => [f.name, toZod(f.steps)])),
        );
        break;
      case 'int':
        cur = (cur as z.ZodNumber).int();
        break;
      case 'min':
        cur = (cur as z.ZodString).min(s.n);
        break;
      case 'enum':
        cur = z.enum(s.values as [string, ...string[]]);
        break;
      case 'describe':
        cur = cur!.describe(s.text);
        break;
      case 'optional':
        cur = cur!.optional();
        break;
      default:
        throw new Error('Unhandled case: ' + String(s satisfies never));
    }
  }
  return cur!;
}

/** The same chain as code; client text enters only through `literal`. */
export function toSource(steps: readonly Step[]): string {
  return steps
    .map((s): string => {
      switch (s.kind) {
        case 'base':
          return s.name === 'datetime' ? 'z.iso.datetime()' : `z.${s.name}()`;
        case 'array':
          return `z.array(${toSource(s.of)})`;
        case 'object':
          return s.fields.length === 0
            ? 'z.object({})'
            : `z.object({ ${s.fields.map((f) => `${f.name}: ${toSource(f.steps)}`).join(', ')} })`;
        case 'int':
          return '.int()';
        case 'min':
          return `.min(${s.n})`;
        case 'enum':
          return `z.enum([${s.values.map(literal).join(', ')}])`;
        case 'describe':
          return `.describe(${literal(s.text)})`;
        case 'optional':
          return '.optional()';
        default:
          throw new Error('Unhandled case: ' + String(s satisfies never));
      }
    })
    .join('');
}
