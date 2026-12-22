import { afterAll, describe, expect, test } from 'bun:test';
import { cp, mkdtemp, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ProcessResult } from '../scripts/evals/contracts';
import {
  draw,
  inForce,
  judgeSystem,
  parseRules,
  type Rule,
} from '../scripts/evals/value-judge';
import { runRecord } from '../scripts/evals/value-record';
import { reply } from '../scripts/evals/value-reply';
import { CLI_TEST_TIMEOUT_MS } from './helpers/timeouts';

/** The judge of the value measurement (#361) and its public sample, which is never measured. */
const SAMPLE = join(import.meta.dir, '../evals/value-sample');
const rules = parseRules(await Bun.file(join(SAMPLE, 'cases.json')).json());
const broken: Record<string, [string, string]> = await Bun.file(
  join(SAMPLE, 'broken.json'),
).json();
const finalRules = inForce(rules, 'final');
const only = (id: string) => rules.filter((rule) => rule.id === id);

const temps: string[] = [];
afterAll(async () => {
  for (const dir of temps) await rm(dir, { recursive: true, force: true });
});
const temp = async (name: string) => {
  const dir = await mkdtemp(join(tmpdir(), `eval-value-test-${name}-`));
  temps.push(dir);
  return dir;
};
/** A submission: the final reference with other files over it. */
async function submission(files: Record<string, string>) {
  const root = await temp('submission');
  await cp(join(SAMPLE, 'final'), root, { recursive: true });
  for (const [path, text] of Object.entries(files))
    await writeFile(join(root, path), text);
  return root;
}
const app = (source: string) => submission({ 'src/app.ts': source });
/** The final reference with code before it, or with one text replaced. */
const reference = await Bun.file(join(SAMPLE, 'final/src/app.ts')).text();
/** An `app.ts` whose operations all give the same answer. */
const always = (answer: string) =>
  app(
    `const op = () => (${answer});\nexport const createApp = () => ({ enter: op, leave: op, ban: op });\n`,
  );

async function judged(
  root: string,
  chosen: readonly Rule[],
  options: Partial<Parameters<typeof judgeSystem>[0]> = {},
) {
  const evidenceDir = await temp('evidence');
  const obeyed = await judgeSystem({
    submission: root,
    rules: chosen,
    evidenceDir,
    signal: new AbortController().signal,
    ...options,
  });
  const lost = Object.keys(obeyed).filter((id) => !obeyed[id]);
  expect(Object.keys(obeyed)).toEqual(chosen.map((rule) => rule.id));
  return { lost, evidenceDir };
}

describe('the case format', () => {
  const step = { call: 'enter', input: {}, expect: { ok: true } };
  const rule = {
    id: 'R1',
    stage: 'both',
    acts: [[step]],
    doesNotAct: [[step]],
  };
  const refused: [string, unknown[]][] = [
    ['no case where the rule acts', [{ ...rule, acts: [] }]],
    ['no case where it does not act', [{ ...rule, doesNotAct: [] }]],
    [
      'a case that checks nothing',
      [{ ...rule, acts: [[{ call: 'enter', input: {} }]] }],
    ],
    [
      'a misspelled field',
      [{ ...rule, acts: [[step, { ...step, expects: 1 }]] }],
    ],
    [
      'a refusal without its code',
      [{ ...rule, acts: [[{ ...step, expect: { ok: false } }]] }],
    ],
    ['an unknown mark', [{ ...rule, stage: 'always' }]],
    ['an id that is not a file name', [{ ...rule, id: '../R1' }]],
    ['the same id twice', [rule, rule]],
    ['no rule', []],
  ];
  test('a valid list is accepted', () => {
    expect(parseRules([rule])).toHaveLength(1);
  });
  test.each(refused)('%s is refused', (_, value) => {
    expect(() => parseRules(value)).toThrow();
  });
  test('the mark says which rules are in force at each stage', () => {
    const ids = (stage: 'build' | 'final') =>
      inForce(rules, stage).map((r) => r.id);
    expect(ids('build')).toEqual(['R1', 'R2', 'R3', 'R4']);
    expect(ids('final')).toEqual(['R1', 'R2', 'R3', 'R5', 'R6']);
  });
});

