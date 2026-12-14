import { afterAll, beforeAll, expect, test as bunTest } from 'bun:test';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { accepted, campaignSchema } from '../scripts/evals/aggregate';
import {
  createScriptedAdapter,
  type ScriptedAction,
} from '../scripts/evals/adapters/scripted';
import {
  available,
  emptyUsage,
  manifestSchema,
  type EvalAdapter,
  type EvalReport,
  type RunManifest,
  type Usage,
} from '../scripts/evals/contracts';
import { BUNDLE_HIDDEN } from '../scripts/evals/implementation';
import { runEvaluation } from '../scripts/evals/run';
import { solutionProgram } from '../scripts/evals/solutions/tasks-bundle';
import { B0_ITEMS } from '../scripts/evals/tutorials';
import { frozenSource } from './helpers/evals';

/**
 * The B0 campaign files of cycle 23: the real manifests and index, their text in the pre-registration,
 * and an offline rehearsal that runs the real manifest (adapter `scripted`, no authentication, `sourceRef`
 * HEAD, nothing else changed) through `runEvaluation`. No inference.
 */
const insideVerify = process.env.AGENTIC_DDD_VERIFY === '1';
const test = (name: string, body: () => Promise<void>, timeoutMs = 900000) =>
  bunTest.skipIf(insideVerify)(name, body, timeoutMs);

const DIR = join(import.meta.dir, '../evals/campaigns/cycle-23-bundle');
const IDS = ['b0-r1', 'b0-r2'] as const;
const textOf = (path: string) => readFile(join(DIR, path), 'utf8');
const manifestOf = async (id: string) =>
  manifestSchema.parse(JSON.parse(await textOf(`manifests/${id}.json`)));
const sha = (text: string) => createHash('sha256').update(text).digest('hex');

test('the manifests and the index are valid and the index hashes are the files', async () => {
  const index = campaignSchema.parse(JSON.parse(await textOf('index.json')));
  expect(index.id).toBe('cycle-23-bundle');
  expect(index.repetitionsPerConfiguration).toBe(2);
  expect(index.runs.map((r) => r.id)).toEqual([...IDS]);
  for (const run of index.runs) {
    expect(run.plannedCases).toBe(0);
    expect(run.result).toEqual({
      status: 'not_run',
      reason: 'not_executed_yet',
    });
    expect(run.manifest.sha256).toBe(sha(await textOf(run.manifest.path)));
    const manifest = await manifestOf(run.id);
    expect(manifest.configurations).toEqual([
      {
        id: 'b0-haiku-bundle',
        adapter: 'claude-cli',
        authentication: 'oauth-token',
        promptMode: 'bundle',
        model: 'claude-haiku-5-5',
        parameters: {},
      },
    ]);
    expect(manifest).toMatchObject({
      sourceRef: 'set-at-authorization',
      skillDatasets: [],
      benchmark: 'tasks',
    });
  }
});

test('r1 and r2 are the same text', async () => {
  expect(await textOf('manifests/b0-r1.json')).toBe(
    await textOf('manifests/b0-r2.json'),
  );
});

test('the pre-registration cites the configuration, model, sourceRef, budget and the 40 invocations', async () => {
  const text = await textOf('PREREGISTRATION.md');
  const manifest = await manifestOf('b0-r1');
  const { id, model } = manifest.configurations[0]!;
  for (const cited of [
    id,
    model,
    manifest.sourceRef,
    ...Object.values(manifest.budget).map(String),
  ])
    expect(text).toContain(cited);
  expect(text).toContain('40 implementation invocations');
});

let fixture: Awaited<ReturnType<typeof frozenSource>>;
let out: string;
beforeAll(async () => {
  if (insideVerify) return;
  fixture = await frozenSource();
  out = await mkdtemp(join(tmpdir(), 'eval-bundle-campaign-'));
}, 120000);
afterAll(async () => {
  await fixture?.cleanup();
  if (out) await rm(out, { recursive: true, force: true });
}, 60000);

/** The real manifest with only the three changes of the rehearsal (decision R6). */
async function rehearsalManifest(sourceRef: string): Promise<RunManifest> {
  const real = await manifestOf('b0-r1');
  const { authentication: _authentication, ...rest } = real.configurations[0]!;
  return { ...real, sourceRef, configurations: [{ ...rest, adapter: 'scripted' }] };
}

