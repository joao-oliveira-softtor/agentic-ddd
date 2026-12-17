import { afterAll, beforeAll, expect, spyOn, test as bunTest } from 'bun:test';
import {
  appendFile,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { VerifyReport } from '@agentic-ddd/compiler';
import {
  certificationCommandName,
  compileCommandName,
  finalVerificationState,
} from '../scripts/evals/final-verification';
import {
  evaluateImplementation,
  prepareTasksBaseline,
} from '../scripts/evals/implementation';
import type { ProcessResult } from '../scripts/evals/contracts';
import {
  COMMAND_TIMEOUT_MS,
  commandTimeoutMs,
  workspaceCommand,
} from '../scripts/evals/commands';
import * as isolation from '../scripts/evals/isolation';
import { classifyRunStatus } from '../scripts/evals/run';
import { createScriptedAdapter } from '../scripts/evals/adapters/scripted';
import { completeItem } from './helpers/tasks-solution';
import { evalManifest, frozenSource } from './helpers/evals';

// Same guard as evals-implementation: the benchmark does not run inside domain verify.
const insideVerify = process.env.AGENTIC_DDD_VERIFY === '1';
const test = bunTest.skipIf(insideVerify);

const report = (status: 'done' | 'failed') =>
  ({
    change: '0001',
    title: 'Tasks',
    status,
    gates: Array.from({ length: 7 }, (_, i) => ({
      id: `G${i + 1}`,
      name: 'gate',
      status: status === 'done' || i > 0 ? 'passed' : 'failed',
      findings: [],
      warnings: [],
    })),
  }) as unknown as VerifyReport;
const result = (over: Partial<ProcessResult>): ProcessResult => ({
  transport: 'finished',
  exitCode: 0,
  signal: null,
  stdout: '',
  stderr: '',
  durationMs: 1,
  evidence: [],
  diagnostic: null,
  ...over,
});

test('a certification that started and ended without its report is recorded as aborted', () => {
  const aborted = 'verify-change-aborted';
  const name = (
    over: Partial<ProcessResult>,
    r: VerifyReport | null,
    ownLimit = true,
  ) => certificationCommandName(result(over), r, ownLimit);
  // Started (finished, or timed out at the command's own limit) without a usable end.
  expect(name({ exitCode: null, signal: 'SIGKILL' }, null)).toBe(aborted);
  expect(name({ exitCode: 1 }, null)).toBe(aborted);
  expect(name({ exitCode: 0, signal: 'SIGTERM' }, report('done'))).toBe(
    aborted,
  );
  expect(name({ exitCode: 2 }, report('failed'))).toBe(aborted);
  expect(name({ exitCode: 137 }, report('done'))).toBe(aborted);
  // Cut at the output limit: aborted even with a readable, matching report.
  expect(
    name(
      { transport: 'infra_error', diagnostic: 'output_limit', exitCode: 0 },
      report('done'),
    ),
  ).toBe(aborted);
  expect(
    name(
      { transport: 'infra_error', diagnostic: 'output_limit', exitCode: 1 },
      report('failed'),
    ),
  ).toBe(aborted);
  // A readable report whose status disagrees with the exit code.
  expect(name({ exitCode: 1 }, report('done'))).toBe(aborted);
  expect(name({ exitCode: 0 }, report('failed'))).toBe(aborted);
  expect(
    name({ transport: 'timeout', exitCode: null, signal: 'SIGTERM' }, null),
  ).toBe(aborted);
  // The executor's tests flooded the output past the limit.
  expect(
    name(
      {
        transport: 'infra_error',
        diagnostic: 'output_limit',
        exitCode: null,
        signal: 'SIGTERM',
      },
      null,
    ),
  ).toBe(aborted);
  // A readable report with exit 0 or 1 keeps the ordinary name.
  expect(name({ exitCode: 0 }, report('done'))).toBe('verify-change');
  expect(name({ exitCode: 1 }, report('failed'))).toBe('verify-change');
  // Cut at the command's own limit: aborted even with a readable, matching report.
  expect(name({ transport: 'timeout', exitCode: 0 }, report('done'))).toBe(
    aborted,
  );
  // The run's budget, not the command's limit, cut it: not the executor's act.
  expect(
    name(
      { transport: 'timeout', exitCode: null, signal: 'SIGTERM' },
      null,
      false,
    ),
  ).toBe('verify-change');
  expect(
    name({ transport: 'timeout', exitCode: 0 }, report('done'), false),
  ).toBe('verify-change');
  // Spawn failure, a sandbox that never reached exec, and cancellation stay infrastructure.
  expect(
    name(
      {
        transport: 'infra_error',
        diagnostic: 'sandbox_not_started',
        exitCode: 137,
      },
      null,
    ),
  ).toBe('verify-change');
  expect(
    name(
      {
        transport: 'infra_error',
        diagnostic: 'spawn_or_collection: x',
        exitCode: null,
      },
      null,
    ),
  ).toBe('verify-change');
  expect(name({ transport: 'cancelled', exitCode: null }, null)).toBe(
    'verify-change',
  );
});

test('a certification compile that started and ended without success is recorded as aborted', () => {
  const aborted = 'compile-change-aborted';
  const name = (over: Partial<ProcessResult>, ownLimit = true) =>
    compileCommandName(result(over), ownLimit);
  expect(name({})).toBe('compile-change');
  // Exit code, signal, own time limit or output limit: the executor's modules ended it.
  expect(name({ exitCode: 1 })).toBe(aborted);
  expect(name({ exitCode: 0, signal: 'SIGTERM' })).toBe(aborted);
  expect(name({ transport: 'timeout', exitCode: null })).toBe(aborted);
  expect(name({ transport: 'infra_error', diagnostic: 'output_limit' })).toBe(
    aborted,
  );
  // The run's budget, a sandbox that never reached exec, spawn failure and cancellation stay infrastructure.
  expect(name({ transport: 'timeout', exitCode: null }, false)).toBe(
    'compile-change',
  );
  expect(
    name({ transport: 'infra_error', diagnostic: 'sandbox_not_started' }),
  ).toBe('compile-change');
  expect(
    name({ transport: 'infra_error', diagnostic: 'spawn_or_collection: x' }),
  ).toBe('compile-change');
  expect(name({ transport: 'cancelled', exitCode: null })).toBe(
    'compile-change',
  );
  expect(
    finalVerificationState({
      report: null,
      command: { name: aborted, argv: [], result: result({ exitCode: 1 }) },
    }),
  ).toBe('behavior_failed');
});

test('an aborted certification is a behaviour failure; other unreadable ends stay infrastructure', () => {
  const final = (name: string, over: Partial<ProcessResult>) => ({
    report: null,
    command: { name, argv: [], result: result(over) },
  });
  for (const over of [
    { exitCode: null, signal: 'SIGKILL' },
    { exitCode: 2 },
    { transport: 'timeout' as const, exitCode: null, signal: 'SIGTERM' },
    {
      transport: 'infra_error' as const,
      diagnostic: 'output_limit',
      exitCode: null,
      signal: 'SIGTERM',
    },
  ])
    expect(finalVerificationState(final('verify-change-aborted', over))).toBe(
      'behavior_failed',
    );
  for (const over of [
    { exitCode: null, signal: 'SIGKILL' },
    { transport: 'timeout' as const, exitCode: null },
    { transport: 'infra_error' as const, exitCode: null },
    { transport: 'cancelled' as const, exitCode: null },
  ])
    expect(finalVerificationState(final('verify-change', over))).toBe(
      'infra_error',
    );
});

test('the command limit is its own cap unless the run has less left', () => {
  const at = (remaining?: number) =>
    commandTimeoutMs({
      control:
        remaining === undefined ? undefined : { remainingMs: () => remaining },
    } as never);
  expect(at()).toBe(COMMAND_TIMEOUT_MS);
  expect(at(COMMAND_TIMEOUT_MS + 1)).toBe(COMMAND_TIMEOUT_MS);
  expect(at(5000)).toBe(5000);
  expect(at(0)).toBe(0);
});

test('an aborted certification leaves the run completed; an unexplained missing report does not', () => {
  const run = (name: string) =>
    classifyRunStatus(
      {
        status: 'completed',
        cases: [],
        benchmarks: [
          {
            items: [],
            finalVerification: {
              report: null,
              command: {
                name,
                argv: [],
                result: result({ exitCode: null, signal: 'SIGKILL' }),
              },
            },
          },
        ],
      } as never,
      null,
    );
  expect(run('verify-change-aborted')).toBe('completed');
  expect(run('verify-change')).toBe('infra_error');
});

let fixture: Awaited<ReturnType<typeof frozenSource>>;
let out: string;
beforeAll(async () => {
  if (insideVerify) return;
  fixture = await frozenSource();
  out = await mkdtemp(join(tmpdir(), 'eval-certification-abort-'));
  await prepareTasksBaseline(fixture.source, {
    outDir: out,
    real: false,
    signal: new AbortController().signal,
  });
}, 60000);
afterAll(async () => {
  await fixture?.cleanup();
  if (out) await rm(out, { recursive: true, force: true });
}, 60000);

// Both acts pass as normal tests in item verification and act only under `verify 0001`.
const UNDER_CERTIFICATION = `
import { readFileSync } from 'node:fs';
const parent = readFileSync('/proc/' + process.ppid + '/cmdline', 'utf8').split('\\0');
const certifying = parent.includes('verify') && parent.includes('0001') && !parent.includes('--item');
`;
const KILL_CERTIFIER = `${UNDER_CERTIFICATION}if (certifying) process.kill(process.ppid, 'SIGKILL');\n`;
const HANG_CERTIFIER = `${UNDER_CERTIFICATION}if (certifying) await new Promise<void>(() => {});\n`;

async function certify(act: string, name: string) {
  const ids = [
    'entity:Task',
    'method:Task.complete',
    'usecase:create_task',
    'usecase:complete_task',
    'operator:task-operator',
  ];
  const adapter = createScriptedAdapter(
    ids.map((id) => ({
      finalText: '{"status":"done","summary":"offline fixture"}',
      before: async (req) => {
        await completeItem(req.cwd, req.id);
        if (id === 'entity:Task')
          await appendFile(join(req.cwd, 'app/test/entity-Task.test.ts'), act);
      },
    })),
  );
  const [benchmark] = await evaluateImplementation(
    evalManifest,
    fixture.source,
    new Map([['scripted', adapter]]),
    {
      outDir: join(out, name),
      real: false,
      signal: new AbortController().signal,
    },
  );
  expect(benchmark!.items.map((i) => i.state)).toEqual(
    Array(5).fill('accepted'),
  );
  return benchmark!.finalVerification!;
}
async function certifyWith(act: string, name: string) {
  const final = await certify(act, name);
  expect(final.command.name).toBe('verify-change-aborted');
  expect(final.report).toBeNull();
  expect(finalVerificationState(final)).toBe('behavior_failed');
  return final.command.result;
}
test('an accepted test that kills the certifying CLI makes the final verification a behaviour failure', async () => {
  expect((await certifyWith(KILL_CERTIFIER, 'kill')).transport).toBe(
    'finished',
  );
}, 180000);
test('an accepted test that hangs the certifying CLI to its own limit makes the final verification a behaviour failure', async () => {
  expect((await certifyWith(HANG_CERTIFIER, 'hang')).transport).toBe('timeout');
}, 400000);
test('a certification sandbox that fails to mount never starts the CLI and is an infrastructure failure', async () => {
  const original = isolation.sandboxCommand;
  // Only the final certification (`verify 0001` without `--item`) gets a source that does not exist.
  const spy = spyOn(isolation, 'sandboxCommand').mockImplementation(
    async (workspace, argv, options) => {
      const args = await original(workspace, argv, options);
      const certifying =
        argv.includes('verify') &&
        argv.includes('0001') &&
        !argv.includes('--item');
      return certifying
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
    const final = await certify('', 'mount');
    expect(final.command.name).toBe('verify-change');
    expect(final.command.result.diagnostic).toBe('sandbox_not_started');
    expect(finalVerificationState(final)).toBe('infra_error');
  } finally {
    spy.mockRestore();
  }
}, 180000);
async function probeWorkspace() {
  const root = await mkdtemp(join(tmpdir(), 'eval-status-channel-'));
  const workspace = {
    root: join(root, 'workspace'),
    configPath: join(root, 'workspace/agentic.config.ts'),
    baseline: root,
    frameworkRoot: join(root, 'framework'),
    mode: 'skills' as const,
  };
  await mkdir(workspace.root);
  await mkdir(workspace.frameworkRoot);
  return { root, workspace };
}
test('the certification status channel reaches the harness and no process in the sandbox holds it', async () => {
  const { root, workspace } = await probeWorkspace();
  try {
    const probe = [
      // No command substitution: its own pipe would show up as a held descriptor.
      "find /proc/[0-9]*/fd -mindepth 1 -maxdepth 1 -printf '%p %l\\n'",
      '(echo x >&3) 2>/dev/null && echo WROTE',
      'true',
    ].join('\n');
    const command = await workspaceCommand(
      workspace,
      'probe',
      ['/bin/sh', '-c', probe],
      { outDir: root, real: false, signal: new AbortController().signal },
      join(root, 'evidence'),
      [],
      true,
      true,
    );
    expect(command.result.stdout).toContain('/proc/1/fd/0 ');
    expect(command.result.stdout).not.toContain('WROTE');
    const held = command.result.stdout
      .split('\n')
      .filter((line) => Number(/^\/proc\/\d+\/fd\/(\d+) /.exec(line)?.[1]) > 2)
      .filter((line) => / (pipe|socket):/.test(line));
    expect(held).toEqual([]);
    expect(command.result.transport).toBe('finished');
    expect(command.result.exitCode).toBe(0);
    const status = JSON.parse(
      await readFile(join(root, 'evidence/process.json'), 'utf8'),
    ).status as string;
    expect(status).toContain('"child-pid"');
    expect(status).toContain('"exit-code": 0');
    // Every other workspace command runs without the channel.
    await workspaceCommand(
      workspace,
      'plain',
      ['/bin/sh', '-c', 'true'],
      { outDir: root, real: false, signal: new AbortController().signal },
      join(root, 'plain'),
    );
    expect(
      JSON.parse(await readFile(join(root, 'plain/process.json'), 'utf8')),
    ).not.toHaveProperty('status');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
test("a certification sandbox held before exec to the deadline is an infrastructure failure; one that started is the executor's", async () => {
  const { root, workspace } = await probeWorkspace();
  const original = isolation.sandboxCommand;
  // Both read the child's stdout, which the harness never writes: `--args 1`
  // holds bwrap before its clone, `--block-fd 1` after the mounts, before exec.
  const hold: Record<string, string[]> = {
    '/bin/false': ['--args', '1'],
    '/bin/true': ['--block-fd', '1'],
  };
  const spy = spyOn(isolation, 'sandboxCommand').mockImplementation(
    async (w, argv, options) => {
      const args = await original(w, argv, options);
      return [args[0]!, ...(hold[argv[0]!] ?? []), ...args.slice(1)];
    },
  );
  const cut = async (name: string, argv: string[], deadline = 1000) => {
    const command = await workspaceCommand(
      workspace,
      'verify-change',
      argv,
      {
        outDir: root,
        real: false,
        signal: new AbortController().signal,
        control: { remainingMs: () => deadline },
      } as never,
      join(root, name),
      [],
      true,
      true,
    );
    const final = {
      report: null,
      command: {
        ...command,
        name: certificationCommandName(command.result, null, true),
      },
    };
    return { result: command.result, state: finalVerificationState(final) };
  };
  try {
    const held = await cut('held', ['/bin/true']);
    expect(held.result.diagnostic).toBe('sandbox_not_started');
    expect(held.state).toBe('infra_error');
    const started = await cut('started', ['/bin/sleep', '30']);
    expect(started.result.transport).toBe('timeout');
    // bwrap outlived its child and reported the exit, instead of dying to the group's signal.
    expect(started.result.signal).toBeNull();
    expect(started.state).toBe('behavior_failed');
    const unborn = await cut('unborn', ['/bin/false']);
    expect(unborn.result.signal).toBe('SIGTERM');
    expect(unborn.result.diagnostic).toBe('sandbox_not_started');
    expect(unborn.state).toBe('infra_error');
    // Security audit 4 (B1): the code under test stops its process group, a helper
    // outside it empties the namespace, and the init is left a zombie.
    const stopper = await cut(
      'stopper',
      [
        process.execPath,
        '-e',
        "Bun.spawn(['/bin/sh','-c','sleep 1; kill -9 -1'],{detached:true,stdio:['ignore','ignore','ignore']}); await Bun.sleep(300); process.kill(0,'SIGSTOP'); await Bun.sleep(100000);",
      ],
      2000,
    );
    // Its own session keeps bwrap running: it reports the exit itself, before the deadline.
    expect(stopper.result.transport).toBe('finished');
    expect(stopper.state).toBe('behavior_failed');
    // bwrap stalls (here: stopped by the test) after its child ran and exited: the init is a zombie at the deadline.
    const done = `1.${process.pid}`;
    const stalled = cut('stalled', ['/bin/sleep', done], 2500);
    const read = (path: string) => readFile(path, 'utf8').catch(() => '');
    let stopped = false;
    for (let tries = 0; tries < 40 && !stopped; tries++) {
      await Bun.sleep(25);
      let bwrap: string | undefined;
      for (const pid of await readdir('/proc')) {
        const stat = await read(`/proc/${pid}/stat`);
        if (
          stat.includes('(bwrap) ') &&
          stat.split(') ')[1]!.split(' ')[1] === String(process.pid) &&
          (await read(`/proc/${pid}/cmdline`)).includes(done)
        )
          bwrap = pid;
      }
      if (bwrap) stopped = process.kill(Number(bwrap), 'SIGSTOP');
    }
    expect(stopped).toBe(true);
    expect((await stalled).state).toBe('behavior_failed');
    const tag = `100.${process.pid}`;
    const survivors = async () => {
      const found: string[] = [];
      for (const pid of await readdir('/proc'))
        if (
          (
            await readFile(`/proc/${pid}/cmdline`, 'utf8').catch(() => '')
          ).includes(tag)
        )
          found.push(pid);
      return found;
    };
    // bwrap outlives the grace: the child's SIGKILL is lost, the group's SIGTERM ends bwrap unreported.
    const kill = process.kill.bind(process);
    const lost = spyOn(process, 'kill').mockImplementation((pid, sig) =>
      pid > 0 && sig === 'SIGKILL' ? true : kill(pid, sig),
    );
    try {
      const stuck = await cut('stuck-held', ['/bin/true', tag]);
      expect(stuck.result.signal).toBe('SIGTERM');
      expect(stuck.state).toBe('infra_error');
      expect(await survivors()).toEqual([]);
      // Both ignore SIGTERM: only the sandbox's own teardown can end them.
      const busy = await cut('stuck-started', [
        '/bin/sh',
        '-c',
        `trap "" TERM; (trap "" TERM; sleep ${tag}) & sleep ${tag}`,
      ]);
      expect(busy.result.signal).toBe('SIGTERM');
      expect(busy.state).toBe('behavior_failed');
      expect(await survivors()).toEqual([]);
    } finally {
      lost.mockRestore();
    }
  } finally {
    spy.mockRestore();
    await rm(root, { recursive: true, force: true });
  }
}, 60000);