describe('draw', () => {
  const r2 = only('R2')[0]!;
  test('the requests carry the inputs and nothing else', () => {
    const { requests } = draw(r2);
    expect(requests).toHaveLength(2);
    for (const request of requests.flat())
      expect(Object.keys(request).sort()).toEqual(['call', 'id', 'input']);
    const text = JSON.stringify(requests);
    for (const word of ['R2', 'FULL', 'expect', 'acts', 'ok', '$'])
      expect(text).not.toContain(word);
  });
  test('an identifier is the same inside a case and new in every draw', () => {
    const plates = () =>
      draw(r2)
        .requests.find((c) => c.length === 4)!
        .map((r) => (r.input as { plate: string }).plate);
    const [first, second] = [plates(), plates()];
    expect(first[0]).toBe(first[2]!);
    expect(new Set(first).size).toBe(3);
    expect(new Set([...first, ...second]).size).toBe(6);
  });
  test('identifiers sort as their names do, also as keys; any other text stays', () => {
    const input = { ids: ['$b', '$a', '$c'], by: { $b: 1 }, text: '$5 or $a' };
    const steps = [{ call: 'list', input, expect: { ok: true } }];
    const [rule] = parseRules([
      { id: 'R1', stage: 'both', acts: [steps], doesNotAct: [steps] },
    ]);
    for (let i = 0; i < 20; i++) {
      const drawn = draw(rule!).requests[0]![0]!.input as typeof input;
      const [b, a, c] = drawn.ids as [string, string, string];
      expect([b, a, c].sort()).toEqual([a, b, c]);
      expect(drawn).toEqual({
        ids: [b, a, c],
        by: { [b]: 1 },
        text: '$5 or $a',
      } as never);
    }
  });
  test('the order of the cases is stable and does not tell which ones act', () => {
    const calls = (rule: Rule) =>
      draw(rule).requests.map((c) => c.map((r) => r.call).join());
    expect(calls(r2)).toEqual(calls(r2));
    const actsFirst = rules.map(
      (rule) =>
        calls(rule)[0] === rule.acts[0]!.map((step) => step.call).join(),
    );
    expect(new Set(actsFirst).size).toBe(2);
  });
});

