import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'bun:test';
import { analyzeProject } from '../src/compiler/compile';
import { checkLang } from '../src/compiler/lang/index';
import { workItems } from '../src/compiler/graph';
import { textWaves } from '../src/compiler/lang/index';
import { evaluateStatus, waves } from '../src/compiler/state';
import type { IR } from '../src/contracts/ir';

const ROOT = join(import.meta.dir, '..');
const SCHEMAS = new Set(['payloadSchema', 'inputSchema', 'outputSchema']);

type Schema = {
  properties?: Record<string, { type?: string }>;
  required?: string[];
};

const schemaShape = (schema: Schema) => ({
  properties: Object.entries(schema.properties ?? {})
    .map(([name, { type }]) => [
      name,
      type === 'integer' ? 'number' : (type ?? 'any'),
    ])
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

const VO = /^valueobject:/;
type WorkItem = ReturnType<typeof workItems>[number];
const withoutSource = (items: WorkItem[]) =>
  items.map(({ source: _source, ...rest }) => rest);
const textOnly = (ws: string[][]) =>
  ws.map((w) => w.filter((id) => !VO.test(id))).filter((w) => w.length > 0);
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
  });

  test('gives the same work items and waves as the decorators, value objects aside', async () => {
    const result = checkLang(
      readFileSync(join(ROOT, 'examples/orders/orders.agentic'), 'utf8'),
      { file: 'examples/orders/orders.agentic' },
    );
    if (!result.ok) throw new Error(JSON.stringify(result.errors));
    const { ir } = await analyzeProject({
      configPath: join(ROOT, 'agentic.config.ts'),
    });
    expect(
      withoutSource(workItems(result.ir).filter((i) => !VO.test(i.id))),
    ).toEqual(withoutSource(workItems(ir)));
    expect(textOnly(textWaves(result.ir))).toEqual(emptyWaves(ir));
  });
});
