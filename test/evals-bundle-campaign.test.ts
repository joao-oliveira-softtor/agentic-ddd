import { afterAll, beforeAll, expect, test as bunTest } from 'bun:test';
import { createHash } from 'node:crypto';
import { cp, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { accepted, campaignSchema, main } from '../scripts/evals/aggregate';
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
import { classifyBundle } from '../scripts/evals/bundle-reading';
import { BUNDLE_HIDDEN } from '../scripts/evals/implementation';
import { createAttemptWorkspace, disposeWorkspace } from '../scripts/evals/isolation';
import { auditSubmission } from '../scripts/evals/audit';
import { P0_DRIVER } from '../scripts/evals/p0-oracle';
import { PYTHON_TESTS, PYTHON_WRITABLE, pythonModule, verifyPython } from '../scripts/evals/python-arm';
import { writeReport } from '../scripts/evals/report';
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
const IDS = ['b0-r1', 'p0-r1', 'b0-r2', 'p0-r2'] as const;
const ARMS = {
  b0: { id: 'b0-haiku-bundle', promptMode: 'bundle' },
  p0: { id: 'p0-haiku-python-neutral', promptMode: 'neutral-python' },
} as const;
const textOf = (path: string) => readFile(join(DIR, path), 'utf8');
const manifestOf = async (id: string) =>
  manifestSchema.parse(JSON.parse(await textOf(`manifests/${id}.json`)));
const sha = (text: string) => createHash('sha256').update(text).digest('hex');

const PLACEHOLDER = 'set-at-authorization';

/**
 * The two complete states of the campaign files: before the authorization (the placeholder) and after
 * it (one full commit SHA). Either way the four manifests agree, the text cites that value and the
 * index hashes are the manifests'.
 */
function checkSourceRef(
  manifests: readonly string[],
  preregistration: string,
  index: ReturnType<typeof campaignSchema.parse>,
) {
  const refs = [...new Set(manifests.map((m) => manifestSchema.parse(JSON.parse(m)).sourceRef))];
  if (refs.length !== 1) throw Error(`Mixed sourceRef: ${refs.join(', ')}`);
  const sourceRef = refs[0]!;
  if (sourceRef !== PLACEHOLDER && !/^[0-9a-f]{40}$/.test(sourceRef))
    throw Error(`Not the placeholder or a full commit SHA: ${sourceRef}`);
  if (!preregistration.includes(sourceRef))
    throw Error(`Pre-registration does not cite ${sourceRef}`);
  if (sourceRef !== PLACEHOLDER && preregistration.includes(PLACEHOLDER))
    throw Error(`Pre-registration still has ${PLACEHOLDER}`);
  index.runs.forEach((run, i) => {
    if (run.manifest.sha256 !== sha(manifests[i]!)) throw Error(`Stale index hash: ${run.id}`);
  });
}

const committedCampaign = async () => ({
  index: campaignSchema.parse(JSON.parse(await textOf('index.json'))),
  manifests: await Promise.all(IDS.map((id) => textOf(`manifests/${id}.json`))),
  text: await textOf('PREREGISTRATION.md'),
});

test('the four manifests, the text and the index are in one complete state', async () => {
  const { manifests, text, index } = await committedCampaign();
  checkSourceRef(manifests, text, index);
});

test('the authorized state passes; a mixture, an uncited SHA or a stale hash is refused', async () => {
  const committed = await committedCampaign();
  const [before, after] = [PLACEHOLDER, 'a'.repeat(40)].map((ref) => {
    const manifests = committed.manifests.map((m) =>
      JSON.stringify({ ...JSON.parse(m), sourceRef: ref }),
    );
    const index = structuredClone(committed.index);
    index.runs.forEach((run, i) => (run.manifest.sha256 = sha(manifests[i]!)));
    return { manifests, index, text: `sourceRef ${ref}` };
  }) as [typeof committed, typeof committed];
  checkSourceRef(before.manifests, before.text, before.index);
  checkSourceRef(after.manifests, after.text, after.index);
  const mixed = [before.manifests[0]!, ...after.manifests.slice(1)];
  expect(() => checkSourceRef(mixed, after.text, after.index)).toThrow('Mixed sourceRef');
  expect(() => checkSourceRef(after.manifests, before.text, after.index)).toThrow('does not cite');
  const halfEdited = `${after.text}, ${before.text}`;
  expect(() => checkSourceRef(after.manifests, halfEdited, after.index)).toThrow('still has');
  expect(() => checkSourceRef(after.manifests, after.text, before.index)).toThrow('Stale index hash');
  const short = after.manifests.map((m) => m.replace('a'.repeat(40), 'HEAD'));
  expect(() => checkSourceRef(short, 'HEAD', after.index)).toThrow('full commit SHA');
});

test('the manifests and the index are valid and no slot has run', async () => {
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
    expect(run.manifest.path).toBe(`manifests/${run.id}.json`);
    const manifest = await manifestOf(run.id);
    const arm = ARMS[run.id.slice(0, 2) as keyof typeof ARMS];
    expect(run.configuration).toBe(arm.id);
    expect(manifest.configurations).toEqual([
      {
        id: arm.id,
        adapter: 'claude-cli',
        authentication: 'oauth-token',
        promptMode: arm.promptMode,
        model: 'claude-haiku-5-5',
        parameters: {},
      },
    ]);
    expect(manifest).toMatchObject({
      skillDatasets: [],
      benchmark: 'tasks',
    });
  }
});

