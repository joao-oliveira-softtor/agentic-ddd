import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'bun:test';
import { analyzeProject } from '../src/compiler/compile';
import type { Delta } from '../src/compiler/delta/schema';
import { checkLang } from '../src/compiler/lang';
import type { IR } from '../src/contracts/ir';

const ROOT = join(import.meta.dir, '..');
const byKey =
  <T>(key: (item: T) => string) =>
  (a: T, b: T): number =>
    key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0;
const sorted = (items: readonly string[]): string[] => [...items].sort();

interface Common {
  description: string;
  states: readonly string[];
  rules: { id: string; text: string; method: string | null }[];
  methods: {
    name: string;
    static: boolean;
    description: string;
    transition: { from: readonly string[]; to: string } | null;
    emits: string[];
  }[];
  events: {
    name: string;
    description: string;
    payload: { name: string; type: string }[];
  }[];
}

function fromIR(ir: IR): Common {
  const entity = ir.entities.find((e) => e.id === 'entity:Order')!;
  return {
    description: entity.description,
    states: entity.states,
    rules: entity.invariants
      .map((i) => ({
        id: i.id.replace('invariant:Order/', ''),
        text: i.text,
        method: i.on === null ? null : i.on.replace('method:Order.', ''),
      }))
      .sort(byKey((r) => r.id)),
    methods: entity.methods
      .map((m) => ({
        name: m.name,
        static: m.static,
        description: m.description,
        transition: m.transition
          ? { from: m.transition.from, to: m.transition.to }
          : null,
        emits: sorted(m.emits.map((e) => e.replace('event:', ''))),
      }))
      .sort(byKey((m) => m.name)),
    events: ir.events
      .map((e) => ({
        name: e.name,
        description: e.description,
        payload: Object.entries(
          e.payloadSchema.properties as Record<string, { type: string }>,
        )
          .map(([name, { type }]) => ({ name, type }))
          .sort(byKey((p) => p.name)),
      }))
      .sort(byKey((e) => e.name)),
  };
}

function fromDelta(delta: Delta): Common {
  const entity = delta.entities[0]!;
  const rule =
    (method: string | null) => (i: { id: string; text: string }) => ({
      id: i.id,
      text: i.text,
      method,
    });
  return {
    description: entity.description,
    states: entity.states ?? [],
    rules: [
      ...entity.invariants.map(rule(null)),
      ...entity.methods.flatMap((m) => (m.invariants ?? []).map(rule(m.name))),
    ].sort(byKey((r) => r.id)),
    methods: entity.methods
      .map((m) => ({
        name: m.name,
        static: m.static ?? false,
        description: m.description,
        transition: m.transition ?? null,
        emits: sorted(m.emits ?? []),
      }))
      .sort(byKey((m) => m.name)),
    events: delta.events
      .map((e) => ({
        name: e.name,
        description: e.description,
        payload: e.payload
          .map(({ name, type }) => ({ name, type }))
          .sort(byKey((p) => p.name)),
      }))
      .sort(byKey((e) => e.name)),
  };
}

describe('orders.agentic', () => {
  test('says the same as the orders decorators, as far as the IR keeps', async () => {
    const result = checkLang(
      readFileSync(join(ROOT, 'examples/orders/orders.agentic'), 'utf8'),
    );
    if (!result.ok) throw new Error(JSON.stringify(result.errors));
    const { ir, errors } = await analyzeProject({
      configPath: join(ROOT, 'agentic.config.ts'),
    });
    expect(errors).toEqual([]);
    expect(fromDelta(result.delta)).toEqual(fromIR(ir));
  });
});