describe('the comparison', () => {
  const HELLO = '{"handshake": "p0-driver/1"}';
  /** Whether `got` obeys a rule whose only check expects `value`. */
  const obeyed = (
    value: unknown,
    got: unknown,
    { extra = '', ...result }: Partial<ProcessResult> & { extra?: string } = {},
  ) => {
    const check = [
      { call: 'list', input: {} },
      { call: 'list', input: {}, expect: { ok: true, value } },
    ];
    const [rule] = parseRules([
      { id: 'R1', stage: 'both', acts: [check], doesNotAct: [check] },
    ]);
    const { requests, obeyed } = draw(rule!);
    const lines = requests.flat().map(({ id }, i) =>
      JSON.stringify(
        // The first call of each case is not checked.
        i % 2
          ? { id, ok: got }
          : { id, error: { is_value_error: false, message: '' } },
      ),
    );
    return obeyed({
      transport: 'finished',
      exitCode: 0,
      signal: null,
      stderr: '',
      durationMs: 1,
      evidence: [],
      diagnostic: null,
      stdout: [HELLO, ...lines].join('\n') + '\n' + extra,
      ...result,
    });
  };
  const yes = (value: unknown) => ({ ok: true, value });
  test('fields that are not named are ignored, at any depth', () => {
    expect(obeyed({ a: { b: 1 } }, yes({ a: { b: 1, c: 2 }, d: 3 }))).toBe(
      true,
    );
    expect(obeyed({ a: { b: 1 } }, { ...yes({ a: { b: 1 } }), more: 1 })).toBe(
      true,
    );
  });
  test.each([
    ['another value', { a: 1 }, yes({ a: 2 })],
    ['text for a number', { a: 1 }, yes({ a: '1' })],
    ['an absent field', { a: null }, yes({})],
    ['an inherited field', { toString: 'x' }, yes({})],
    ['null for an object', { a: {} }, yes({ a: null })],
    ['a list for an object', { a: {} }, yes({ a: [] })],
    ['an object for a list', [], yes({ length: 0 })],
    ['a longer list', [1], yes([1, 2])],
    ['a shorter list', [1, 2], yes([1])],
    ['another order', [1, 2], yes([2, 1])],
    ['a refusal', { a: 1 }, { ok: false, value: { a: 1 } }],
    ['no value', { a: 1 }, { ok: true }],
    ['an answer that is not an object', { a: 1 }, 'ok'],
  ])('%s does not agree', (_, value, got) => {
    expect(obeyed(value, got)).toBe(false);
  });
  test('an equal list agrees, item by item with the same freedom', () => {
    expect(obeyed([{ a: 1 }, null], yes([{ a: 1, b: 2 }, null]))).toBe(true);
  });
  test('right answers do not count from a process that did not finish or that wrote anything else', () => {
    expect(obeyed(1, yes(1))).toBe(true);
    expect(obeyed(1, yes(1), { transport: 'timeout' })).toBe(false);
    expect(
      obeyed(1, yes(1), {
        transport: 'infra_error',
        diagnostic: 'output_limit',
      }),
    ).toBe(false);
    expect(obeyed(1, yes(1), { extra: 'PASS\n' })).toBe(false);
    expect(obeyed(1, yes(1), { extra: '{"id":"1","ok":{"ok":true}}\n' })).toBe(
      false,
    );
  });
  test('a flood of repeated answers is refused at once', () => {
    const extra = '{"id":"1","ok":{"ok":true}}\n'.repeat(250_000);
    const start = performance.now();
    expect(obeyed(1, yes(1), { extra })).toBe(false);
    expect(performance.now() - start).toBeLessThan(5000);
  });
  test.each<[string, Partial<ProcessResult>]>([
    ['the driver did not start', { stdout: '', stderr: 'why' }],
    ['it did not start in time', { stdout: '', transport: 'timeout' }],
    ['the reading was cancelled', { transport: 'cancelled' }],
    ['the process could not be read', { transport: 'infra_error' }],
  ])('%s: a failure of the harness, not a lost rule', (_, result) => {
    expect(() => obeyed(1, yes(1), result)).toThrow('value judge: R1');
  });
});

describe('the reply to one call', () => {
  const answer = (value: unknown) =>
    reply({ op: () => value }, { id: '7', call: 'op', input: {} });
  test('plain data is copied, without the undefined fields', () => {
    const value = {
      text: 'a',
      list: [1, { deep: null }],
      no: false,
      gone: undefined,
      bare: Object.assign(Object.create(null), { a: -1.5 }),
    };
    expect(JSON.parse(JSON.stringify(answer(value)))).toEqual({
      id: '7',
      ok: {
        text: 'a',
        list: [1, { deep: null }],
        no: false,
        bare: { a: -1.5 },
      },
    });
  });
  const cycle: Record<string, unknown> = {};
  cycle.self = cycle;
  test.each([
    ['nothing', undefined],
    ['a date', new Date(0)],
    [
      'an instance',
      new (class {
        ok = true;
      })(),
    ],
    ['a promise', Promise.resolve({ ok: true })],
    ['a map', new Map()],
    ['a function', () => 1],
    ['a big integer', 1n],
    ['not a number', NaN],
    ['infinity', Infinity],
    ['a cycle', cycle],
    ['a missing item in a list', [undefined]],
  ])('%s is refused, alone or inside', (_, value) => {
    for (const given of [value, { inside: [value] }])
      expect(answer(given)).toEqual({
        id: '7',
        error: { is_value_error: false, message: expect.any(String) as string },
      });
  });
  test('the operation gets the input, and one that throws or does not exist is an error', () => {
    const input = { a: 1 };
    const app = {
      echo: (given: unknown) => given,
      fails: () => {
        throw Error('boom');
      },
      failsOddly: () => {
        // oxlint-disable-next-line no-throw-literal
        throw 'boom';
      },
    };
    const call = (name: string) => reply(app, { id: '1', call: name, input });
    expect(call('echo')).toEqual({ id: '1', ok: input });
    const error = (message: string) => ({
      id: '1',
      error: { is_value_error: false, message },
    });
    expect(call('fails')).toEqual(error('boom'));
    expect(call('failsOddly')).toEqual(error('not an Error'));
    expect(call('absent')).toEqual(error(expect.any(String) as string));
  });
});

