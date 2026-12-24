import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'bun:test';
import { analyzeProject } from '../src/compiler/compile';
import { checkLang } from '../src/compiler/lang/index';
import { workItems } from '../src/compiler/graph';
import { textPacket, textWaves } from '../src/compiler/lang/index';
import { packet } from '../src/compiler/packet';
import { evaluateStatus, waves } from '../src/compiler/state';
import type { IR } from '../src/contracts/ir';

const ROOT = join(import.meta.dir, '..');
const SCHEMAS = new Set(['payloadSchema', 'inputSchema', 'outputSchema']);

type Schema = {
  type?: string;
  properties?: Record<string, Schema>;
  items?: Schema;
  required?: string[];
};

const propShape = (name: string, prop: Schema) => {
  const type = prop.type === 'integer' ? 'number' : (prop.type ?? 'any');
  if (type === 'array' && prop.items?.properties)
    return [name, type, schemaShape(prop.items)];
  if (type === 'object' && prop.properties)
    return [name, type, schemaShape(prop)];
  return [name, type];
};

const schemaShape = (schema: Schema): unknown => ({
  properties: Object.entries(schema.properties ?? {})
    .map(([name, prop]) => propShape(name, prop))
    .sort(([a], [b]) => (a! < b! ? -1 : 1)),
  required: [...(schema.required ?? [])].sort(),
});

// Drops what the proof does not cover (source, valueObjects) and reduces schemas to name and type.
function strip(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(strip);
  if (typeof value !== 'object' || value === null) return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => key !== 'source' && key !== 'valueObjects')
      .map(([key, v]) => [
        key,
        SCHEMAS.has(key) ? schemaShape(v as Schema) : strip(v),
      ]),
  );
}

const hashOf = (text: string) => /--spec-hash ([a-f0-9]{64})/.exec(text)![1];
type WorkItem = ReturnType<typeof workItems>[number];
const withoutSource = (items: WorkItem[]) =>
  items.map(({ source: _source, ...rest }) => rest);
const emptyWaves = (ir: IR) =>
  waves(
    evaluateStatus({
      ir,
      implemented: new Map(),
      proposals: [],
      lock: null,
      evidence: { cases: [], exitCode: 0 },
      mode: 'static',
    }),
  ).waves;

const normalize = (ir: IR) => strip(ir);

describe('orders.agentic', () => {
  test('builds the same IR as the orders decorators, as far as the IR keeps', async () => {
    const result = checkLang(
      readFileSync(join(ROOT, 'examples/orders/orders.agentic'), 'utf8'),
      { file: 'examples/orders/orders.agentic' },
    );
    if (!result.ok) throw new Error(JSON.stringify(result.errors));
    const { ir, errors } = await analyzeProject({
      configPath: join(ROOT, 'agentic.config.ts'),
    });
    expect(errors).toEqual([]);
    // Guards against a vacuous pass: both sides must carry the compared content.
    expect(result.ir.entities).not.toEqual([]);
    expect(result.ir.events).not.toEqual([]);
    expect(result.ir.useCases).not.toEqual([]);
    expect(result.ir.operators).not.toEqual([]);
    expect(normalize(result.ir)).toEqual(normalize(ir));
    // The line above only holds the items shape if both sides write it in full.
    const createOrder = (normalize(result.ir) as IR).useCases.find(
      (u) => u.id === 'usecase:create_order',
    );
    expect(
      (createOrder!.inputSchema as unknown as { properties: unknown[] })
        .properties,
    ).toContainEqual([
      'items',
      'array',
      {
        properties: [
          ['quantity', 'number'],
          ['sku', 'string'],
          ['unit_price', 'number'],
        ],
        required: ['quantity', 'sku', 'unit_price'],
      },
    ]);
  });

  test('gives the same work items and waves as the decorators', async () => {
    const result = checkLang(
      readFileSync(join(ROOT, 'examples/orders/orders.agentic'), 'utf8'),
      { file: 'examples/orders/orders.agentic' },
    );
    if (!result.ok) throw new Error(JSON.stringify(result.errors));
    const { ir } = await analyzeProject({
      configPath: join(ROOT, 'agentic.config.ts'),
    });
    expect(withoutSource(workItems(result.ir))).toEqual(
      withoutSource(workItems(ir)),
    );
    expect(textWaves(result.ir)).toEqual(emptyWaves(ir));
  });

  test(
    'gives the same packet hash as the decorators for every item',
    async () => {
      const result = checkLang(
        readFileSync(join(ROOT, 'examples/orders/orders.agentic'), 'utf8'),
        { file: 'examples/orders/orders.agentic' },
      );
      if (!result.ok) throw new Error(JSON.stringify(result.errors));
      const configPath = join(ROOT, 'agentic.config.ts');
      const ids = workItems(result.ir).map((i) => i.id);
      // Guard against a vacuous pass: the entity, a method and every kind are in the loop.
      expect(ids).toContain('entity:Order');
      expect(ids).toContain('method:Order.cancel');
      expect(ids).toContain('operator:order-operator');
      for (const id of ids) {
        expect(hashOf(textPacket(result.ir, id, result.written)), id).toBe(
          hashOf(await packet({ configPath, item: id })),
        );
      }
    },
    { timeout: 60_000 },
  );
});
