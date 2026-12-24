import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import {
  chmod,
  mkdir,
  readdir,
  readFile,
  readlink,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { join } from 'node:path';
import { createScriptedAdapter } from '../scripts/evals/adapters/scripted';
import {
  available,
  emptyUsage,
  type AdapterResult,
} from '../scripts/evals/contracts';
import { loadPricing } from '../scripts/evals/pricing';
import {
  confine,
  copyProject,
  listFiles,
  putBack,
  settle,
  writableIn,
} from '../scripts/evals/value-files';
import { cliAdapter } from '../scripts/evals/value-bench';
import { inForce, judgeSystem, parseRules } from '../scripts/evals/value-judge';
import { PROMPTS } from '../scripts/evals/value-prompts';
import { LIMITS } from '../scripts/evals/value-runner';
import { sessionCost } from '../scripts/evals/value-session-cost';
import { loadDocuments } from '../scripts/evals/value-starters';
import { CLI_TEST_TIMEOUT_MS } from './helpers/timeouts';
import {
  act,
  HAIKU,
  openStand,
  recordOf,
  removeTemps,
  SAMPLE,
  sandboxed,
  SONNET,
  temp,
  tokens,
  usage,
  write,
  type Stand,
} from './helpers/value-run';

/** The runner of the value measurement for the arms with one model (#364). No model is called. */
const pricing = await loadPricing();
afterAll(removeTemps);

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
  test('a model without a price is a problem, not a free session', async () => {
    expect(await cost({ usage: usage('other', 1) })).toEqual({
      costUsd: 0,
      partial: true,
      problem: 'model_without_price:other',
    });
  });
});

describe('the files between sessions', () => {
  test('a session may write its files, and new ones in any folder', async () => {
    const root = await temp('writable');
    await putBack(root, {
      'docs/requirements.md': '',
      'src/contract.ts': '',
      'src/a/b.ts': '',
      'package.json': '',
      'node_modules/x/y.ts': '',
    });
    await mkdir(join(root, 'src/empty'));
    const mayWrite = (path: string) => path !== 'src/contract.ts';
    expect((await writableIn(root, mayWrite)).sort()).toEqual([
      'docs/',
      'docs/requirements.md',
      'node_modules',
      'package.json',
      'src/',
      'src/a/',
      'src/a/b.ts',
      'src/empty/',
    ]);
    expect((await writableIn(root, () => false)).sort()).toEqual([
      'docs/',
      'src/',
      'src/a/',
      'src/empty/',
    ]);
  });
  test('what a session may not write is as it was: new, changed, gone or of another kind', async () => {
    const [root, before] = [await temp('confine'), await temp('before')];
    await putBack(before, {
      'same.ts': '1',
      'changed.ts': '1',
      'gone/a.ts': '1',
      'folder.ts': '1',
      'src/mine.ts': '1',
    });
    await symlink('same.ts', join(before, 'link'));
    await putBack(root, {
      'same.ts': '1',
      'changed.ts': '2',
      'folder.ts/x.ts': '2',
      'new/b.ts': '2',
      'src/mine.ts': '2',
      'src/new.ts': '2',
    });
    await symlink('changed.ts', join(root, 'link'));
    await symlink('/nowhere', join(root, 'gone'));
    for (const folder of ['a/b', 'src/c', 'same'])
      await mkdir(join(root, folder), { recursive: true });
    await mkdir(join(before, 'same'));
    const undone = await confine(root, before, (path) =>
      path.startsWith('src/'),
    );
    expect(undone.sort()).toEqual([
      'changed.ts',
      'folder.ts',
      'folder.ts/x.ts',
      'gone',
      'gone/a.ts',
      'link',
      'new/b.ts',
    ]);
    // A new folder goes too, unless it is where the session may write.
    expect((await readdir(root)).sort()).toEqual([
      'changed.ts',
      'folder.ts',
      'gone',
      'link',
      'same',
      'same.ts',
      'src',
    ]);
    expect(await readdir(join(root, 'src'))).toContain('c');
    expect((await listFiles(root)).sort()).toEqual([
      'changed.ts',
      'folder.ts',
      'gone/a.ts',
      'link',
      'same.ts',
      'src/mine.ts',
      'src/new.ts',
    ]);
    const text = (path: string) => readFile(join(root, path), 'utf8');
    for (const path of ['changed.ts', 'folder.ts', 'gone/a.ts', 'link'])
      expect(await text(path)).toBe('1');
    expect(await text('src/mine.ts')).toBe('2');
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
      await symlink('b/c.ts', join(root, 'a/link'));
      await chmod(join(root, 'run.sh'), 0o500);
      await chmod(join(root, 'a/b/c.ts'), 0);
      await chmod(join(root, 'a/b'), 0);
      await settle(root);
      const copy = join(await temp('copy'), 'project');
      await copyProject(root, copy);
      expect((await readdir(join(copy, 'a'))).sort()).toEqual(['b', 'link']);
      expect(await readFile(join(copy, 'a/b/c.ts'), 'utf8')).toBe('c');
      expect(await readlink(join(copy, 'a/link'))).toBe('b/c.ts');
      expect(Bun.spawnSync(['test', '-x', join(copy, 'run.sh')]).exitCode).toBe(
        0,
      );
    },
  );
});