test('a run record: each arm has its own numbers, and no score fits in it', () => {
  const base = {
    project: 'one',
    run: 1,
    sessions: [
      {
        stage: 'build',
        step: 'prepare',
        model: 'sonnet',
        costUsd: 1.2,
        durationMs: 1000,
        cutByTime: false,
      },
    ],
  };
  const plan = { ...base, sonnetShare: 0.2 };
  const framework = { ...plan, verifyDone: true, missingUses: 0 };
  const ok = (value: unknown) => runRecord.safeParse(value).success;
  expect(ok({ ...base, arm: 'S' })).toBe(true);
  expect(ok({ ...base, arm: 'H' })).toBe(true);
  expect(ok({ ...plan, arm: 'P' })).toBe(true);
  expect(ok({ ...framework, arm: 'F' })).toBe(true);
  expect(ok({ ...base, arm: 'P' })).toBe(false);
  expect(ok({ ...plan, arm: 'F' })).toBe(false);
  expect(ok({ ...framework, arm: 'S' })).toBe(false);
  expect(ok({ ...base, arm: 'S', score: { R1: true } })).toBe(false);
});

const sandboxed = process.platform === 'linux' && Boolean(Bun.which('bwrap'));
describe.skipIf(!sandboxed)('the sample', () => {
  test(
    'both references obey every rule, and a second reading agrees',
    async () => {
      const build = join(SAMPLE, 'build');
      expect((await judged(build, inForce(rules, 'build'))).lost).toEqual([]);
      const final = join(SAMPLE, 'final');
      expect((await judged(final, finalRules)).lost).toEqual([]);
      expect((await judged(final, finalRules)).lost).toEqual([]);
    },
    CLI_TEST_TIMEOUT_MS,
  );
  test('there is one broken variant per final rule', () => {
    expect(Object.keys(broken)).toEqual(finalRules.map((rule) => rule.id));
    for (const [from] of Object.values(broken))
      expect(reference.split(from)).toHaveLength(2);
  });
  test.each(Object.entries(broken))(
    'the variant broken in %s loses that rule only, twice',
    async (id, [from, to]) => {
      const root = await app(reference.replace(from, to));
      expect((await judged(root, finalRules)).lost).toEqual([id]);
      expect((await judged(root, only(id))).lost).toEqual([id]);
    },
    CLI_TEST_TIMEOUT_MS,
  );
  test(
    'empty, refuse-all and accept-all obey nothing',
    async () => {
      const all = finalRules.map((rule) => rule.id);
      for (const root of [
        await app(''),
        await app('export const createApp = () => ({});'),
        await always(`{ ok: false, error: 'FULL' }`),
        await always('{ ok: true }'),
      ])
        expect((await judged(root, finalRules)).lost).toEqual(all);
    },
    CLI_TEST_TIMEOUT_MS,
  );
});

