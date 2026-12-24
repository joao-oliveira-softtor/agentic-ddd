import { byId } from './canonical';
import type { IR } from './ir';

export type Layer = 'domain' | 'application' | 'operators' | 'infrastructure';

export interface WorkItem {
  readonly id: string;
  readonly layer: Layer;
  readonly module: string;
  readonly source: string;
  readonly dependsOn: string[];
  readonly obligations: string[];
}

export const isClassScopeItem = (id: string): boolean =>
  /^(valueobject|adapter):/.test(id);

export function itemOfMethod(ir: IR, methodId: string): string {
  for (const entity of ir.entities) {
    const method = entity.methods.find((m) => m.id === methodId);
    if (method) return method.static ? entity.id : method.id;
  }
  return methodId;
}

// Raiz de agregado: entidade que nenhum `contains` cita.
export function aggregateRoots(ir: IR): Set<string> {
  const contained = new Set(ir.entities.flatMap((e) => e.contains ?? []));
  return new Set(
    ir.entities.map((e) => e.id).filter((id) => !contained.has(id)),
  );
}

/** `ids` and everything `next` leads to from them, each once. */
export function closureOf(
  ids: Iterable<string>,
  next: (id: string) => readonly string[],
): Set<string> {
  const seen = new Set(ids);
  // A Set visits what is added during the loop.
  for (const id of seen) for (const n of next(id)) seen.add(n);
  return seen;
}

/** A path that ends where it starts, or `undefined` when the edges have no cycle. Not recursive: a chain can have thousands of methods. */
export function cycleOf(
  edges: ReadonlyMap<string, readonly string[]>,
): string[] | undefined {
  const done = new Set<string>();
  for (const start of edges.keys()) {
    const path = [start];
    while (path.length > 0) {
      const next = edges.get(path.at(-1)!)?.find((id) => !done.has(id));
      if (next === undefined) done.add(path.pop()!);
      else if (path.includes(next))
        return [...path.slice(path.indexOf(next)), next];
      else path.push(next);
    }
  }
  return undefined;
}

/** The methods the item itself declares that it calls: an entity item carries its static methods. */
const methodUses = (ir: IR, id: string): string[] =>
  ir.entities.flatMap((e) =>
    e.methods
      .filter((m) => (m.static ? e.id : m.id) === id)
      .flatMap((m) => m.uses ?? []),
  );

/** The methods and ports whose contract the item works with, without the static methods it carries itself. */
export function contractsOf(ir: IR, id: string): string[] {
  const useCase = ir.useCases.find((u) => u.id === id);
  if (useCase) return [...useCase.uses, ...(useCase.ports ?? [])];
  return [...new Set(methodUses(ir, id))].filter(
    (m) => itemOfMethod(ir, m) !== id,
  );
}

export type Unholdable = 'foreign-root' | 'foreign-child' | 'vo-outside-contains';

const nameOf = (id: string): string => id.slice(id.indexOf(':') + 1);

/** An entity and everything its `contains` brings, by name. */
const reach = (
  containsOf: ReadonlyMap<string, readonly string[]>,
  from: string,
): Set<string> => closureOf([from], (name) => containsOf.get(name) ?? []);

/** Why an entity cannot hold a value of a type of the domain (gate T), by the name of the type; null when it can. */
export function holding(
  ir: IR,
  entity: string,
): (type: string) => Unholdable | null {
  const containsOf = new Map(
    ir.entities.map((e) => [e.name, (e.contains ?? []).map(nameOf)]),
  );
  const roots = [...aggregateRoots(ir)].map(nameOf);
  const ownRoots = roots.filter((r) => reach(containsOf, r).has(entity));
  // The entity itself, also when a cycle of `contains` leaves no root.
  const own = new Set([
    entity,
    ...ownRoots.flatMap((r) => [...reach(containsOf, r)]),
  ]);
  const values = new Set((ir.valueObjects ?? []).map((v) => v.name));
  return (type) => {
    if (containsOf.has(type)) {
      if (own.has(type)) return null;
      return roots.includes(type) ? 'foreign-root' : 'foreign-child';
    }
    return values.has(type) && !containsOf.get(entity)?.includes(type)
      ? 'vo-outside-contains'
      : null;
  };
}

export function workItems(ir: IR): WorkItem[] {
  const items: WorkItem[] = [];
  const dependencies = (id: string, own: readonly string[] = []): string[] =>
    [
      ...new Set([
        ...own,
        ...contractsOf(ir, id).map((m) => itemOfMethod(ir, m)),
      ]),
    ].sort();
  for (const entity of ir.entities) {
    const statics = new Set(
      entity.methods.filter((m) => m.static).map((m) => m.id),
    );
    const ownedByEntity = entity.invariants
      .filter((i) => i.on === null || statics.has(i.on))
      .map((i) => i.id);
    items.push({
      id: entity.id,
      layer: 'domain',
      module: entity.module,
      source: entity.source,
      dependsOn: dependencies(entity.id, entity.contains),
      obligations: [...ownedByEntity, ...statics].sort(),
    });
    for (const method of entity.methods.filter((m) => !m.static)) {
      items.push({
        id: method.id,
        layer: 'domain',
        module: entity.module,
        source: method.source,
        dependsOn: dependencies(method.id, [entity.id]),
        obligations: [
          method.id,
          ...entity.invariants
            .filter((i) => i.on === method.id)
            .map((i) => i.id),
        ].sort(),
      });
    }
  }
  for (const vo of ir.valueObjects ?? [])
    items.push({
      id: vo.id,
      layer: 'domain',
      module: vo.module,
      source: vo.source,
      dependsOn: [],
      obligations: [vo.id, ...vo.invariants.map((i) => i.id)].sort(),
    });
  for (const adapter of ir.adapters ?? []) {
    const port = ir.ports?.find((p) => p.id === adapter.implements);
    if (port)
      items.push({
        id: adapter.id,
        layer: 'infrastructure',
        module: adapter.module,
        source: adapter.source,
        dependsOn: [port.root],
        obligations: port.methods.map((m) => `${port.id}.${m.name}`).sort(),
      });
  }
  for (const useCase of ir.useCases) {
    items.push({
      id: useCase.id,
      layer: 'application',
      module: useCase.module,
      source: useCase.source,
      dependsOn: [
        ...new Set(useCase.uses.map((m) => itemOfMethod(ir, m))),
      ].sort(),
      obligations: [
        useCase.id,
        ...(useCase.invariants ?? []).map((i) => i.id),
      ].sort(),
    });
  }
  for (const operator of ir.operators) {
    items.push({
      id: operator.id,
      layer: 'operators',
      module: operator.module,
      source: operator.source,
      dependsOn: [...operator.useCases],
      obligations: [operator.id],
    });
  }
  return items.sort(byId);
}
