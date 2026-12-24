import { sha256, stableStringify, byId } from './canonical';
import type { AcceptanceCriterion, Proposal } from './changes/proposal';
import { contractsOf, itemOfMethod, type WorkItem } from './graph';
import type { IR, IREntity, IRMethod, IRUseCase } from './ir';
import type { DomainLock } from './lock';

export interface ItemCriterion extends AcceptanceCriterion {
  readonly change: string;
  readonly obligation: string;
}
export interface ItemSpecification {
  readonly id: string;
  readonly layer: string;
  readonly module: string;
  readonly dependsOn: string[];
  readonly declaration: unknown;
  readonly contracts: unknown[];
  readonly obligations: string[];
  readonly criteria: ItemCriterion[];
}

/** Strip IR locations; schema fields named source are domain data. */
function withoutSource(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withoutSource);
  if (value !== null && typeof value === 'object')
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => key !== 'source')
        .map(([key, v]) => [
          key,
          ['inputSchema', 'outputSchema', 'payloadSchema'].includes(key)
            ? v
            : withoutSource(v),
        ]),
    );
  return value;
}

export function applicableCriteria(
  item: WorkItem,
  proposals: readonly Proposal[],
): ItemCriterion[] {
  return proposals
    .filter((p) => !p.archived)
    .flatMap((p) =>
      p.acceptance
        .filter(
          (c) =>
            !c.manual && c.covers.some((id) => item.obligations.includes(id)),
        )
        .map((c) => ({
          ...c,
          change: p.id,
          obligation: `criterion:${p.id}/${c.id}`,
        })),
    )
    .sort((a, b) => a.obligation.localeCompare(b.obligation));
}

// An obligation id goes into the title of a test: no blank, comma or bracket in the name of a state.
const stateId = (state: string): string =>
  state.replace(/[\s,\]%]/g, (c) => encodeURIComponent(c));

/** What a use-case or a method calls, emits and, for a method, the states it goes through; `undefined` for any other id. */
function refsOf(ir: IR | null | undefined, id: string): string[] | undefined {
  const useCase = ir?.useCases.find((u) => u.id === id);
  if (useCase) return [...useCase.uses, ...useCase.emits];
  const method = ir?.entities
    .flatMap((e) => e.methods)
    .find((m) => m.id === id);
  if (!method) return undefined;
  const { uses = [], emits, transition } = method;
  return [
    ...uses,
    ...emits,
    ...(transition?.from ?? []).map(
      (from) => `transition:${stateId(from)}->${stateId(transition!.to)}`,
    ),
  ];
}

/** The refs each use-case or method of `ids` has in `ir` and did not have in `baseIr`; the ones with none are left out. */
export function addedRefs(
  baseIr: IR | null | undefined,
  ir: IR,
  ids: readonly string[],
): Record<string, string[]> {
  const result: Record<string, string[]> = {};
  for (const id of ids) {
    const old = new Set(refsOf(baseIr, id));
    const added = (refsOf(ir, id) ?? []).filter((x) => !old.has(x));
    if (added.length) result[id] = added;
  }
  return result;
}

/** `{ additions }` for a lock entry, or `{}` when the change added nothing. */
export function additionsField(
  lock: DomainLock | null | undefined,
  ir: IR,
  ids: readonly string[],
): { additions?: Record<string, string[]> } {
  const additions = addedRefs(lock?.ir, ir, ids);
  return Object.keys(additions).length ? { additions } : {};
}

/** O lock guarda o que a mudança acrescentou, mas uma mudança posterior pode ter tirado o ref: só vale o que o IR atual ainda tem. */
function stillInIr(
  ir: IR,
  additions: Record<string, string[]>,
): Record<string, string[]> {
  return Object.fromEntries(
    Object.entries(additions).map(([id, refs]) => {
      const now = new Set(refsOf(ir, id));
      return [id, refs.filter((r) => now.has(r))];
    }),
  );
}

/**
 * `addition:<change>/<use-case or method>/<ref>` obligations (#179, #416), by the item that owes them: what an open proposal added since the lock,
 * plus what each applied change recorded in the lock. The only producer of these ids.
 */
export function additionObligations(
  ir: IR,
  lock: DomainLock | null | undefined,
  proposals: readonly Proposal[],
): Map<string, string[]> {
  const result = new Map<string, string[]>();
  const add = (change: string, additions: Record<string, string[]>) => {
    for (const [id, refs] of Object.entries(additions)) {
      const item = itemOfMethod(ir, id);
      result.set(item, [
        ...(result.get(item) ?? []),
        ...refs.map((r) => `addition:${change}/${id}/${r}`),
      ]);
    }
  };
  for (const c of lock?.changes ?? [])
    add(c.id, stillInIr(ir, c.additions ?? {}));
  for (const p of proposals.filter((p) => !p.archived))
    add(p.id, addedRefs(lock?.ir, ir, p.delta.modified));
  return result;
}