describe.skipIf(!sandboxed)('a run', () => {
  let stand: Stand;
  beforeAll(async () => {
    stand = await openStand();
  }, 120_000);
  afterAll(() => stand?.close(), 120_000);
  const run: Stand['run'] = (...args) => stand.run(...args);
  const reference = async (stage: string) =>
    write(
      'src/app.ts',
      await readFile(join(SAMPLE, stage, 'src/app.ts'), 'utf8'),
    );
  const idle = act('true');

  test.each([
    ['S', SONNET, 'medium'],
    ['H', HAIKU, undefined],
  ] as const)(
    '%s goes from start to end: two sessions a stage, and the judge reads both systems',
    async (arm, model, reasoningEffort) => {
      const spent = { usage: usage(model, 100) };
      const all = await run(
        [
          act(await reference('build'), spent),
          act('echo second > notes.md', spent),
          act(await reference('final'), spent),
          act('cat notes.md', spent),
        ],
        { arm },
      );
      const record = recordOf(all);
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
      const { build, change } = PROMPTS[arm];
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
      expect(await all.said('change-second-look')).toBe('second\n');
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
          readOnly: [stand.starters.sourceOf(arm).frameworkRoot],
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
      const played = await run([look, look, look, look]);
      for (const name of ['build-prepare', 'build-second-look']) {
        const text = await played.said(name);
        expect(text).toContain('looked');
        expect(text).toContain('requirements.md');
        expect(text).toContain('"fee": 5');
        for (const word of ['change', 'contract', '"fee": 6'])
          expect(text).not.toContain(word);
      }
      for (const { prompt } of played.requests.slice(0, 2))
        expect(prompt).not.toContain('change');
      const after = await played.said('change-prepare');
      expect(after).toContain('/docs/change.md');
      expect(after).toContain('./src/contract.ts');
      expect(after).toContain('"fee": 6');
    },
    CLI_TEST_TIMEOUT_MS,
  );

  test(
    'the documents are read-only, and come back when a session goes around that',
    async () => {
      const played = await run([
        act(
          'for f in docs/requirements.md src/contract.ts smoke.json smoke.ts; do echo x > $f || echo refused; done 2>/dev/null; echo ok > src/new.ts; echo ok > docs/new.md; echo ok > package.json; mv src gone; ln -s /etc src; echo end',
        ),
        act('cat src/contract.ts gone/new.ts docs/new.md package.json'),
        idle,
        idle,
      ]);
      expect(await played.said('build-prepare')).toBe(
        'refused\nrefused\nrefused\nrefused\nend\n',
      );
      expect(await played.said('build-second-look')).toBe(
        `${(await loadDocuments(SAMPLE)).build.contract}ok\nok\nok\n`,
      );
    },
    CLI_TEST_TIMEOUT_MS,
  );

  test(
    'a session cut by its limit counts as cut, its work stays, and the run goes on',
    async () => {
      const played = await run(
        [
          act('echo half > half.md; sleep 20', { usage: usage(SONNET, 1) }),
          act('cat half.md', { usage: usage(SONNET, 1) }),
          idle,
          idle,
        ],
        { limits: { ...LIMITS, longSessionMs: 1500 } },
      );
      const { sessions } = recordOf(played);
      expect(sessions.map((s) => s.cutByTime)).toEqual([
        true,
        false,
        // No measure of what they cost.
        true,
        true,
      ]);
      expect(sessions[0]!.durationMs).toBeGreaterThanOrEqual(1500);
      expect(await played.said('build-second-look')).toBe('half\n');
    },
    CLI_TEST_TIMEOUT_MS,
  );
  test(
    'a stage without time left starts no session, and the next stage has its own time',
    async () => {
      const played = await run(
        [act('echo half > half.md; sleep 20'), idle, idle],
        {
          limits: { ...LIMITS, stageMs: { build: 1500, change: 60_000 } },
        },
      );
      const { sessions } = recordOf(played);
      expect(sessions.map((s) => `${s.stage} ${s.step}`)).toEqual([
        'build prepare',
        'change prepare',
        'change second-look',
      ]);
      expect(played.requests[0]!.timeoutMs).toBeLessThanOrEqual(1500);
      expect(await readdir(join(played.outDir, 'build'))).toContain('half.md');
    },
    CLI_TEST_TIMEOUT_MS,
  );
  test(
    'a session that fails is in the bill, and the run goes on',
    async () => {
      const record = recordOf(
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
      const started = expect.any(String);
      expect(lines.map((line) => JSON.parse(line))).toMatchObject([
        { id: '001-build-prepare', model: 'sonnet', started },
        { id: '001-build-prepare', transport: 'finished', costUsd: 0.003 },
        { id: '002-build-second-look', step: 'second-look', started },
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
  test('a session is on the bill before it starts, for a harness that does not come back', async () => {
    const outDir = join(await temp('out'), 'run');
    const bill = () => readFile(join(outDir, 'sessions.jsonl'), 'utf8');
    let before = '';
    const adapter = {
      ...createScriptedAdapter([]),
      run: async () => {
        before = await bill();
        throw Error('lost');
      },
    };
    await expect(run([], { adapter, outDir })).rejects.toThrow('lost');
    expect(before).toContain('"id":"001-build-prepare"');
    expect(await bill()).toBe(before);
  });
  test(
    'a model without a price stops the run, after its session is on the bill',
    async () => {
      const outDir = join(await temp('out'), 'run');
      await expect(
        run([act('echo 1 > made.ts', { usage: usage('other', 1) })], {
          outDir,
        }),
      ).rejects.toThrow('001-build-prepare: model_without_price:other');
      const [, line] = (await readFile(join(outDir, 'sessions.jsonl'), 'utf8'))
        .trim()
        .split('\n');
      expect(JSON.parse(line!)).toMatchObject({
        cutByTime: true,
        problem: 'model_without_price:other',
      });
      expect(
        await readdir(join(outDir, 'sessions/001-build-prepare/project')),
      ).toContain('made.ts');
    },
    CLI_TEST_TIMEOUT_MS,
  );
  test(
    'no file a session leaves stops the run',
    async () => {
      const played = await run([
        act(
          `mkdir -p closed; echo 1 > closed/a; chmod 0 closed; mv closed "$(printf 'a\\377b')"; mkfifo pipe; echo end`,
        ),
        act('cat renamed-*/a; ls'),
      ]);
      expect(await played.said('build-prepare')).toBe('end\n');
      const after = await played.said('build-second-look');
      expect(after).toStartWith('1\n');
      expect(after).not.toContain('pipe');
      expect(recordOf(played).sessions).toHaveLength(4);
    },
    CLI_TEST_TIMEOUT_MS,
  );
  test(
    'with the adapter of the campaign: no file of instructions, a long output, and a home that nobody can remove',
    async () => {
      const executable = join(await temp('cli'), 'claude');
      const end = JSON.stringify({
        type: 'result',
        subtype: 'success',
        is_error: false,
        result: 'done',
        modelUsage: {
          [HAIKU]: {
            inputTokens: 1000,
            outputTokens: 100,
            cacheReadInputTokens: 0,
            cacheCreationInputTokens: 0,
          },
        },
      });
      await writeFile(
        executable,
        `#!/bin/sh
if [ "$1" = '--version' ]; then echo 1; exit 0; fi
[ "$CLAUDE_CODE_DISABLE_CLAUDE_MDS" = 1 ] || exit 9
mkdir "$HOME/kept"; echo 1 > "$HOME/kept/a"; chmod 0555 "$HOME/kept"
echo '{"type":"system","subtype":"init","session_id":"s","apiKeySource":"none","model":"${HAIKU}"}'
printf '{"type":"user","text":"'; head -c 9000000 /dev/zero | tr '\\0' x; echo '"}'
echo '${end}'
`,
        { mode: 0o700 },
      );
      const adapter = cliAdapter(executable, 'offline-token-of-a-test');
      const played = await run([], { arm: 'H', adapter });
      expect(recordOf(played).sessions).toMatchObject(
        Array(4).fill({ model: 'haiku', cutByTime: false }),
      );
    },
    CLI_TEST_TIMEOUT_MS,
  );
  test('a run that could not have a record is refused before it starts', async () => {
    await expect(run([], { run: 0 })).rejects.toThrow('Too small');
  });
  test('a run never writes over another', async () => {
    const outDir = await temp('out');
    await expect(run([], { outDir })).rejects.toThrow('EEXIST');
  });
  test(
    'a long session may print more than the item campaigns allow',
    async () => {
      const played = await run([
        act(`head -c 9000000 /dev/zero | tr '\\0' 'x'`),
        idle,
        idle,
        idle,
      ]);
      expect(recordOf(played).sessions).toHaveLength(4);
      expect(await played.said('build-prepare')).toHaveLength(9_000_000);
    },
    CLI_TEST_TIMEOUT_MS,
  );
});
