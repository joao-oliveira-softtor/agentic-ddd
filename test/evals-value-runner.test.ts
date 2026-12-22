import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import {
  chmod,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  createScriptedAdapter,
  type ScriptedAction,
} from '../scripts/evals/adapters/scripted';
import {
  available,
  emptyUsage,
  type AdapterRequest,
  type AdapterResult,
  type EvalAdapter,
  type ModelUsage,
  type Usage,
} from '../scripts/evals/contracts';
import { loadPricing } from '../scripts/evals/pricing';
import {
  copyProject,
  putBack,
  settle,
  writableExcept,
} from '../scripts/evals/value-files';
import { inForce, judgeSystem, parseRules } from '../scripts/evals/value-judge';
import { PROVISIONAL_PROMPTS } from '../scripts/evals/value-prompts';
import {
  LIMITS,
  runProject,
  type RunInput,
} from '../scripts/evals/value-runner';
import { sessionCost } from '../scripts/evals/value-session-cost';
import {
  loadDocuments,
  prepareStarters,
  type Starters,
} from '../scripts/evals/value-starters';
import { frozenSource } from './helpers/evals';
import { CLI_TEST_TIMEOUT_MS } from './helpers/timeouts';

/** The runner of the value measurement for the arms with one model (#364). No model is called. */
const SAMPLE = join(import.meta.dir, '../evals/value-sample');
const pricing = await loadPricing();
const temps: string[] = [];
const temp = async (name: string) => {
  const dir = await mkdtemp(join(tmpdir(), `eval-runner-${name}-`));
  temps.push(dir);
  return dir;
};
afterAll(async () => {
  for (const dir of temps) await rm(dir, { recursive: true, force: true });
});

const HAIKU = 'claude-haiku-5-5';
const SONNET = 'claude-sonnet-5-5';
const tokens = (output: number): ModelUsage => ({
  uncachedInputTokens: 1000,
  cacheWriteInputTokens: 0,
  cacheReadInputTokens: 0,
  outputTokens: output,
});
const usage = (model: string, output: number): Usage => ({
  ...emptyUsage(),
  byModel: { [model]: tokens(output) },
});

describe('what a session cost', () => {
  const result = (part: Partial<AdapterResult>): AdapterResult => ({
    transport: 'finished',
    finalText: '',
    exitCode: 0,
    signal: null,
    sessionId: available('s', 'test'),
    observedModel: available('m', 'test'),
    modelRevision: available('r', 'test'),
    usage: emptyUsage(),
    durationMs: 1,
    evidence: [],
    diagnostic: null,
    ...part,
  });
  const cost = (part: Partial<AdapterResult>) =>
    sessionCost(result(part), pricing);
  /** A session whose raw output is `events`, as the CLI writes them. */
  async function raw(...events: (object | string)[]) {
    const log = join(await temp('raw'), 'stdout.log');
    const lines = events.map((e) =>
      typeof e === 'string' ? e : JSON.stringify(e),
    );
    await writeFile(log, lines.join('\n'));
    return cost({ transport: 'infra_error', evidence: ['x.json', log] });
  }
  const request = {
    type: 'assistant',
    message: {
      id: 'm1',
      model: SONNET,
      usage: { input_tokens: 1000, output_tokens: 1 },
    },
  };
  const end = {
    type: 'result',
    subtype: 'error_during_execution',
    is_error: true,
    modelUsage: {
      [SONNET]: {
        inputTokens: 1000,
        cacheCreationInputTokens: 0,
        cacheReadInputTokens: 0,
        outputTokens: 100,
      },
    },
  };
  const items = [
    { model: SONNET, ...tokens(0), cacheWrite1hInputTokens: null },
  ];

  test('a finished session costs its tokens at the list price', async () => {
    expect(await cost({ usage: usage(SONNET, 100) })).toEqual({
      costUsd: (1000 * 2 + 100 * 10) / 1e6,
      partial: false,
    });
  });
  test('where the price of Haiku is uncertain, the dearer one counts', async () => {
    const long = { ...tokens(100), uncachedInputTokens: 100_001 };
    const requests = {
      status: 'residual' as const,
      items: [],
      residual: { [HAIKU]: long },
    };
    const { costUsd } = await cost({
      usage: { ...emptyUsage(), byModel: { [HAIKU]: long }, requests },
    });
    expect(costUsd).toBeCloseTo((100_001 * 0.5 + 100 * 2.5) / 1e6, 10);
  });
  test('one that ended in error still costs all it spent, read from the raw output', async () => {
    const whole = { costUsd: 0.003, partial: false };
    expect(await raw(request, end)).toEqual(whole);
    expect(await raw(request, end, '{"type":"rate_lim')).toEqual(whole);
  });
  test('one cut in the middle costs what its requests show, and says that it is a part', async () => {
    const requests = { status: 'unreconciled' as const, items, residual: {} };
    const part = { costUsd: 0.002, partial: true };
    expect(
      await cost({
        transport: 'timeout',
        usage: { ...emptyUsage(), requests },
      }),
    ).toEqual(part);
    const log = join(await temp('raw'), 'stdout.log');
    await writeFile(log, JSON.stringify(request) + '\n{"type":"assi');
    expect(
      await cost({
        transport: 'timeout',
        usage: { ...emptyUsage(), requests },
        evidence: [log],
      }),
    ).toEqual(part);
  });
  test('when the totals are below the requests, the requests count', async () => {
    const requests = {
      status: 'residual' as const,
      items,
      residual: { [SONNET]: { ...tokens(0), uncachedInputTokens: -1 } },
    };
    expect(await cost({ usage: { ...usage(SONNET, 100), requests } })).toEqual({
      costUsd: 0.002,
      partial: true,
    });
  });
  test('no measure at all is a part, never a free session', async () => {
    expect(await cost({})).toEqual({ costUsd: 0, partial: true });
  });
  test('a model without a price stops the run', async () => {
    await expect(cost({ usage: usage('other', 1) })).rejects.toThrow(
      'value runner: model_without_price:other',
    );
  });
});

