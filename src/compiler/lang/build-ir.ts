import { posix } from 'node:path';
import { z, type ZodType } from 'zod';
import { byId, compareStrings } from '../canonical';
import {
  parseType,
  splitOptional,
  type Delta,
  type TypeExpr,
} from '../delta/schema';
import type {
  IR,
  IREntity,
  IROperator,
  IREvent,
  IRInvariant,
  IRMethod,
  IRPort,
  IRUseCase,
  IRValueObject,
  JsonSchema,
} from '../../contracts/ir';
import { DEFAULT_LIMITS } from '@agentic-ddd/decorators';
import { positionOf, type LangExtras, type Positions } from './parse';

export interface LangIRInput {
  readonly delta: Delta;
  readonly extras?: LangExtras;
  readonly positions: Positions;
  /** Path of the `.agentic` file with `/` separators; it becomes `source` and the module path. */
  readonly file: string;
}

type Entity = Delta['entities'][number];
type Method = Entity['methods'][number];
type Rule = Entity['invariants'][number];
type Field = { readonly name: string; readonly type: string };

function zodOf(t: TypeExpr): ZodType {
  switch (t.kind) {
    case 'array':
      return z.array(zodOf(t.of));
    case 'ref':
      return z.unknown();
    case 'primitive':
      return primitive(t.name);
    default:
      throw new Error('Unhandled case: ' + String(t satisfies never));
  }
}

function primitive(name: 'string' | 'number' | 'boolean' | 'Date'): ZodType {
  switch (name) {
    case 'string':
      return z.string();
    case 'number':
      return z.number();
    case 'boolean':
      return z.boolean();
    case 'Date':
      return z.iso.datetime();
    default:
      throw new Error('Unhandled case: ' + String(name satisfies never));
  }
}

// The Delta was validated, so every type parses.
function fieldsSchema(
  fields: readonly Field[],
  io: 'input' | 'output',
): JsonSchema {
  const shape: Record<string, ZodType> = {};
  for (const f of fields) {
    const { id, optional } = splitOptional(f.name);
    const type = zodOf(parseType(f.type)!);
    shape[id] = optional ? type.optional() : type;
  }
  const json: JsonSchema = {
    ...(z.toJSONSchema(z.object(shape), { io }) as JsonSchema),
  };
  delete json.$schema;
  return json;
}

function invariant(
  entity: string,
  rule: Rule,
  on: string | null,
  source: string,
): IRInvariant {
  return { id: `invariant:${entity}/${rule.id}`, text: rule.text, on, source };
}

function methodOf(entity: string, m: Method, source: string): IRMethod {
  return {
    id: `method:${entity}.${m.name}`,
    name: m.name,
    static: m.static ?? false,
    description: m.description,
    transition: m.transition
      ? { from: [...m.transition.from], to: m.transition.to }
      : null,
    emits: (m.emits ?? []).map((e) => `event:${e}`).sort(),
    source,
  };
}

type At = (path: string) => string;
type Extras = NonNullable<LangIRInput['extras']>;

function relationIds(
  names: readonly string[] | undefined,
  entityNames: ReadonlySet<string>,
): string[] {
  return (names ?? [])
    .map((n) => `${entityNames.has(n) ? 'entity' : 'valueobject'}:${n}`)
    .sort();
}

function invariantsOf(e: Entity, path: string, at: At): IRInvariant[] {
  const own = e.invariants.map((r, j) =>
    invariant(e.name, r, null, at(`${path}.invariants[${j}]`)),
  );
  const ofMethods = e.methods.flatMap((m, k) =>
    (m.invariants ?? []).map((r, j) =>
      invariant(
        e.name,
        r,
        `method:${e.name}.${m.name}`,
        at(`${path}.methods[${k}].invariants[${j}]`),
      ),
    ),
  );
  return [...own, ...ofMethods].sort(byId);
}

