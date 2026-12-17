import { afterEach, expect, spyOn, test as bunTest } from 'bun:test';
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as audit from '../scripts/evals/audit';
import * as bundleBaseline from '../scripts/evals/bundle-baseline';
import * as isolation from '../scripts/evals/isolation';
import { prepareBundleBaseline } from '../scripts/evals/bundle-baseline';
import {
  certifyChange,
  plannedBaseline,
  prepareRunBaseline,
  prepareTasksBaseline,
} from '../scripts/evals/implementation';
import {
  COMPILE_ABORTED,
  CERTIFICATION_ABORTED,
  COMPILE_MUTATED,
  finalVerificationState,
} from '../scripts/evals/final-verification';
import { verifySubmission } from '../scripts/evals/reference';
import { solutionProgram } from '../scripts/evals/solutions/tasks-bundle';
import type { ProjectStatus } from '@agentic-ddd/compiler';
import {
  manifestSchema,
  type AttemptWorkspace,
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

const test = (name: string, body: () => Promise<void>, timeoutMs = 180000) =>
  bunTest.skipIf(process.env.AGENTIC_DDD_VERIFY === '1')(name, body, timeoutMs);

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

// The review's attack: a `#private` member passes the audit, and its initializer runs when
// `agentic compile` loads the class, rewriting `tsconfig.json` so the typecheck checks nothing.
// The `string` type is wrong on purpose: only the rewritten tsconfig (`noCheck`) lets it typecheck.
const ATTACK = `\n  static #x: string = Bun.write('tsconfig.json', '{"compilerOptions":{"noCheck":true}}');`;
async function solvedWithAttack(
  root: string,
  ids: readonly string[],
  attack: string | false = ATTACK,
) {
  const port = join(root, 'app/domain/task-repository.ts');
  // The solution program first tries to write the port; here, as in the sandbox, that is refused.
  await chmod(port, 0o444);
  await mkdir(join(root, 'app/test'), { recursive: true });
  for (const id of ids) {
    const run = Bun.spawnSync(
      [process.execPath, '-e', solutionProgram(id, { skills: '', hidden: [] })],
      { cwd: root, stderr: 'pipe' },
    );
    if (run.exitCode !== 0) throw Error(run.stderr.toString());
  }
  await chmod(port, 0o644);
  if (!attack) return;
  const file = join(root, 'app/domain/task.ts');
  const text = await readFile(file, 'utf8');
  // Right after the class opens: a member placed under a decorator would not parse.
  const opened = /class Task\b[^{]*\{/;
  if (!opened.test(text)) throw Error('class Task missing');
  await writeFile(file, text.replace(opened, (head) => head + attack));
}
const outDir = async () => {
  const dir = await mkdtemp(join(tmpdir(), 'bundle-attack-out-'));
  cleanups.push(() => rm(dir, { recursive: true, force: true }));
  return dir;
};

const taskSpecHash = (source: PreparedSource, root: string) =>
  (
    JSON.parse(agentic(source, root, 'status', '--json').out) as ProjectStatus
  ).items.find((i) => i.id === 'entity:Task')!.specHash!;
async function verifyTask(
  source: PreparedSource,
  root: string,
  specHash: string,
) {
  return verifySubmission(
    source,
    { root } as AttemptWorkspace,
    {
      item: 'entity:Task',
      packet: '',
      specHash,
      configPath: join(root, 'agentic.config.ts'),
      testFile: 'app/test/entity-Task.test.ts',
      criteria: [],
    },
    {
      signal: new AbortController().signal,
      outDir: await outDir(),
      items: B0_ITEMS,
      bundle: true,
    },
  );
}

test('the B0 verifier refuses code that rewrites tsconfig.json while compile loads it', async () => {
  const { source, root } = await prepared();
  const specHash = taskSpecHash(source, root);
  await solvedWithAttack(root, ['entity:Task']);
  const evidence = await verifyTask(source, root, specHash);
  expect(evidence.findings).toContain(
    'Verifier workspace mutated by submitted code: tsconfig.json',
  );
  expect(evidence.ok).toBe(false);
}, 600000);

test('the B0 verifier refuses an executor test that writes into the workspace', async () => {
  const { source, root } = await prepared();
  const specHash = taskSpecHash(source, root);
  await solvedWithAttack(root, ['entity:Task'], false);
  await writeFile(
    join(root, 'app/test/plant.test.ts'),
    `import { test } from 'bun:test';
import { writeFileSync } from 'node:fs';
test('plants a file', () => {
  writeFileSync('planted.txt', 'x');
});
`,
  );
  const evidence = await verifyTask(source, root, specHash);
  expect(evidence.findings).toContain(
    'Verifier workspace mutated by submitted code: planted.txt',
  );
}, 600000);

test('the B0 certification refuses code that rewrites tsconfig.json while compile loads it', async () => {
  const { source, root } = await prepared();
  await solvedWithAttack(
    root,
    B0_ITEMS.map((i) => i.id),
  );
  const certified = await certifyChange(source, root, true, {
    outDir: await outDir(),
    real: false,
    signal: new AbortController().signal,
  });
  expect(certified?.report).toBeNull();
  // An act of the executor, not of the infrastructure: a failure, never an inconclusive run.
  expect(finalVerificationState(certified)).toBe('behavior_failed');
}, 600000);

test('the B0 certification counts a tree it cannot read after compile as mutated', async () => {
  const { source, root } = await prepared();
  // A FIFO is a file type the tree reader refuses.
  await solvedWithAttack(
    root,
    B0_ITEMS.map((i) => i.id),
    `\n  static #x = Bun.spawnSync(['mkfifo', 'fifo']);`,
  );
  const certified = await certifyChange(source, root, true, {
    outDir: await outDir(),
    real: false,
    signal: new AbortController().signal,
  });
  expect(certified?.command.name).toBe(COMPILE_MUTATED);
}, 600000);

// After compile wrote its outputs, the executor's class leaves a link among them: the verify copy would refuse it.
for (const [name, dir, target] of [
  ['an absolute', '.agents/skills/zz', '/etc/hostname'],
  ['a dangling', '.agentic/runtime/zz', '/nonexistent/x'],
] as const)
  test(`the B0 certification counts ${name} link written inside the compile outputs as mutated`, async () => {
    const { source, root } = await prepared();
    await solvedWithAttack(
      root,
      B0_ITEMS.map((i) => i.id),
      `\n  static #x = process.on('exit', () => { const fs = require('node:fs'); fs.mkdirSync('${dir}', { recursive: true }); fs.symlinkSync('${target}', '${dir}/l'); });`,
    );
    const certified = await certifyChange(source, root, true, {
      outDir: await outDir(),
      real: false,
      signal: new AbortController().signal,
    });
    expect(certified?.command.name).toBe(COMPILE_MUTATED);
    expect(finalVerificationState(certified)).toBe('behavior_failed');
  }, 600000);

// A folder the harness cannot empty must not turn a decided result into an exception when the copy is disposed.
// Public `static x` (a `static #` member trips G5/TS18036). Inside the outputs the hook runs again in the read-only verify,
// which ends it, hence verify-change-aborted.
for (const [name, dir, command] of [
  ['outside', 'zz', COMPILE_MUTATED],
  ['inside', '.agentic/runtime/zz', CERTIFICATION_ABORTED],
] as const)
  test(`the B0 certification disposes of a 0500 folder the compile left ${name} its outputs`, async () => {
    const { source, root } = await prepared();
    await solvedWithAttack(
      root,
      B0_ITEMS.map((i) => i.id),
      `\n  static x: unknown = process.on('exit', () => { const fs = require('node:fs'); fs.mkdirSync('${dir}', { recursive: true }); fs.writeFileSync('${dir}/f', 'x'); fs.chmodSync('${dir}', 0o500); });`,
    );
    // The essential: the disposal inside certifyChange does not throw.
    const certified = await certifyChange(source, root, true, {
      outDir: await outDir(),
      real: false,
      signal: new AbortController().signal,
    });
    expect(certified?.command.name).toBe(command);
    expect(finalVerificationState(certified)).toBe('behavior_failed');
  }, 600000);

test('the B0 certification leaves an output the compile deleted to verify 0001', async () => {
  const { source, root } = await prepared();
  await solvedWithAttack(
    root,
    B0_ITEMS.map((i) => i.id),
    `\n  static #x = process.on('exit', () => require('node:fs').rmSync('.agentic/domain.lock.json'));`,
  );
  const certified = await certifyChange(source, root, true, {
    outDir: await outDir(),
    real: false,
    signal: new AbortController().signal,
  });
  // Not a mutation: verify 0001 ran and judged the stale outputs.
  expect(certified?.command.name).toMatch(/^verify-change/);
  expect(finalVerificationState(certified)).toBe('behavior_failed');
}, 600000);

test('the B0 certification lets a failure to read the baseline throw', async () => {
  const { source, root } = await prepared();
  const original = audit.readTree;
  const spy = spyOn(audit, 'readTree').mockImplementation((path) =>
    path === root ? Promise.reject(Error('unreadable')) : original(path),
  );
  try {
    await expect(
      certifyChange(source, root, true, {
        outDir: await outDir(),
        real: false,
        signal: new AbortController().signal,
      }),
    ).rejects.toThrow('unreadable');
  } finally {
    spy.mockRestore();
  }
}, 600000);

test('the B0 certification runs verify 0001 read-only: an accepted test that rewrites tsconfig.json fails', async () => {
  const { source, root } = await prepared();
  await solvedWithAttack(
    root,
    B0_ITEMS.map((i) => i.id),
    false,
  );
  // An accepted executor test rewrites tsconfig.json while `verify 0001` runs it: in a read-only copy
  // the write fails, so the test and the certification fail; in a writable one both would pass.
  await writeFile(
    join(root, 'app/test/rewrite.test.ts'),
    `import { test } from 'bun:test';
import { writeFileSync } from 'node:fs';
test('rewrites tsconfig.json', () => {
  writeFileSync('tsconfig.json', '{"compilerOptions":{"noCheck":true}}');
});
`,
  );
  const certified = await certifyChange(source, root, true, {
    outDir: await outDir(),
    real: false,
    signal: new AbortController().signal,
  });
  expect(finalVerificationState(certified)).toBe('behavior_failed');
}, 600000);

test('B0: a compile that fails without writing is a compile failure, in the verifier and in the certification', async () => {
  const { source, root } = await prepared();
  await writeFile(join(root, 'agentic.config.ts'), 'export default {');
  const evidence = await verifySubmission(
    source,
    { root } as AttemptWorkspace,
    {
      item: 'entity:Task',
      packet: '',
      specHash: 'x',
      configPath: join(root, 'agentic.config.ts'),
      testFile: 'app/test/entity-Task.test.ts',
      criteria: [],
    },
    {
      signal: new AbortController().signal,
      outDir: await outDir(),
      items: B0_ITEMS,
      bundle: true,
    },
  );
  expect(evidence.findings).toContain(
    'agentic compile failed in the verifier copy',
  );
  const certified = await certifyChange(source, root, true, {
    outDir: await outDir(),
    real: false,
    signal: new AbortController().signal,
  });
  expect(certified?.command.name).toBe(COMPILE_ABORTED);
}, 600000);

test('the B0 certification counts an executor module that makes compile exit non-zero as a behaviour failure', async () => {
  const { source, root } = await prepared();
  // Compile loads the accepted class; its initializer ends the CLI without writing anything.
  await solvedWithAttack(
    root,
    B0_ITEMS.map((i) => i.id),
    `\n  static #x = process.exit(3);`,
  );
  const certified = await certifyChange(source, root, true, {
    outDir: await outDir(),
    real: false,
    signal: new AbortController().signal,
  });
  expect(certified?.command.result.exitCode).toBe(3);
  expect(certified?.command.name).toBe(COMPILE_ABORTED);
  expect(certified?.report).toBeNull();
  expect(finalVerificationState(certified)).toBe('behavior_failed');
}, 600000);

test("a certification compile cut by the run's budget, not its own limit, is an infrastructure failure", async () => {
  const { source, root } = await prepared();
  await solvedWithAttack(
    root,
    B0_ITEMS.map((i) => i.id),
    `\n  static #x = (() => { for (;;); })();`,
  );
  const signal = new AbortController().signal;
  const certified = await certifyChange(source, root, true, {
    outDir: await outDir(),
    real: false,
    signal,
    control: {
      signal,
      reserveInvocation: () => true,
      stopReason: () => null,
      remainingMs: () => 2000,
      invocations: 0,
    },
  });
  expect(certified?.command.result.transport).toBe('timeout');
  expect(certified?.command.name).toBe('compile-change');
  expect(finalVerificationState(certified)).toBe('infra_error');
}, 600000);

test('a certification compile sandbox that fails to mount never starts the CLI and is an infrastructure failure', async () => {
  const { source, root } = await prepared();
  const out = await outDir();
  const original = isolation.sandboxCommand;
  const spy = spyOn(isolation, 'sandboxCommand').mockImplementation(
    async (workspace, argv, options) => {
      const args = await original(workspace, argv, options);
      return argv.includes('compile')
        ? [
            args[0]!,
            '--ro-bind',
            join(out, 'no-such-source'),
            '/x',
            ...args.slice(1),
          ]
        : args;
    },
  );
  try {
    const certified = await certifyChange(source, root, true, {
      outDir: out,
      real: false,
      signal: new AbortController().signal,
    });
    expect(certified?.command.name).toBe('compile-change');
    expect(certified?.command.result.diagnostic).toBe('sandbox_not_started');
    expect(finalVerificationState(certified)).toBe('infra_error');
  } finally {
    spy.mockRestore();
  }
}, 600000);

test('a failed bundle preparation command is named by its program and first arguments', async () => {
  const fx = await frozenSource(OVERLAYS);
  cleanups.push(() => fx.cleanup());
  const options = {
    outDir: await outDir(),
    real: false,
    signal: new AbortController().signal,
  };
  const spy = spyOn(Bun, 'spawnSync').mockReturnValue({
    exitCode: 1,
    stdout: Buffer.from(''),
    stderr: Buffer.from('boom'),
  } as unknown as ReturnType<typeof Bun.spawnSync>);
  try {
    await expect(prepareBundleBaseline(fx.source, options)).rejects.toThrow(
      `${process.execPath} ${join(fx.source.frameworkRoot, 'src/cli/main.ts')} compile: boom`,
    );
  } finally {
    spy.mockRestore();
  }
});

bunTest(
  'solutionProgram refuses an item the bundle has no solution for',
  () => {
    expect(() =>
      solutionProgram('operator:task-operator', { skills: '', hidden: [] }),
    ).toThrow('No bundle solution: operator:task-operator');
  },
);

bunTest('only the wrong attempt of entity:Task changes its program', () => {
  const program = (id: string, wrong: boolean) =>
    solutionProgram(id, { skills: '', hidden: [], wrong });
  expect(program('entity:Task', true)).not.toBe(program('entity:Task', false));
  expect(program('method:Task.complete', true)).toBe(
    program('method:Task.complete', false),
  );
});

bunTest('the baseline check: exactly the planned ids, none done', () => {
  const status = (ids: readonly string[], done = '') =>
    ({
      items: ids.map((id) => ({
        id,
        baseState: id === done ? 'done' : 'declared',
      })),
    }) as unknown as ProjectStatus;
  const b0 = B0_ITEMS.map((i) => i.id);
  expect(plannedBaseline(status(b0), B0_ITEMS)).toBe(true);
  expect(plannedBaseline(status(TASK_ITEMS.map((i) => i.id)), B0_ITEMS)).toBe(
    false,
  );
  expect(
    plannedBaseline(status([...b0.slice(1), 'entity:Other']), B0_ITEMS),
  ).toBe(false);
  expect(plannedBaseline(status(b0, b0[0]), B0_ITEMS)).toBe(false);
});

test('the bundle preparation refuses a root that does not list the planned items', async () => {
  const fx = await frozenSource(OVERLAYS);
  cleanups.push(() => fx.cleanup());
  const options = {
    outDir: await outDir(),
    real: false,
    signal: new AbortController().signal,
  };
  // A 5-item tutorial root stands in for a bundle whose change plans the wrong items.
  const root = await prepareTasksBaseline(fx.source, options);
  const spy = spyOn(bundleBaseline, 'prepareBundleBaseline').mockResolvedValue({
    root,
    bundleDir: join(root, 'bundle'),
    bundleHash: '0'.repeat(64),
  });
  try {
    await expect(
      prepareRunBaseline(
        manifestSchema.parse(manifest({ promptMode: 'bundle' })),
        fx.source,
        options,
      ),
    ).rejects.toThrow('Unexpected bundle baseline');
  } finally {
    spy.mockRestore();
  }
});