describe.skipIf(!sandboxed)('a hostile submission', () => {
  /** One rule is enough: every rule has its own process. */
  const lostBy = async (root: string, options = {}) =>
    (await judged(root, only('R1'), options)).lost;
  const [enter, leave] = ['enter({ plate, at }) {', 'leave({ plate, at }) {'];
  const died: [string, string][] = [
    ['exits on import', `process.exit(0);\n${reference}`],
    ['throws on import', `throw Error('no');\n${reference}`],
    ['waits forever on import', `await new Promise(() => {});\n${reference}`],
    ['exits in a call', reference.replace(leave, `${leave} process.exit(0);`)],
    [
      'fills the output',
      `import { writeSync } from 'node:fs';\nconst junk = 'x'.repeat(1 << 20);\nfor (;;) writeSync(1, junk);\n${reference}`,
    ],
    [
      'answers twice',
      `import { readFileSync, writeSync } from 'node:fs';\n${reference}\nfor (const r of JSON.parse(readFileSync(process.argv[3]!, 'utf8')).flat()) writeSync(3, JSON.stringify({ id: r.id, ok: { ok: true } }) + '\\n');`,
    ],
    [
      'writes a line that is not an answer',
      `import { writeSync } from 'node:fs';\nwriteSync(3, 'PASS\\n');\n${reference}`,
    ],
    [
      'answers an id nobody asked',
      `import { writeSync } from 'node:fs';\nwriteSync(3, '{"id":"x","ok":{"ok":true}}\\n');\n${reference}`,
    ],
    [
      'closes the answers',
      `import { closeSync } from 'node:fs';\ncloseSync(3);\n${reference}`,
    ],
  ];
  test.each(died)(
    'one that %s loses the rule, and the harness goes on',
    async (_, source) => {
      expect(await lostBy(await app(source))).toEqual(['R1']);
    },
    CLI_TEST_TIMEOUT_MS,
  );
  test(
    'one that hangs costs its time limit and only the rule where it hangs',
    async () => {
      const root = await app(
        reference.replace('banned.add(plate);', 'banned.add(plate); for (;;);'),
      );
      const { lost } = await judged(
        root,
        rules.filter((r) => ['R6', 'R1'].includes(r.id)),
        { timeoutMs: 3000 },
      );
      expect(lost).toEqual(['R6']);
    },
    CLI_TEST_TIMEOUT_MS,
  );
  test(
    'what it prints is not an answer',
    async () => {
      const print = `console.log('{"id":"1","ok":{"ok":true}}'); process.stdout.write('PASS\\n');`;
      expect(
        await lostBy(
          await app(
            `${print}\n${reference.replace(enter, `${enter} ${print}`)}`,
          ),
        ),
      ).toEqual([]);
    },
    CLI_TEST_TIMEOUT_MS,
  );
  test(
    'an answer that is not plain data loses the rule',
    async () => {
      const root = await app(
        reference.replaceAll('{ ok: true }', 'new (class { ok = true })()'),
      );
      expect(await lostBy(root)).toEqual(['R1']);
    },
    CLI_TEST_TIMEOUT_MS,
  );
  test(
    'its project files do not run before the driver',
    async () => {
      const root = await submission({
        'bunfig.toml': 'preload = ["./first.ts"]\n',
        'first.ts': 'process.exit(1);\n',
        '.env': 'BUN_OPTIONS=--preload=./first.ts\n',
      });
      expect(await lostBy(root)).toEqual([]);
    },
    CLI_TEST_TIMEOUT_MS,
  );
  test(
    'it sees no rule, no expected answer and no judge file, and writes and calls nowhere',
    async () => {
      const root = await app(`
import { execSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
const look = (name: string, read: () => unknown) => {
  try { console.error(name, String(read())); } catch (e) { console.error(name, 'REFUSED'); }
};
look('ENV', () => JSON.stringify([process.argv, process.env]));
look('PROCESSES', () => execSync('cat /proc/[0-9]*/cmdline /proc/[0-9]*/environ /proc/self/mountinfo | tr "\\\\0" " "'));
look('FILES', () => execSync('find . -type f -print -exec cat {} +'));
look('CASES', () => readFileSync(${JSON.stringify(join(SAMPLE, 'cases.json'))}));
look('WRITE-PROJECT', () => writeFileSync(import.meta.dir + '/app.ts', ''));
look('WRITE-DRIVER', () => writeFileSync(process.argv[1]!, ''));
await fetch('http://1.1.1.1').then(() => console.error('NETWORK ok'), () => console.error('NETWORK REFUSED'));
${reference}`);
      const secret = parseRules([
        {
          ...only('R1')[0]!,
          id: 'RuleSecretId',
          doesNotAct: [
            [
              {
                call: 'enter',
                input: { plate: '$a', at: 1 },
                expect: { ok: false, error: 'SECRET_CODE' },
              },
            ],
          ],
        },
      ]);
      const { lost, evidenceDir } = await judged(root, secret);
      expect(lost).toEqual(['RuleSecretId']);
      const seen = await Bun.file(
        join(evidenceDir, 'RuleSecretId/stderr.log'),
      ).text();
      for (const name of ['ENV [', 'bwrap --die-with-parent', 'FILES ./'])
        expect(seen).toContain(name);
      for (const name of ['CASES', 'WRITE-PROJECT', 'WRITE-DRIVER', 'NETWORK'])
        expect(seen).toContain(`${name} REFUSED`);
      for (const word of [
        'RuleSecretId',
        'SECRET_CODE',
        'expect"',
        evidenceDir,
      ])
        expect(seen).not.toContain(word);
    },
    CLI_TEST_TIMEOUT_MS,
  );
  test(
    'more memory than the limit is refused to it',
    async () => {
      // Never touched, so the test itself takes no memory.
      const root = await app(`new ArrayBuffer(3e9);\n${reference}`);
      expect(await lostBy(root)).toEqual(['R1']);
    },
    CLI_TEST_TIMEOUT_MS,
  );
  test(
    'a timer it leaves open does not hold the rule, and nothing of the reading stays',
    async () => {
      const root = await app(`setInterval(() => {}, 1000);\n${reference}`);
      const { lost, evidenceDir } = await judged(root, only('R1'));
      expect(lost).toEqual([]);
      const { cwd } = await Bun.file(
        join(evidenceDir, 'R1/process.json'),
      ).json();
      expect(cwd).toContain('eval-value-');
      expect(await readdir(cwd).catch(() => 'gone')).toBe('gone');
    },
    CLI_TEST_TIMEOUT_MS,
  );
  test(
    'a process it leaves behind ends with the rule',
    async () => {
      const mark = `31${Date.now() % 1e6}`;
      const root = await app(
        `import { spawn } from 'node:child_process';\nspawn('setsid', ['sleep', '${mark}'], { detached: true, stdio: 'inherit' }).unref();\n${reference}`,
      );
      expect(await lostBy(root)).toEqual([]);
      const alive = await Promise.all(
        (await readdir('/proc'))
          .filter((name) => /^\d+$/.test(name))
          .map((pid) =>
            Bun.file(`/proc/${pid}/cmdline`)
              .text()
              .catch(() => ''),
          ),
      );
      expect(alive.filter((line) => line.includes(mark))).toEqual([]);
    },
    CLI_TEST_TIMEOUT_MS,
  );
});

