import { afterEach, expect, test as bunTest } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { prepareBundleBaseline } from '../scripts/evals/bundle-baseline';
import {
  manifestSchema,
  type PreparedSource,
  type RunManifest,
} from '../scripts/evals/contracts';
import { B0_ITEMS, TASK_ITEMS, planItems } from '../scripts/evals/tutorials';
import { evalManifest, frozenSource } from './helpers/evals';

const OVERLAYS = [
  'base/.gitignore',
  'base/agentic.config.ts',
  'base/app/tasks.agentic',
  'base/package.json',
  'base/tsconfig.json',
  'change.agentic',
  'proposal.md',
  'oracle/in-memory-task.repository.ts.txt',
].map((f) => `evals/campaigns/cycle-23-bundle/bundle/${f}`);

const test = (name: string, body: () => Promise<void>) =>
  bunTest.skipIf(process.env.AGENTIC_DDD_VERIFY === '1')(name, body, 180000);

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  await Promise.all(cleanups.splice(0).map((c) => c()));
});

async function prepared() {
  const fx = await frozenSource(OVERLAYS);
  cleanups.push(() => fx.cleanup());
  const out = await mkdtemp(join(tmpdir(), 'bundle-baseline-out-'));
  cleanups.push(() => rm(out, { recursive: true, force: true }));
  const result = await prepareBundleBaseline(fx.source, {
    outDir: out,
    real: false,
    signal: new AbortController().signal,
  });
  return { source: fx.source, ...result };
}

function agentic(source: PreparedSource, root: string, ...args: string[]) {
  const run = Bun.spawnSync(
    [
      process.execPath,
      join(source.frameworkRoot, 'src/cli/main.ts'),
      ...args,
      '--config',
      join(root, 'agentic.config.ts'),
    ],
    { cwd: root, stdout: 'pipe', stderr: 'pipe' },
  );
  return { code: run.exitCode, out: run.stdout.toString() };
}

test('the bundle hash is the same in two different temp roots', async () => {
  const a = await prepared();
  const b = await prepared();
  expect(a.root).not.toBe(b.root);
  expect(a.bundleHash).toMatch(/^[0-9a-f]{64}$/);
  expect(a.bundleHash).toBe(b.bundleHash);
});

test('the applied project lists the 4 B0 items as declared, each failing verify --item', async () => {
  const { source, root, bundleDir } = await prepared();
  expect(await Bun.file(join(bundleDir, 'BUNDLE.md')).exists()).toBe(true);
  const status = agentic(source, root, 'status', '--json');
  const items = (
    JSON.parse(status.out) as {
      items: { id: string; baseState: string; specHash: string }[];
    }
  ).items;
  expect(items.map((i) => i.id).sort()).toEqual(
    B0_ITEMS.map((i) => i.id).sort(),
  );
  expect(new Set(items.map((i) => i.baseState))).toEqual(new Set(['declared']));
  for (const { id, specHash } of items)
    expect(
      agentic(source, root, 'verify', '--item', id, '--spec-hash', specHash)
        .code,
    ).not.toBe(0);
});

const manifest = (over: Partial<RunManifest['configurations'][number]>) => ({
  ...evalManifest,
  skillDatasets: [],
  configurations: [{ ...evalManifest.configurations[0]!, ...over }],
});

bunTest('planItems: 4 ids for bundle and neutral-python, 5 for brief', () => {
  const ids = (mode: 'bundle' | 'neutral-python' | 'brief') =>
    planItems(manifestSchema.parse(manifest({ promptMode: mode }))).map(
      (i) => i.id,
    );
  expect(ids('bundle')).toEqual(B0_ITEMS.map((i) => i.id));
  expect(ids('neutral-python')).toEqual(B0_ITEMS.map((i) => i.id));
  expect(ids('brief')).toEqual(TASK_ITEMS.map((i) => i.id));
  expect(B0_ITEMS.map((i) => i.id)).not.toContain('operator:task-operator');
});

bunTest(
  'the manifest refuses bundle with matriculas or two configurations',
  () => {
    expect(
      manifestSchema.safeParse({
        ...manifest({ promptMode: 'bundle' }),
        benchmark: 'matriculas',
      }).success,
    ).toBe(false);
    const one = manifest({ promptMode: 'neutral-python' });
    expect(
      manifestSchema.safeParse({
        ...one,
        configurations: [
          ...one.configurations,
          { ...one.configurations[0]!, id: 'other' },
        ],
      }).success,
    ).toBe(false);
    expect(
      manifestSchema.safeParse(manifest({ promptMode: 'bundle' })).success,
    ).toBe(true);
  },
);