const additionsOf = (m: ReadonlyMap<string, string[]>, id: string) =>
  m.get(id) ?? [];

export function itemSpecification(
  ir: IR,
  item: WorkItem,
  proposals: readonly Proposal[],
  /** `additionObligations` of the whole project, computed once by the caller. */
  additions: ReadonlyMap<string, string[]> = new Map(),
): ItemSpecification {
  const construction = (e: IREntity) => ({
    ...e,
    methods: e.methods.filter((m) => m.static),
    invariants: e.invariants.filter(
      (i) => i.on === null || e.methods.some((m) => m.static && m.id === i.on),
    ),
  });
  // Contidos e referenciados entram com a forma que o item usa: entidade em construção, VO inteiro.
  const declarationOf = (id: string): unknown => {
    const entity = ir.entities.find((e) => e.id === id);
    return entity
      ? construction(entity)
      : ir.valueObjects?.find((v) => v.id === id);
  };
  const relations = (owner: IREntity): unknown[] =>
    [...(owner.contains ?? []), ...(owner.references ?? [])].map(declarationOf);
  const method = (id: string) => {
    const entity = ir.entities.find((e) => e.methods.some((m) => m.id === id))!;
    const m = entity.methods.find((m) => m.id === id)!;
    return {
      ...m,
      entity: construction(entity),
      invariants: entity.invariants.filter((i) => i.on === id),
    };
  };
  const eventIds = new Set<string>();
  const addEvents = (decl: { emits: string[] }) =>
    decl.emits.forEach((id) => eventIds.add(id));
  let declaration: unknown;
  const contracts: unknown[] = [];
  const entity = ir.entities.find((e) => e.id === item.id);
  const useCase = ir.useCases.find((u) => u.id === item.id);
  const operator = ir.operators.find((o) => o.id === item.id);
  const adapter = ir.adapters?.find((a) => a.id === item.id);
  const valueObject = ir.valueObjects?.find((v) => v.id === item.id);
  const addMethod = (id: string) => {
    const m = method(id);
    addEvents(m);
    m.entity.methods.forEach(addEvents);
    contracts.push(m, ...relations(m.entity));
  };
  const addUseCase = (u: IRUseCase) => {
    addEvents(u);
    u.uses.forEach(addMethod);
    contracts.push(
      ...(u.ports ?? []).flatMap(
        (id) => ir.ports?.find((p) => p.id === id) ?? [],
      ),
    );
  };
  if (entity) {
    declaration = construction(entity);
    contracts.push(...relations(entity));
    entity.methods.filter((m) => m.static).forEach(addEvents);
    contractsOf(ir, entity.id).forEach(addMethod);
  } else if (valueObject) {
    declaration = valueObject;
  } else if (adapter) {
    declaration = adapter;
    const port = ir.ports?.find((p) => p.id === adapter.implements);
    const root = ir.entities.find((e) => e.id === port?.root);
    if (port) contracts.push(port);
    if (root) contracts.push(construction(root));
  } else if (useCase) {
    declaration = useCase;
    addUseCase(useCase);
  } else if (operator) {
    declaration = operator;
    for (const id of operator.useCases) {
      const u = ir.useCases.find((u) => u.id === id)!;
      contracts.push(u);
      addUseCase(u);
    }
  } else {
    const m = method(item.id);
    declaration = m;
    addEvents(m);
    m.entity.methods.forEach(addEvents);
    contracts.push(...relations(m.entity));
    contractsOf(ir, m.id).forEach(addMethod);
  }
  contracts.push(...ir.events.filter((e) => eventIds.has(e.id)));
  const criteria = applicableCriteria(item, proposals);
  const unique = [
    ...new Map(contracts.map((c) => [(c as IRMethod).id, c])).values(),
  ];
  return withoutSource({
    id: item.id,
    layer: item.layer,
    module: item.module,
    dependsOn: item.dependsOn,
    declaration,
    contracts: unique.sort(byId as (a: unknown, b: unknown) => number),
    obligations: [
      ...new Set([
        ...item.obligations,
        ...criteria.map((c) => c.obligation),
        ...additionsOf(additions, item.id),
      ]),
    ].sort(),
    criteria,
  }) as ItemSpecification;
}

export function specHash(specification: ItemSpecification): string {
  return sha256(stableStringify(specification));
}