describe('the files between sessions', () => {
  const READ_ONLY = ['docs/requirements.md', 'src/contract.ts'];
  test('a session may write everything else, and new files next to a read-only one', async () => {
    const root = await temp('writable');
    await putBack(root, {
      'docs/requirements.md': '',
      'src/contract.ts': '',
      'src/app.ts': '',
      'src/a/b.ts': '',
      'package.json': '',
    });
    expect((await writableExcept(root, READ_ONLY)).sort()).toEqual([
      'docs/',
      'package.json',
      'src/',
      'src/a',
      'src/app.ts',
    ]);
  });
  test.skipIf(process.platform === 'win32')(
    'putting a file back never follows a link, and replaces whatever is there',
    async () => {
      const root = await temp('put-back');
      const outside = await temp('outside');
      await writeFile(join(outside, 'contract.ts'), 'mine');
      await symlink(outside, join(root, 'src'));
      await mkdir(join(root, 'docs/requirements.md/x'), { recursive: true });
      await symlink(join(outside, 'contract.ts'), join(root, 'smoke.ts'));
      const files = {
        'src/contract.ts': 'given',
        'docs/requirements.md': 'given',
        'smoke.ts': 'given',
      };
      await putBack(root, files);
      for (const path of Object.keys(files))
        expect(await readFile(join(root, path), 'utf8')).toBe('given');
      expect(await readFile(join(outside, 'contract.ts'), 'utf8')).toBe('mine');
      expect(await readdir(outside)).toEqual(['contract.ts']);
    },
  );
  test.skipIf(process.platform !== 'linux')(
    'a tree nobody can read becomes one that can be copied',
    async () => {
      const root = await temp('settle');
      await putBack(root, { 'a/b/c.ts': 'c', 'run.sh': 'x' });
      Bun.spawnSync(['mkfifo', join(root, 'a/pipe')]);
      await symlink('/nowhere', join(root, 'a/link'));
      await chmod(join(root, 'run.sh'), 0o500);
      await chmod(join(root, 'a/b/c.ts'), 0);
      await chmod(join(root, 'a/b'), 0);
      await settle(root);
      const copy = join(await temp('copy'), 'project');
      await copyProject(root, copy);
      expect((await readdir(join(copy, 'a'))).sort()).toEqual(['b', 'link']);
      expect(await readFile(join(copy, 'a/b/c.ts'), 'utf8')).toBe('c');
      expect(Bun.spawnSync(['test', '-x', join(copy, 'run.sh')]).exitCode).toBe(
        0,
      );
    },
  );
});