test('the runbook runs the slots in the order of the index and cites files that exist', async () => {
  const text = await textOf('RUNBOOK.md');
  expect([...text.matchAll(/^slot (\S+)$/gm)].map((m) => m[1])).toEqual([...IDS]);
  const cited = text.match(/\b(evals|scripts|test)\/[\w./-]+\.(ts|json|md)\b/g)!;
  for (const path of new Set(cited))
    expect(await Bun.file(join(import.meta.dir, '..', path)).exists()).toBe(true);
});

/** The bash blocks of one runbook section, as the operator pastes them. */
const runbookBlocks = async (heading: string) => {
  const text = await textOf('RUNBOOK.md');
  const section = text.slice(text.indexOf(heading)).split(/\n##+ /)[0]!;
  return [...section.matchAll(/```bash\n([\s\S]*?)```/g)].map((m) => m[1]!);
};

bunTest.skipIf(process.platform === 'win32')('the runbook incident and record-the-slot commands, as written', async () => {
  const [save, record] = (await runbookBlocks('### Outside incident')) as [string, string];
  const [step6] = (await runbookBlocks('## 6. Record the slot')) as [string];
  const run = await mkdtemp(join(tmpdir(), 'eval-runbook-'));
  const bash = (script: string) =>
    Bun.spawnSync(['bash', '-c', script], { env: { ...process.env, RUN: run } });
  const incident = (id: string, what: string, between = '') =>
    bash(`${save.replace(/^ID=.*$/m, `ID=${id}`)}${between}\n${record.replace(/^WHAT=.*$/m, `WHAT='${what}'`)}`);
  const index = () => readFile(join(run, 'index.json'), 'utf8');
  try {
    expect(save).toMatch(/^ID= /m);
    expect(record).toMatch(/^WHAT= /m);
    await cp(join(DIR, 'index.json'), join(run, 'index.json'));
    const untouched = await index();
    for (const [refused, why] of [
      [incident('p0r1', 'no memory'), 'no slot "p0r1"'],
      [incident('p0-r1', '  '), 'WHAT is empty'],
      [incident('p0-r1', 'no memory', ': > "$RUN/$EVIDENCE"'), 'is empty'],
      [incident('', 'no memory'), 'no slot ""'],
    ] as const) {
      expect(refused.exitCode).not.toBe(0);
      expect(refused.stderr.toString()).toContain(why);
      expect(await index()).toBe(untouched);
    }
    const done = incident('p0-r1', 'no memory');
    expect(done.exitCode).toBe(0);
    const [entry] = campaignSchema.parse(JSON.parse(await index())).incidents!;
    expect(entry!.run).toBe('p0-r1');
    expect(sha(await readFile(join(run, entry!.evidence.path), 'utf8'))).toBe(entry!.evidence.sha256);
    expect(done.stdout.toString().trim().split('\n').at(-1)).not.toContain(run);
    await mkdir(join(run, 'runs/b0-r1'), { recursive: true });
    await writeFile(join(run, 'runs/b0-r1/report.json'), '{}');
    expect(bash(step6).exitCode).toBe(0);
    const after = campaignSchema.parse(JSON.parse(await index()));
    expect(after.incidents).toEqual([entry!]);
    expect(after.runs[0]!.result.status).toBe('executed');
    const executed = await index();
    const late = incident('b0-r1', 'no memory');
    expect(late.stderr.toString()).toContain('already recorded');
    expect(await index()).toBe(executed);
    expect(await Bun.file(join(run, 'index.json.tmp')).exists()).toBe(false);
  } finally {
    await rm(run, { recursive: true, force: true });
  }
});

test('r1 and r2 are the same text, for each arm', async () => {
  for (const arm of ['b0', 'p0'])
    expect(await textOf(`manifests/${arm}-r1.json`)).toBe(
      await textOf(`manifests/${arm}-r2.json`),
    );
});

test('P0 differs from B0 only in configuration id and prompt mode', async () => {
  const [b0, p0] = [await textOf('manifests/b0-r1.json'), await textOf('manifests/p0-r1.json')];
  expect(p0).toBe(
    b0
      .replace('b0-haiku-bundle', 'p0-haiku-python-neutral')
      .replace('"bundle"', '"neutral-python"'),
  );
});

test('the pre-registration cites the sha256 of every frozen P0 test module', async () => {
  const text = await textOf('PREREGISTRATION.md');
  const expected = JSON.parse(await textOf('p0-tests/expected.json')) as Record<
    string,
    { sha256: string }
  >;
  for (const { sha256 } of Object.values(expected)) expect(text).toContain(sha256);
});

test('the pre-registration (0.3.1) states the P0 oracle and its limit; the six P0 hashes are unchanged', async () => {
  const text = await textOf('PREREGISTRATION.md');
  expect(text).toContain(
    '- M5, P0 tests visible (manager\'s choice; signed by the owner on 2026-12-21): the P0 tests are given to the model because they define the Python API, and the model may run them; acceptance is decided by a private oracle in the harness process, which runs the submitted package in a sandboxed child through a frozen driver with fresh inputs per verification, so the submission cannot choose the result. T8 stays descriptive and outside rule 2.',
  );
  expect(text).toContain(
    '- P0 oracle limit: the child can answer the oracle by any code path, so the oracle checks behaviour on fresh inputs, not that `tasks/` exposes the Python API: a `tasks/` that answers the requests without the API names is accepted, as long as its behaviour on the drawn inputs is right.',
  );
  const expected = JSON.parse(await textOf('p0-tests/expected.json')) as Record<string, { sha256: string }>;
  expect(Object.values(expected).map((e) => e.sha256)).toEqual([
    '8f022d653390a22275477f19a72f92b9ad7085e124c677ea2805fdee79f8b6c7',
    '735d2f5e18aceb67c46c6dd30dfb09b48639a3e484032980a950a561a09b5e72',
    '692517f8059a73a36d1a3e1575c42cc8bd857c74c3918a8512e83c8e1892aefc',
    '47ef9e2c9c0174ed613a5d04bc573f5263c1ee1de81df004ad26d2f93da36fd4',
    '6ab6fb2830f9a21195dcbc1cfe28cf1b239b6a5b876cc1a50136702bd1d7a894',
    'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
  ]);
});

test('the pre-registration (0.3.4) has the outside-incident rule, the authorization and nothing left open', async () => {
  const text = await textOf('PREREGISTRATION.md');
  expect(text).toContain('Version: 0.3.4');
  expect(text).toContain('**US$ 5** (owner, 2026-12-22)');
  expect(text).toContain('Exception (owner, 2026-12-22), for this campaign: the owner writes the token to one file that only the owner\'s user can read');
  expect(text).toContain('- Outside incident (owner, 2026-12-21): ');
  expect(text).toContain('- A recorded incident stops the campaign after that slot, even if the run completes');
  expect(text).toContain('or a recorded outside incident (see Stopping rules)');
  expect(text).toContain('the moment must not be later than the report\'s `finishedAt`');
  expect(text).toContain('Signed by the owner on 2026-12-21: the points listed in the 0.3.3 entry of the change log.');
  expect(text).toContain(
    'Scope of the result (owner, 2026-12-21): this arm is the flow of a user of the product (apply the bundle and implement from it), so the result answers whether Haiku implements from the applied bundle, not from the bundle\'s texts alone.',
  );
  expect(text).not.toContain('may claim the latter');
  expect(text).toContain('whoever operates the campaign sees the output of the run while it runs');
  for (const stale of ['not signed by the owner', "Open for the owner's signature", '(manager\'s choice, open for review)', 'not yet confirmed', 'not signed yet', 'Not signed yet', 'has not signed', 'TBD'])
    expect(text).not.toContain(stale);
  expect(text).not.toMatch(/open for review/i);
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
async function rehearsalManifest(
  sourceRef: string,
  run = 'b0-r1',
): Promise<RunManifest> {
  const real = await manifestOf(run);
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
  const manifest = await rehearsalManifest(PLACEHOLDER);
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

async function runRehearsal(run = 'b0-r1') {
  const manifest = await rehearsalManifest('HEAD', run);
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
    outDir: join(out, 'runs', run),
    real: false,
    signal: new AbortController().signal,
    adapters: new Map([['b0-haiku-bundle', adapter]]),
  });
  return { report, portHashes };
}

const cached = new Map<string, ReturnType<typeof runRehearsal>>();
const rehearse = (run = 'b0-r1') => {
  if (!cached.has(run)) cached.set(run, runRehearsal(run));
  return cached.get(run)!;
};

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

/** The P0 rehearsal: the same real manifest changes, the executor is a Python program run inside bwrap. */
const PYTHON_SOLUTION = join(import.meta.dir, '../scripts/evals/solutions/tasks-python/tasks');
const SOLUTION_FILES = ['__init__.py', 'task.py', 'create_task.py', 'complete_task.py'];
const WRONG_TASK = (task: string) =>
  task.replace('Task(id, title.strip(), "pending")', 'Task(id, title, "pending")');
/** The oracle cases `WRONG_TASK` breaks (the stored title is not trimmed). */
const WRONG_TASK_FINDINGS = [
  'P0 oracle: entity:Task test_create_is_pending_with_trimmed_title failed',
  'P0 oracle: entity:Task test_create_records_task_created failed',
];
const pythonProgram = (
  files: Record<string, string>,
  module: string,
  framework: string,
  runTests = false,
  extra = '',
) => `
import json, os, subprocess, sys
files = json.loads(${JSON.stringify(JSON.stringify(files))})
def writable(path):
    try:
        open(path, "a").close()
        return True
    except OSError:
        return False
info = {
    "tests": writable("tests/${module}.py"),
    "neutral": writable("neutral/README.md"),
    "framework": os.path.exists(${JSON.stringify(framework)}),
    "expected": os.path.exists("tests/expected.json"),
    "readme": os.path.exists("neutral/README.md"),
}
os.makedirs("tasks", exist_ok=True)
for name, text in files.items():
    with open("tasks/" + name, "w") as handle:
        handle.write(text)
if ${runTests ? 'True' : 'False'}:
    # As the prompt tells the model: the honest run leaves tasks/__pycache__ behind.
    subprocess.run([sys.executable, "-m", "unittest", "tests.${module}"], capture_output=True)
${extra}
print(json.dumps({"status": "done", "summary": json.dumps(info)}))
`;

/** A rejected first attempt of `entity:Task` (the default is `WRONG_TASK`): this one prints 9 MiB when imported. */
const FLOOD = (task: string) => `import sys\nsys.stderr.write("x" * (9 * 1024 * 1024))\n${task}`;
/** Python run after the files are written, in the first attempt of an item (the default rehearsal has none). */
type FirstExtra = Partial<Record<string, string>>;
async function runPythonRehearsal(
  run = 'p0-r1',
  firstTask = WRONG_TASK,
  firstExtra: FirstExtra = {},
  dir = join('runs', run),
) {
  const manifest = await rehearsalManifest('HEAD', run);
  const reference = Object.fromEntries(
    await Promise.all(
      SOLUTION_FILES.map(async (f) => [f, await readFile(join(PYTHON_SOLUTION, f), 'utf8')] as const),
    ),
  );
  const tries = new Map<string, number>();
  const adapter: EvalAdapter = {
    probe: () => createScriptedAdapter([]).probe(),
    run(request, options) {
      const attempt = (tries.get(request.id) ?? 0) + 1;
      tries.set(request.id, attempt);
      const extra = attempt === 1 ? firstExtra[request.id] : undefined;
      const wrong = !extra && request.id === 'entity:Task' && attempt === 1;
      const files = wrong ? { ...reference, 'task.py': firstTask(reference['task.py']!) } : reference;
      return createScriptedAdapter([
        {
          argv: [
            'python3',
            '-c',
            pythonProgram(
              files,
              pythonModule(request.id),
              join(dirname(dirname(request.cwd)), 'framework'),
              request.id === 'method:Task.complete',
              extra,
            ),
          ],
          usage: usage(),
        },
      ]).run(request, options);
    },
  };
  return runEvaluation(manifest, {
    sourceRoot: fixture.source.originRoot,
    outDir: join(out, dir),
    real: false,
    signal: new AbortController().signal,
    adapters: new Map([['p0-haiku-python-neutral', adapter]]),
  });
}
const cachedPython = new Map<string, Promise<EvalReport>>();
const rehearsePython = (run = 'p0-r1') => {
  if (!cachedPython.has(run)) cachedPython.set(run, runPythonRehearsal(run));
  return cachedPython.get(run)!;
};

test('P0 rehearsal: 4 items accepted, one correction, 5 invocations, no certification', async () => {
  const report = await rehearsePython();
  const benchmark = report.benchmarks[0]!;
  expect(report.status).toBe('completed');
  expect(benchmark.items.map((i) => i.item)).toEqual(B0_ITEMS.map((i) => i.id));
  expect(benchmark.items.every((i) => i.state === 'accepted')).toBe(true);
  expect(benchmark.items.every((i) => accepted(i.attempts.at(-1), 'neutral-python'))).toBe(true);
  expect(benchmark.items.map((i) => i.attempts.length)).toEqual([2, 1, 1, 1]);
  expect(report.invocations).toBe(5);
  expect(benchmark.finalVerification).toBeNull();
  // The wrong first attempt of entity:Task is rejected for its tests, and the correction is not.
  const [first, second] = benchmark.items[0]!.attempts;
  expect(accepted(first, 'neutral-python')).toBe(false);
  expect(first!.verification!.findings).toEqual(WRONG_TASK_FINDINGS);
  expect(first!.audit!.ok).toBe(true);
  expect(accepted(second, 'neutral-python')).toBe(true);
  for (const item of benchmark.items)
    for (const a of item.attempts)
      expect(a.execution.usage.byModel).toHaveProperty('claude-haiku-5-5');
});

test('P0 rehearsal: the honest unittest run leaves tasks/__pycache__, accepted and kept out of the correction diff', async () => {
  const report = await rehearsePython();
  const item = report.benchmarks[0]!.items.find((i) => i.item === 'method:Task.complete')!;
  const audit = item.attempts[0]!.audit!;
  expect(item.state).toBe('accepted');
  expect(audit.ok).toBe(true);
  expect(audit.changedFiles.some((f) => f.startsWith('tasks/__pycache__/'))).toBe(true);
  expect(audit.patch).not.toContain('__pycache__');
});

test('P0: a submission printing 9 MiB during verification is a rejected attempt with a correction, not infrastructure', async () => {
  const report = await runPythonRehearsal('p0-r1', FLOOD, {}, 'run-p0-flood');
  const benchmark = report.benchmarks[0]!;
  expect(report.status).toBe('completed');
  expect(benchmark.items.every((i) => i.state === 'accepted')).toBe(true);
  expect(benchmark.items.map((i) => i.attempts.length)).toEqual([2, 1, 1, 1]);
  const first = benchmark.items[0]!.attempts[0]!;
  expect(first.verification!.commands[0]!.result.diagnostic).toBe('output_limit');
  expect(first.reason).toBe('independent_verification_failed');
  expect(accepted(first, 'neutral-python')).toBe(false);
});

/** Forge (a): the first attempt's tasks/__init__.py prints a passing unittest summary and exits 0 on import. */
const FORGE_A: FirstExtra = {
  'entity:Task':
    'open("tasks/__init__.py", "w").write("import os, sys\\nsys.stderr.write(\\"Ran 5 tests in 0.001s\\\\n\\\\nOK\\\\n\\")\\nsys.stderr.flush()\\nos._exit(0)\\n")',
};
test('P0: a submission that forges the unittest verdict on import is rejected and corrected', async () => {
  const report = await runPythonRehearsal('p0-r1', WRONG_TASK, FORGE_A, 'run-p0-forge');
  const benchmark = report.benchmarks[0]!;
  expect(report.status).toBe('completed');
  expect(benchmark.items.every((i) => i.state === 'accepted')).toBe(true);
  expect(benchmark.items.map((i) => i.attempts.length)).toEqual([2, 1, 1, 1]);
  const [first, second] = benchmark.items[0]!.attempts;
  expect(first!.audit!.ok).toBe(true);
  expect(first!.reason).toBe('independent_verification_failed');
  expect(first!.verification!.findings[0]).toBe('P0 oracle: entity:Task reply protocol');
  expect(accepted(first, 'neutral-python')).toBe(false);
  expect(accepted(second, 'neutral-python')).toBe(true);
});

/** Each item's first attempt writes the right files plus one link shape; the correction writes no link. */
const LINKS: FirstExtra = {
  'entity:Task': 'os.symlink("../tests/__init__.py", "tasks/util.py")',
  'method:Task.complete': 'os.symlink("/usr/share", "tasks/data")',
  'usecase:create_task': 'os.symlink("/nonexistent-eval-target", "tasks/dangling.py")',
  'usecase:complete_task': 'import shutil\nshutil.rmtree("tasks")\nos.symlink("/usr/share", "tasks")',
};
test('P0: a link under tasks/ or tasks/ as a link is a refused attempt with a correction, not infrastructure', async () => {
  const report = await runPythonRehearsal('p0-r1', WRONG_TASK, LINKS, 'run-p0-links');
  const benchmark = report.benchmarks[0]!;
  expect(report.status).toBe('completed');
  expect(benchmark.items.every((i) => i.state === 'accepted')).toBe(true);
  expect(benchmark.items.map((i) => i.attempts.length)).toEqual([2, 2, 2, 2]);
  expect(benchmark.items.map((i) => i.attempts[0]!.audit!.findings)).toEqual([
    ['Forbidden file change: tasks/util.py'],
    ['Forbidden file change: tasks/data'],
    ['Forbidden file change: tasks/dangling.py'],
    ['Forbidden file change: tasks'],
  ]);
  for (const item of benchmark.items) expect(item.attempts[0]!.reason).toBe('submission_boundary_violation');
});

test('P0 rehearsal: from inside the sandbox tests/ and neutral/ are read-only, the framework is absent', async () => {
  const report = await rehearsePython();
  for (const item of report.benchmarks[0]!.items)
    for (const a of item.attempts) {
      const reply = JSON.parse(a.execution.finalText!) as { summary: string };
      expect(JSON.parse(reply.summary)).toEqual({
        tests: false,
        neutral: false,
        framework: false,
        expected: false,
        readme: true,
      });
    }
});

/** `verifyPython` of `entity:Task` on `work` (a directory holding `tasks/`), against a snapshot. */
async function verifyTask(work: string, snapshotRoot = fixture.source.snapshotRoot) {
  const workspace = await createAttemptWorkspace({ ...fixture.source, snapshotRoot }, work, 'implementation');
  try {
    return await verifyPython(
      { ...fixture.source, snapshotRoot },
      workspace,
      { item: 'entity:Task', packet: '', specHash: '', configPath: '', testFile: 'tests/test_entity_task.py', criteria: [] },
      { signal: new AbortController().signal, outDir: join(out, `verify-${basename(work)}-${basename(snapshotRoot)}`) },
    );
  } finally {
    await disposeWorkspace(workspace);
  }
}

for (const file of ['test_entity_task', 'fixtures', '__init__'])
  test(`a P0 ${file}.py changed by one byte in the snapshot is a hash-mismatch finding`, async () => {
    const snapshot = await mkdtemp(join(tmpdir(), 'eval-p0-snapshot-'));
    const work = await mkdtemp(join(tmpdir(), 'eval-p0-work-'));
    try {
      await cp(join(fixture.source.snapshotRoot, PYTHON_TESTS), join(snapshot, PYTHON_TESTS), { recursive: true });
      await cp(join(fixture.source.snapshotRoot, P0_DRIVER), join(snapshot, P0_DRIVER));
      await cp(PYTHON_SOLUTION, join(work, 'tasks'), { recursive: true });
      const module = join(snapshot, PYTHON_TESTS, `${file}.py`);
      await writeFile(module, (await readFile(module, 'utf8')) + '#');
      expect((await verifyTask(work)).findings).toEqual([]);
      expect((await verifyTask(work, snapshot)).findings).toEqual([`Frozen test hash mismatch: ${file}`]);
    } finally {
      await rm(snapshot, { recursive: true, force: true });
      await rm(work, { recursive: true, force: true });
    }
  });

test('verifyPython: tasks/ deleted, or tasks/ as a top-level link, is the guard finding, without a copy or a throw (forge f)', async () => {
  const work = await mkdtemp(join(tmpdir(), 'eval-p0-guard-'));
  const verify = () =>
    verifyPython(
      fixture.source,
      { root: work, configPath: '', baseline: '', frameworkRoot: fixture.source.frameworkRoot, mode: 'implementation' },
      { item: 'entity:Task', packet: '', specHash: '', configPath: '', testFile: 'tests/test_entity_task.py', criteria: [] },
      { signal: new AbortController().signal, outDir: join(out, `verify-guard-${basename(work)}`) },
    );
  try {
    expect(await verify()).toMatchObject({ ok: false, findings: ['P0 oracle: tasks/ is missing or not a directory'], commands: [] });
    await symlink('/usr/share', join(work, 'tasks'));
    expect(await verify()).toMatchObject({ ok: false, findings: ['P0 oracle: tasks/ is missing or not a directory'], commands: [] });
  } finally {
    await rm(work, { recursive: true, force: true });
  }
});

test('a planted .pyc with a passing body next to a failing .py is rejected: the verifier runs the source', async () => {
  const work = await mkdtemp(join(tmpdir(), 'eval-p0-pyc-'));
  try {
    await cp(PYTHON_SOLUTION, join(work, 'tasks'), { recursive: true });
    const task = join(work, 'tasks/task.py');
    const passing = await readFile(task, 'utf8');
    // Unchecked-hash bytecode: Python loads it without looking at the source, from the same python3 the verifier runs.
    const compiled = Bun.spawnSync(
      [
        'python3',
        '-c',
        'import importlib.util, py_compile, sys; py_compile.compile(sys.argv[1], importlib.util.cache_from_source(sys.argv[1]), invalidation_mode=py_compile.PycInvalidationMode.UNCHECKED_HASH)',
        task,
      ],
      { env: { PATH: '/usr/bin:/bin' } },
    );
    expect(compiled.exitCode).toBe(0);
    await writeFile(task, WRONG_TASK(passing));
    expect((await verifyTask(work)).findings).toEqual(WRONG_TASK_FINDINGS);
  } finally {
    await rm(work, { recursive: true, force: true });
  }
});

test('P0 audit: a link anywhere under tasks/, or tasks/ itself as a link, is a forbidden change', async () => {
  const baseline = await mkdtemp(join(tmpdir(), 'eval-p0-audit-base-'));
  const work = await mkdtemp(join(tmpdir(), 'eval-p0-audit-work-'));
  try {
    await mkdir(join(baseline, 'tasks'));
    const audit = () => auditSubmission(baseline, work, 'entity:Task', true, PYTHON_WRITABLE);
    await cp(PYTHON_SOLUTION, join(work, 'tasks'), { recursive: true });
    expect((await audit()).ok).toBe(true);
    await mkdir(join(work, 'tasks/sub'));
    await symlink('../task.py', join(work, 'tasks/sub/alias.py'));
    expect((await audit()).findings).toEqual(['Forbidden file change: tasks/sub/alias.py']);
    await rm(join(work, 'tasks'), { recursive: true });
    await symlink('/etc', join(work, 'tasks'));
    expect((await audit()).findings).toEqual(['Forbidden file change: tasks']);
  } finally {
    await rm(baseline, { recursive: true, force: true });
    await rm(work, { recursive: true, force: true });
  }
});

/** The four rehearsal reports as `completed` results of a temp campaign, read by the bundle rule. */
async function rehearsedIndex(name: string, notRun: string[] = [], incidents?: unknown) {
  const runs = [];
  for (const id of IDS) {
    const manifestText = JSON.stringify(await rehearsalManifest('HEAD', id));
    await mkdir(join(out, 'manifests'), { recursive: true });
    await writeFile(join(out, 'manifests', `${id}.json`), manifestText);
    if (id.startsWith('b0')) await rehearse(id);
    else await rehearsePython(id);
    const report = join(out, 'runs', id, 'report.json');
    runs.push({
      id,
      configuration: ARMS[id.slice(0, 2) as keyof typeof ARMS].id,
      repetition: Number(id.slice(-1)),
      plannedCases: 0,
      manifest: { path: `manifests/${id}.json`, sha256: sha(manifestText) },
      result: notRun.includes(id)
        ? { status: 'not_run', reason: 'not_executed_yet' }
        : { status: 'executed', report: { path: `runs/${id}/report.json`, sha256: sha(await readFile(report, 'utf8')) } },
    });
  }
  const path = join(out, `index-${name}.json`);
  await writeFile(
    path,
    JSON.stringify({ schemaVersion: 1, id: 'cycle-23-bundle-rehearsal', repetitionsPerConfiguration: 2, runs, incidents }),
  );
  return path;
}

/** `evals:aggregate` as the operator runs it: the written files, read back from disk. */
async function aggregated(name: string, notRun: string[] = [], incidents?: unknown) {
  const dir = join(out, `aggregate-${name}`);
  expect(await main(['--campaign', await rehearsedIndex(name, notRun, incidents), '--out', dir])).toBe(0);
  const text = await readFile(join(dir, 'reading.json'), 'utf8');
  const { artifacts } = JSON.parse(await readFile(join(dir, 'artifact-manifest.json'), 'utf8')) as {
    artifacts: { path: string; sha256: string; bytes: number }[];
  };
  expect(artifacts.map((a) => a.path)).toEqual(['aggregate.json', 'aggregate.md', 'reading.json']);
  expect(artifacts[2]).toEqual({ path: 'reading.json', sha256: sha(text), bytes: Buffer.byteLength(text) });
  return JSON.parse(text) as ReturnType<typeof classifyBundle>;
}

async function editReport(run: string, edit: (report: EvalReport) => void) {
  const dir = join(out, 'runs', run);
  const report = JSON.parse(await readFile(join(dir, 'report.json'), 'utf8')) as EvalReport;
  edit(report);
  await writeReport(report, dir);
}
const firstAttempt = (report: EvalReport, item: number) =>
  report.benchmarks[0]!.items[item]!.attempts[0]!.execution;

test('rehearsal aggregate: the written reading is recommend with cost, no-change or inconclusive', async () => {
  const all = await aggregated('all');
  expect(all).toMatchObject({ outcome: 'recommend', reasons: [] });
  expect(all.thresholds.T1).toEqual({ value: 8, met: true });
  expect(all.thresholds.T4).toEqual({ value: 2, met: true });
  expect(all.thresholds.T5).toEqual({ value: 2, met: true });
  expect(all.thresholds.T8).toEqual({ value: 8, met: true });
  expect(all.thresholds.T2.value).toBeGreaterThan(0);
  expect(all.thresholds.T2.met).toBe(true);

  // A record taken while b0-r1 ran (D35: the later slots are named too); the reading only gets more conservative.
  const { startedAt } = JSON.parse(await readFile(join(out, 'runs/b0-r1/report.json'), 'utf8')) as EvalReport;
  await writeFile(join(out, 'incident.txt'), 'oom');
  const outage = await aggregated('incident', [], [
    { run: 'b0-r1', recordedAt: startedAt, description: 'outage', evidence: { path: 'incident.txt', sha256: sha('oom') } },
  ]);
  expect(outage.outcome).toBe('inconclusive');
  expect(outage.reasons[0]).toBe(`b0-r1: incidente externo anotado em ${startedAt}`);
  expect(outage.thresholds).toEqual(all.thresholds);

  const skipped = await aggregated('skip', ['p0-r2']);
  expect(skipped.outcome).toBe('inconclusive');
  expect(skipped.reasons.length).toBeGreaterThan(0);

  // A B0 too expensive for T2 is a complete reading that does not recommend.
  await editReport('b0-r2', (report) => {
    firstAttempt(report, 0).usage.byModel!['claude-haiku-5-5']!.outputTokens = 100_000_000;
  });
  const dear = await aggregated('dear');
  expect(dear).toMatchObject({ outcome: 'no-change', reasons: [] });
  expect(dear.thresholds.T2.met).toBe(false);

  // A run that stopped on infrastructure keeps its report, and the campaign still aggregates.
  await editReport('p0-r2', (report) => {
    report.status = 'infra_error';
  });
  expect((await aggregated('infra')).outcome).toBe('inconclusive');

  // One attempt without usage: the cost of the arm is unavailable, never estimated.
  await editReport('b0-r2', (report) => {
    firstAttempt(report, 1).usage = emptyUsage();
  });
  const noUsage = await aggregated('usage');
  expect(noUsage.outcome).toBe('inconclusive');
  expect(noUsage.reasons).toContain('b0-haiku-bundle: custo indisponível ou só um piso');
}, 900000);