function entityOf(
  e: Entity,
  i: number,
  module: string,
  at: At,
  relations: Extras['relations'][number] | undefined,
  entityNames: ReadonlySet<string>,
): IREntity {
  const contains = relationIds(relations?.contains, entityNames);
  const references = relationIds(relations?.references, entityNames);
  const path = `entities[${i}]`;
  return {
    id: `entity:${e.name}`,
    name: e.name,
    module,
    description: e.description,
    states: [...(e.states ?? [])],
    invariants: invariantsOf(e, path, at),
    methods: e.methods
      .map((m, k) => methodOf(e.name, m, at(`${path}.methods[${k}]`)))
      .sort(byId),
    source: at(path),
    ...(contains.length > 0 && { contains }),
    ...(references.length > 0 && { references }),
  };
}

function valueObjectOf(
  v: Delta['valueObjects'][number],
  i: number,
  module: string,
  at: At,
): IRValueObject {
  return {
    id: `valueobject:${v.name}`,
    name: v.name,
    module,
    description: v.description,
    invariants: [],
    source: at(`valueObjects[${i}]`),
  };
}

function eventOf(
  e: Delta['events'][number],
  i: number,
  module: string,
  at: At,
): IREvent {
  return {
    id: `event:${e.name}`,
    name: e.name,
    module,
    description: e.description,
    payloadSchema: fieldsSchema(e.payload, 'output'),
    source: at(`events[${i}]`),
  };
}

function portOf(
  p: Delta['ports'][number],
  i: number,
  module: string,
  at: At,
): IRPort {
  return {
    id: `port:${p.name}`,
    name: p.name,
    module,
    description: p.description,
    root: `entity:${p.root}`,
    methods: p.methods
      .map((m) => ({ name: m.name, description: m.description }))
      .sort((a, b) => compareStrings(a.name, b.name)),
    source: at(`ports[${i}]`),
  };
}

function useCaseOf(
  u: Delta['useCases'][number],
  i: number,
  module: string,
  at: At,
): IRUseCase {
  return {
    id: `usecase:${u.name}`,
    name: u.name,
    module,
    description: u.description,
    whenToUse: u.whenToUse,
    whenNotToUse: u.whenNotToUse ?? null,
    inputSchema: fieldsSchema(u.input, 'input'),
    outputSchema: fieldsSchema(u.output, 'output'),
    uses: [...u.uses].sort(),
    emits: u.emits.map((e) => `event:${e}`).sort(),
    ...(u.ports?.length && {
      ports: u.ports.map((p) => `port:${p}`).sort(),
    }),
    source: at(`useCases[${i}]`),
  };
}

function operatorOf(
  o: NonNullable<Extras['operators']>[number],
  j: number,
  module: string,
  at: At,
): IROperator {
  return {
    id: `operator:${o.name}`,
    name: o.name,
    module,
    description: o.description,
    instructions: o.instructions,
    useCases: o.useCases.map((u) => `usecase:${u}`).sort(),
    requiresApproval: o.requiresApproval.map((u) => `usecase:${u}`).sort(),
    limits: { ...DEFAULT_LIMITS },
    model: 'default',
    source: at(`operators[${j}]`),
  };
}

export function langIR({ delta, extras, positions, file }: LangIRInput): IR {
  const at: At = (path) => `${file}:${positionOf(positions, path).line}`;
  const module = delta.module;
  const entityNames = new Set(delta.entities.map((e) => e.name));

  const valueObjects = delta.valueObjects
    .map((v, i) => valueObjectOf(v, i, module, at))
    .sort(byId);
  const ports = delta.ports.map((p, i) => portOf(p, i, module, at)).sort(byId);

  return {
    irVersion: 1,
    modules: [{ name: module, path: posix.dirname(file) }],
    entities: delta.entities
      .map((e, i) =>
        entityOf(e, i, module, at, extras?.relations[i], entityNames),
      )
      .sort(byId),
    ...(valueObjects.length > 0 && { valueObjects }),
    ...(ports.length > 0 && { ports }),
    events: delta.events.map((e, i) => eventOf(e, i, module, at)).sort(byId),
    useCases: delta.useCases
      .map((u, i) => useCaseOf(u, i, module, at))
      .sort(byId),
    operators: (extras?.operators ?? [])
      .map((o, j) => operatorOf(o, j, module, at))
      .sort(byId),
  };
}