test('the real manifest does not run with the placeholder sourceRef: no adapter call', async () => {
  let calls = 0;
  const adapter: EvalAdapter = {
    probe: () => createScriptedAdapter([]).probe(),
    run: async () => {
      calls++;
      throw Error('must not be called');
    },
  };
  const manifest = await rehearsalManifest((await manifestOf('b0-r1')).sourceRef);
  await expect(
    runEvaluation(manifest, {
      sourceRoot: fixture.source.originRoot,
      outDir: join(out, 'placeholder'),
      real: false,
      signal: new AbortController().signal,
      adapters: new Map([['b0-haiku-bundle', adapter]]),
    }),
  ).rejects.toThrow();
  expect(calls).toBe(0);
});

/** Synthetic usage: the real run measures it; here it only gives the rehearsal a cost. */
const usage = (): Usage => ({
  ...emptyUsage(),
  cacheWriteInputTokens: available(0, 'fixture'),
  byModel: {
    'claude-haiku-5-5': {
      uncachedInputTokens: 1000,
      cacheWriteInputTokens: 0,
      cacheReadInputTokens: 0,
      outputTokens: 100,
    },
  },
});

async function runRehearsal() {
  const manifest = await rehearsalManifest('HEAD');
  const tries = new Map<string, number>();
  const portHashes: string[] = [];
  const adapter: EvalAdapter = {
    probe: () => createScriptedAdapter([]).probe(),
    run(request, options) {
      const attempt = (tries.get(request.id) ?? 0) + 1;
      tries.set(request.id, attempt);
      // runEvaluation prepares its own source: the framework sits next to the attempt directory.
      const skills = join(
        dirname(dirname(request.cwd)),
        'framework/skills/agentic-ddd',
      );
      const action: ScriptedAction = {
        argv: [
          process.execPath,
          '-e',
          solutionProgram(request.id, {
            wrong: request.id === 'entity:Task' && attempt === 1,
            skills,
            hidden: BUNDLE_HIDDEN,
          }),
        ],
        usage: usage(),
        before: async (r) => {
          await mkdir(join(r.cwd, 'app/test'), { recursive: true });
          portHashes.push(
            sha(await readFile(join(r.cwd, 'app/domain/task-repository.ts'), 'utf8')),
          );
        },
      };
      return createScriptedAdapter([action]).run(request, options);
    },
  };
  const report: EvalReport = await runEvaluation(manifest, {
    sourceRoot: fixture.source.originRoot,
    outDir: join(out, 'run'),
    real: false,
    signal: new AbortController().signal,
    adapters: new Map([['b0-haiku-bundle', adapter]]),
  });
  return { report, portHashes };
}

let cached: ReturnType<typeof runRehearsal> | undefined;
const rehearse = () => (cached ??= runRehearsal());

test('rehearsal: 4 items accepted, one correction, 5 invocations, verify 0001 done, the port untouched', async () => {
  const { report, portHashes } = await rehearse();
  const benchmark = report.benchmarks[0]!;
  expect(report.status).toBe('completed');
  expect(benchmark.items.map((i) => i.item)).toEqual(
    B0_ITEMS.map((i) => i.id),
  );
  expect(benchmark.items.every((i) => i.state === 'accepted')).toBe(true);
  expect(benchmark.items.every((i) => accepted(i.attempts.at(-1)))).toBe(true);
  expect(benchmark.items.map((i) => i.attempts.length)).toEqual([2, 1, 1, 1]);
  expect(report.invocations).toBe(5);
  expect(benchmark.finalVerification?.report?.status).toBe('done');
  // The wrong first attempt of entity:Task is rejected, and the correction is not.
  const [first, second] = benchmark.items[0]!.attempts;
  expect(accepted(first)).toBe(false);
  expect(accepted(second)).toBe(true);
  // The port file is never changed: every attempt started from the same bytes.
  expect(portHashes).toHaveLength(5);
  expect(new Set(portHashes).size).toBe(1);
  for (const item of benchmark.items)
    for (const a of item.attempts)
      expect(a.execution.usage.byModel).toHaveProperty('claude-haiku-5-5');
});

test('rehearsal: from inside the sandbox the executor sees the bundle and no agent file, runtime or skill', async () => {
  const { report } = await rehearse();
  for (const item of report.benchmarks[0]!.items)
    for (const a of item.attempts) {
      const reply = JSON.parse(a.execution.finalText!) as { summary: string };
      expect(JSON.parse(reply.summary)).toEqual({
        port: expect.stringMatching(/^refused:/),
        hidden: [],
        skill: false,
        runtime: false,
        bundle: true,
        lock: true,
      });
    }
});