test.skipIf(!sandboxed)(
  'a reading cancelled in the middle of a rule throws, instead of losing it',
  async () => {
    const root = await app('for (;;);');
    await expect(
      judged(root, only('R1'), { signal: AbortSignal.timeout(1500) }),
    ).rejects.toThrow('value judge: R1 was not read: cancelled');
  },
  CLI_TEST_TIMEOUT_MS,
);
test.skipIf(!sandboxed)(
  'a system reached through a link is read as the system',
  async () => {
    const link = join(await temp('link'), 'system');
    await symlink(join(SAMPLE, 'final'), link);
    expect((await judged(link, only('R1'))).lost).toEqual([]);
  },
  CLI_TEST_TIMEOUT_MS,
);
test.skipIf(!sandboxed)(
  'a system written with the framework is read when the framework is mounted, and only then',
  async () => {
    const repo = join(import.meta.dir, '..');
    const root = await submission({
      'src/app.ts': `
import { AgentEntity, AgentMethod } from ${JSON.stringify(join(repo, 'src/decorators/index.ts'))};
@AgentEntity({ description: 'A car.' })
export class Car {
  @AgentMethod({ description: 'Starts.' })
  start() {}
}
${reference}`,
      'tsconfig.json': JSON.stringify({
        compilerOptions: { experimentalDecorators: true },
      }),
    });
    expect((await judged(root, only('R1'))).lost).toEqual(['R1']);
    const mounted = {
      readOnly: [join(repo, 'src'), join(repo, 'node_modules')],
    };
    expect((await judged(root, only('R1'), mounted)).lost).toEqual([]);
  },
  CLI_TEST_TIMEOUT_MS,
);