const sandboxed = process.platform === 'linux' && Boolean(Bun.which('bwrap'));
describe.skipIf(!sandboxed)('a run', () => {
  let cleanup: () => Promise<void>;
  let starters: Starters;
  const documents = loadDocuments(SAMPLE);
  const reference = (stage: string) =>
    readFile(join(SAMPLE, stage, 'src/app.ts'), 'utf8');
  beforeAll(async () => {
    const frozen = await frozenSource();
    cleanup = frozen.cleanup;
    starters = await prepareStarters(frozen.source);
  }, 120_000);
  afterAll(async () => {
    await starters?.dispose();
    await cleanup?.();
  });

  /** A session that runs a script inside its closed area, as a model with a shell would. */
  const act = (script: string, rest: Partial<ScriptedAction> = {}) => ({
    argv: ['sh', '-c', script],
    ...rest,
  });
  const writeApp = async (stage: string) =>
    `cat > src/app.ts <<'EOF'\n${await reference(stage)}\nEOF\n`;
  const idle = act('true');

  async function run(
    script: ScriptedAction[],
    options: Partial<RunInput> = {},
  ) {
    const scripted = createScriptedAdapter(script);
    const requests: AdapterRequest[] = [];
    const adapter: EvalAdapter = {
      probe: () => scripted.probe(),
      run: (request, control) => {
        requests.push(request);
        return scripted.run(request, control);
      },
    };
    const outDir = join(await temp('out'), 'run');
    const result = runProject({
      arm: 'S',
      project: 'sample',
      run: 1,
      documents: await documents,
      starters,
      adapter,
      prompts: PROVISIONAL_PROMPTS,
      pricing,
      outDir,
      outsideFailure: () => Promise.resolve(null),
      signal: new AbortController().signal,
      ...options,
    });
    return { result: await result, requests, outDir };
  }
  const finished = ({ result }: Awaited<ReturnType<typeof run>>) => {
    if (result.status !== 'finished') throw Error(result.cause);
    return result.record;
  };
  const said = (outDir: string, session: string) =>
    readFile(join(outDir, 'sessions', session, 'stdout.log'), 'utf8');

  test.each([
    ['S', SONNET, 'medium'],
    ['H', HAIKU, undefined],
  ] as const)(
    '%s goes from start to end: two sessions a stage, and the judge reads both systems',
    async (arm, model, reasoningEffort) => {
      const spent = { usage: usage(model, 100) };
      const all = await run(
        [
          act(await writeApp('build'), spent),
          act('echo second > notes.md', spent),
          act(await writeApp('final'), spent),
          act('cat notes.md', spent),
        ],
        { arm },
      );
      const record = finished(all);
      const { outDir, requests } = all;
      expect(record).toMatchObject({ arm, project: 'sample', run: 1 });
      const name = arm === 'S' ? 'sonnet' : 'haiku';
      expect(
        record.sessions.map((s) => [s.stage, s.step, s.model, s.cutByTime]),
      ).toEqual([
        ['build', 'prepare', name, false],
        ['build', 'second-look', name, false],
        ['change', 'prepare', name, false],
        ['change', 'second-look', name, false],
      ]);
      for (const { costUsd, durationMs } of record.sessions) {
        expect(costUsd).toBeGreaterThan(0);
        expect(durationMs).toBeGreaterThan(0);
      }
      expect(
        JSON.parse(await readFile(join(outDir, 'record.json'), 'utf8')),
      ).toEqual(record);
      for (const request of requests) {
        expect(request).toMatchObject({
          model,
          timeoutMs: LIMITS.longSessionMs,
        });
        expect(request.reasoningEffort).toBe(reasoningEffort);
      }
      const { build, change } = PROVISIONAL_PROMPTS[arm];
      expect(requests.map((r) => r.prompt)).toEqual([
        build.prepare,
        build.secondLook,
        change.prepare,
        change.secondLook,
      ]);
      // A new session works on what the one before it left, and each leaves a copy.
      const sessions = [
        '001-build-prepare',
        '002-build-second-look',
        '003-change-prepare',
        '004-change-second-look',
      ];
      expect((await readdir(join(outDir, 'sessions'))).sort()).toEqual(
        sessions,
      );
      expect(await said(outDir, sessions[3]!)).toBe('second\n');
      const has = async (session: string) =>
        (await readdir(join(outDir, 'sessions', session, 'project'))).includes(
          'notes.md',
        );
      expect(await Promise.all(sessions.map(has))).toEqual([
        false,
        true,
        true,
        true,
      ]);
      const rules = parseRules(
        await Bun.file(join(SAMPLE, 'cases.json')).json(),
      );
      for (const [stage, mark] of [
        ['build', 'build'],
        ['change', 'final'],
      ] as const) {
        const score = await judgeSystem({
          submission: join(outDir, stage),
          rules: inForce(rules, mark),
          readOnly: [starters.sourceOf(arm).frameworkRoot],
          evidenceDir: await temp('judge'),
          signal: new AbortController().signal,
        });
        expect(Object.values(score)).not.toContain(false);
      }
    },
    CLI_TEST_TIMEOUT_MS,
  );

  test(
    'nothing in the closed area tells of the change during the build',
    async () => {
      // Every file the session can open, and the commands it can see; quoted so as not to find itself.
      const look = act(
        `grep -rIl 'can be ba''nned' /tmp /home /tools /proc/[0-9]*/cmdline 2>/dev/null; grep -rIl "'BANN""ED'" . 2>/dev/null; ls docs; cat smoke.json; echo looked`,
      );
      const { outDir, requests } = await run([look, look, look, look]);
      for (const name of ['001-build-prepare', '002-build-second-look']) {
        const text = await said(outDir, name);
        expect(text).toContain('looked');
        expect(text).toContain('requirements.md');
        expect(text).toContain('"fee": 5');
        for (const word of ['change', 'contract', '"fee": 6'])
          expect(text).not.toContain(word);
      }
      for (const { prompt } of requests.slice(0, 2))
        expect(prompt).not.toContain('change');
      const after = await said(outDir, '003-change-prepare');
      expect(after).toContain('/docs/change.md');
      expect(after).toContain('./src/contract.ts');
      expect(after).toContain('"fee": 6');
    },
    CLI_TEST_TIMEOUT_MS,
  );

  test(
    'the documents are read-only, and come back when a session goes around that',
    async () => {
      const { outDir } = await run([
        act(
          'for f in docs/requirements.md src/contract.ts smoke.json smoke.ts; do echo x > $f || echo refused; done 2>/dev/null; echo ok > src/new.ts; echo ok > docs/new.md; echo ok > package.json; mv src gone; ln -s /etc src; echo end',
        ),
        act('cat src/contract.ts gone/new.ts docs/new.md package.json'),
        idle,
        idle,
      ]);
      expect(await said(outDir, '001-build-prepare')).toBe(
        'refused\nrefused\nrefused\nrefused\nend\n',
      );
      expect(await said(outDir, '002-build-second-look')).toBe(
        `${(await documents).build.contract}ok\nok\nok\n`,
      );
    },
    CLI_TEST_TIMEOUT_MS,
  );

  test(
    'a session cut by its limit counts as cut, its work stays, and the run goes on',
    async () => {
      const record = finished(
        await run(
          [
            act('echo half > half.md; sleep 20'),
            act('cat half.md'),
            idle,
            idle,
          ],
          { limits: { ...LIMITS, longSessionMs: 1500 } },
        ),
      );
      expect(record.sessions).toHaveLength(4);
      expect(record.sessions[0]).toMatchObject({
        step: 'prepare',
        cutByTime: true,
      });
      expect(record.sessions[0]!.durationMs).toBeGreaterThanOrEqual(1500);
    },
    CLI_TEST_TIMEOUT_MS,
  );
  test(
    'a cut session is cut even when all its cost was measured, and leaves its files to the next',
    async () => {
      const { outDir, ...rest } = await run(
        [
          act('echo half > half.md; sleep 20', { usage: usage(SONNET, 1) }),
          act('cat half.md', { usage: usage(SONNET, 1) }),
          idle,
          idle,
        ],
        { limits: { ...LIMITS, longSessionMs: 1500 } },
      );
      const { sessions } = finished({ outDir, ...rest });
      expect(sessions.map((s) => s.cutByTime)).toEqual([
        true,
        false,
        // No measure of what they cost.
        true,
        true,
      ]);
      expect(await said(outDir, '002-build-second-look')).toBe('half\n');
    },
    CLI_TEST_TIMEOUT_MS,
  );
  test(
    'a stage without time left starts no session, and the next stage has its own time',
    async () => {
      const { outDir, requests, ...rest } = await run(
        [act('echo half > half.md; sleep 20'), idle, idle],
        {
          limits: { ...LIMITS, stageMs: { build: 1500, change: 60_000 } },
        },
      );
      const { sessions } = finished({ outDir, requests, ...rest });
      expect(sessions.map((s) => `${s.stage} ${s.step}`)).toEqual([
        'build prepare',
        'change prepare',
        'change second-look',
      ]);
      expect(requests[0]!.timeoutMs).toBeLessThanOrEqual(1500);
      expect(await readdir(join(outDir, 'build'))).toContain('half.md');
    },
    CLI_TEST_TIMEOUT_MS,
  );
  test(
    'a session that fails is in the bill, and the run goes on',
    async () => {
      const record = finished(
        await run([
          act('exit 3', { usage: usage(SONNET, 100) }),
          idle,
          idle,
          idle,
        ]),
      );
      expect(record.sessions).toHaveLength(4);
      expect(record.sessions[0]).toMatchObject({
        costUsd: 0.003,
        cutByTime: false,
      });
    },
    CLI_TEST_TIMEOUT_MS,
  );
  test(
    'an outside failure ends the run with its cause and its bill, and no record',
    async () => {
      const { result, outDir } = await run(
        [
          act('true', { usage: usage(SONNET, 100) }),
          act('exit 1', { usage: usage(SONNET, 100) }),
        ],
        {
          outsideFailure: (session) =>
            Promise.resolve(session.exitCode === 1 ? 'service error' : null),
        },
      );
      expect(result).toMatchObject({
        status: 'outside_failure',
        cause: 'service error',
        sessions: [{ costUsd: 0.003 }, { costUsd: 0.003 }],
      });
      expect(await readdir(outDir)).not.toContain('record.json');
      const lines = (await readFile(join(outDir, 'sessions.jsonl'), 'utf8'))
        .trim()
        .split('\n');
      expect(lines.map((line) => JSON.parse(line))).toMatchObject([
        { id: '001-build-prepare', transport: 'finished', costUsd: 0.003 },
        {
          id: '002-build-second-look',
          transport: 'infra_error',
          costUsd: 0.003,
        },
      ]);
    },
    CLI_TEST_TIMEOUT_MS,
  );
  test(
    'a cancelled run stops, with the bill of the session that was running',
    async () => {
      const outDir = join(await temp('out'), 'run');
      await expect(
        run([act('sleep 20')], { signal: AbortSignal.timeout(1500), outDir }),
      ).rejects.toThrow();
      expect(await readFile(join(outDir, 'sessions.jsonl'), 'utf8')).toContain(
        '"transport":"cancelled"',
      );
    },
    CLI_TEST_TIMEOUT_MS,
  );
  test('a run never writes over another', async () => {
    const outDir = await temp('out');
    await expect(run([], { outDir })).rejects.toThrow('EEXIST');
  });
  test(
    'a long session may print more than the item campaigns allow',
    async () => {
      const { outDir, ...rest } = await run([
        act(`head -c 9000000 /dev/zero | tr '\\0' 'x'`),
        idle,
        idle,
        idle,
      ]);
      expect(finished({ outDir, ...rest }).sessions).toHaveLength(4);
      expect(await said(outDir, '001-build-prepare')).toHaveLength(9_000_000);
    },
    CLI_TEST_TIMEOUT_MS,
  );
});
