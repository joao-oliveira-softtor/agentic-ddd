import { afterAll, beforeAll, describe, expect, spyOn, test } from 'bun:test';
import {
  cpSync,
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  symlinkSync,
  rmSync,
} from 'node:fs';
import * as fs from 'node:fs';
import * as fsp from 'node:fs/promises';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { CLI_TEST_TIMEOUT_MS } from '../../../test/helpers/timeouts';
import { exerciseRules, runMutant, type MutationRange } from './exercise';
import type { IR } from '../ir';
import * as testRun from './test-run';
import { runTests, type TestCaseResult } from './test-run';

const RULE = `export function double(n: number): number {
  return n * 2;
}
export class Box {
  items: number[] = [];
  add(n: number): void {
    this.items.push(n);
  }
}
`;
const TEST = `import { expect, test } from 'bun:test';
import { Box, double } from './rule';
test('[covers: fn] double', () => expect(double(2)).toBe(4));
test('[covers: vd] add only calls', () => new Box().add(1));
test.skipIf(process.env.AGENTIC_DDD_MUTANT)('[covers: sk] skipped under mutant', () => {});
`;

const LINES: Record<string, number> = {
  '[covers: fn] double': 3,
  '[covers: vd] add only calls': 4,
  '[covers: sk] skipped under mutant': 5,
};
// Made at collection, so `test.skipIf(!linked)` is decided before any test runs.
const root = mkdtempSync(join(tmpdir(), 'agentic-mutant-'));
const link = `${root}-link`;
let linked = true;
try {
  symlinkSync(root, link, 'dir');
} catch {
  linked = false; // e.g. Windows without the privilege
}
beforeAll(async () => {
  await writeFile(
    join(root, 'q.ts'),
    'const Dec = () => (_c: unknown) => {};\n@Dec()\nexport class Q {\n  items = [1, 2];\n  isEmpty(): boolean {\n    return this.items.length === 0;\n  }\n  pop(): void {\n    this.items.pop();\n  }\n}\n',
  );
  await writeFile(
    join(root, 'q.test.ts'),
    "import { test } from 'bun:test';\nimport { Q } from './q';\ntest('q', () => {\n  const q = new Q();\n  while (!q.isEmpty()) q.pop();\n});\n",
  );
  await writeFile(
    join(root, 'slow.test.ts'),
    "import { beforeAll, test } from 'bun:test';\nimport { Q } from './q';\nbeforeAll(() => Bun.sleep(3000));\ntest('slow', () => void Q);\n",
  );
  await writeFile(join(root, 'rule.ts'), RULE);
  // Two rows under one title (one key): only the first fails when `double` is emptied.
  await writeFile(
    join(root, 'each.test.ts'),
    "import { expect, test } from 'bun:test';\nimport { double } from './rule';\ntest.each([[2, 4], [null, null]])('[covers: fn] rows', (n, want) => {\n  if (n === null) return void double(1);\n  expect(double(n)).toBe(want);\n});\n",
  );
  // Under the mutant: leaves a child holding stderr, then never returns.
  await writeFile(
    join(root, 'grand.test.ts'),
    "import { test } from 'bun:test';\nimport { double } from './rule';\ntest('grand', () => {\n  if (double(1) !== undefined) return;\n  Bun.spawn(['sleep', '20'], { stdio: ['ignore', 'inherit', 'inherit'] });\n  while (true);\n});\n",
  );
  await writeFile(
    join(root, 'rule(1).ts'),
    'export function id(n: number): number {\n  return n;\n}\n',
  );
  await writeFile(
    join(root, 'paren.test.ts'),
    "import { expect, test } from 'bun:test';\nimport { id } from './rule(1)';\ntest('paren', () => expect(id(1)).toBe(1));\n",
  );
  await writeFile(
    join(root, 'tight.ts'),
    'export class T {\n  a() { return 1; }b() { return 2; }\n}\n',
  );
  await writeFile(
    join(root, 'tight.test.ts'),
    "import { expect, test } from 'bun:test';\nimport { T } from './tight';\ntest('tight', () => expect(new T().b()).toBe(2));\n",
  );
  await writeFile(join(root, 'other.ts'), 'export const x = { a: 1 };\n');
  await writeFile(join(root, 'rule.test.ts'), TEST);
  await mkdir(join(root, 'sub'));
  await writeFile(join(root, 'sub', 'rule.ts'), RULE);
  await writeFile(
    join(root, 'dup.test.ts'),
    "import { Box } from './sub/rule';\nimport { test } from 'bun:test';\ntest('dup', () => new Box().add(1));\n",
  );
  await writeFile(
    join(root, 'view.tsx'),
    '/** @jsxRuntime classic @jsx h */\nconst h = (_t: string, _p: unknown, ...c: unknown[]) => c;\nexport const log: number[] = [];\nexport const el = () => <b>x</b>;\nexport function side(): void {\n  log.push(1);\n}\n',
  );
  await writeFile(
    join(root, 'view.test.ts'),
    "import { test } from 'bun:test';\nimport { side } from './view';\ntest('view', () => side());\n",
  );
  // `f<f>(1)` is a comparison in JS (false) but a generic call in TS (1): only the js loader keeps it false.
  await writeFile(
    join(root, 'plain.mjs'),
    'const f = (x) => x;\nexport const pick = () => f<f>(1);\nexport const log = [];\nexport function side() {\n  log.push(1);\n}\n',
  );
  await writeFile(
    join(root, 'plain.test.ts'),
    "import { test, expect } from 'bun:test';\nimport { pick, side } from './plain.mjs';\ntest('plain', () => {\n  expect(pick()).toBe(false);\n  side();\n});\n",
  );
});
afterAll(async () => {
  await rm(root, { recursive: true, force: true });
  await rm(link, { force: true });
});

const body = (src: string, after: string): MutationRange => {
  const start = src.indexOf('{', src.indexOf(after));
  let depth = 0;
  for (let i = start; i < src.length; i++) {
    if (src[i] === '{') depth++;
    if (src[i] === '}' && --depth === 0)
      return { file: join(root, 'rule.ts'), start, end: i + 1 };
  }
  throw new Error('unbalanced');
};
const covering = (name: string): TestCaseResult[] => [
  {
    name,
    file: 'rule.test.ts',
    line: LINES[name]!,
    status: 'passed',
    covers: [],
  },
];
const run = (ranges: MutationRange[], names: string[]) =>
  runMutant({
    command: ['bun', 'test'],
    root,
    covering: names.flatMap(covering),
    ranges,
  });

test(
  'mutating a function that returns a value is killed',
  async () => {
    expect(
      await run([body(RULE, 'function double')], ['[covers: fn] double']),
    ).toBe('killed');
  },
  CLI_TEST_TIMEOUT_MS,
);

test(
  'mutating a void method whose test only calls it survives',
  async () => {
    expect(
      await run([body(RULE, 'add(')], ['[covers: vd] add only calls']),
    ).toBe('survived');
  },
  CLI_TEST_TIMEOUT_MS,
);

test(
  'two ranges in one file are both replaced (back to front)',
  async () => {
    // Replaced in the wrong order the second offset lands mid-token: a syntax error, hence killed.
    const ranges = [body(RULE, 'function double'), body(RULE, 'add(')];
    expect(await run(ranges, ['[covers: vd] add only calls'])).toBe('survived');
  },
  CLI_TEST_TIMEOUT_MS,
);

test(
  'two ranges: a test of the first function fails, so the body really was replaced',
  async () => {
    const ranges = [body(RULE, 'function double'), body(RULE, 'add(')];
    expect(await run(ranges, ['[covers: fn] double'])).toBe('killed');
  },
  CLI_TEST_TIMEOUT_MS,
);

test(
  'a range in a file no test imports is not applied',
  async () => {
    const range = { file: join(root, 'other.ts'), start: 17, end: 25 };
    expect(await run([range], ['[covers: vd] add only calls'])).toBe(
      'not-applied',
    );
  },
  CLI_TEST_TIMEOUT_MS,
);

test(
  'a covering case skipped under the mutant, with no failure, is inconclusive',
  async () => {
    const ranges = [body(RULE, 'add(')];
    expect(await run(ranges, ['[covers: sk] skipped under mutant'])).toBe(
      'inconclusive',
    );
  },
  CLI_TEST_TIMEOUT_MS,
);

const other = (file: string, name: string, line: number): TestCaseResult[] => [
  { name, file, line, status: 'passed', covers: [] },
];
const rangeIn = (file: string, after: string): MutationRange => {
  const src = readFileSync(join(root, file), 'utf8');
  const start = src.indexOf('{', src.indexOf(after));
  let depth = 0;
  for (let i = start; i < src.length; i++) {
    if (src[i] === '{') depth++;
    if (src[i] === '}' && --depth === 0)
      return { file: join(root, file), start, end: i + 1 };
  }
  throw new Error('unbalanced');
};
const mutate = (
  covering: TestCaseResult[],
  ranges: MutationRange[],
  extra: Partial<Parameters<typeof runMutant>[0]> = {},
) => runMutant({ command: ['bun', 'test'], root, covering, ranges, ...extra });

test(
  'a file with the same name as the target is left alone and writes no marker',
  async () => {
    expect(
      await mutate(other('dup.test.ts', 'dup', 3), [body(RULE, 'add(')]),
    ).toBe('not-applied');
  },
  CLI_TEST_TIMEOUT_MS,
);

test(
  'a .tsx target is mutated with the tsx loader',
  async () => {
    expect(
      await mutate(other('view.test.ts', 'view', 3), [
        rangeIn('view.tsx', 'function side'),
      ]),
    ).toBe('survived');
  },
  CLI_TEST_TIMEOUT_MS,
);

test(
  'a .mjs target is mutated with the js loader',
  async () => {
    expect(
      await mutate(other('plain.test.ts', 'plain', 3), [
        rangeIn('plain.mjs', 'function side'),
      ]),
    ).toBe('survived');
  },
  CLI_TEST_TIMEOUT_MS,
);

test.skipIf(!linked)(
  'ranges given through a symbolic link to the project are found',
  async () => {
    const file = join(link, 'rule.ts');
    expect(
      await mutate(covering('[covers: fn] double'), [
        { ...body(RULE, 'function double'), file },
      ]),
    ).toBe('killed');
    expect(
      await mutate(covering('[covers: vd] add only calls'), [
        { ...body(RULE, 'add('), file },
      ]),
    ).toBe('survived');
  },
  CLI_TEST_TIMEOUT_MS,
);

test(
  'only a direct `bun test` is mutated: other commands are unsupported, and nothing is spawned',
  async () => {
    const ranges = [body(RULE, 'function double')];
    const c = covering('[covers: fn] double');
    expect(await mutate(c, ranges, { command: ['bun', 'run', 'test'] })).toBe(
      'unsupported',
    );
    expect(
      await mutate(c, ranges, { command: ['no-such-binary-274', 'x'] }),
    ).toBe('unsupported');
  },
  CLI_TEST_TIMEOUT_MS,
);

test(
  'a mutant whose covering test never finishes is a timeout, not a kill',
  async () => {
    const started = Date.now();
    const ranges = [rangeIn('q.ts', 'isEmpty'), rangeIn('q.ts', 'pop')];
    expect(
      await mutate(other('q.test.ts', 'q', 3), ranges, { timeoutMs: 5000 }),
    ).toBe('timeout');
    expect(Date.now() - started).toBeLessThan(15_000);
  },
  CLI_TEST_TIMEOUT_MS,
);

const qIr = {
  entities: [
    {
      source: 'q.ts:2',
      methods: [{ id: 'method:Q.isEmpty', name: 'isEmpty', static: false }],
      invariants: [],
    },
  ],
  useCases: [],
} as unknown as IR;
const exerciseQ = async (file: string, budgetMs?: number) => {
  const tests = await runTests(['bun', 'test', `./${file}`], root);
  const outcomes = await exerciseRules({
    ir: qIr,
    root,
    command: ['bun', 'test'],
    ids: ['method:Q.isEmpty'],
    tests: {
      ...tests,
      cases: tests.cases.map((c) => ({ ...c, covers: ['method:Q.isEmpty'] })),
    },
    budgetMs,
  });
  return outcomes.get('method:Q.isEmpty');
};

test('exerciseRules gives an infinite-loop mutant the budget as its deadline: a timeout, not ten minutes', async () => {
  const started = Date.now();
  expect(await exerciseQ('q.test.ts', 3000)).toBe('timeout');
  expect(Date.now() - started).toBeLessThan(15_000);
}, 30_000);

test(
  'a slow beforeAll in the covering file within the budget is not a kill',
  async () => {
    expect(await exerciseQ('slow.test.ts')).toBe('survived');
  },
  CLI_TEST_TIMEOUT_MS,
);

test(
  'two rules: the first consumes the budget, the second is not run and is budget',
  async () => {
    const tests = await runTests(['bun', 'test', './q.test.ts'], root);
    const two = {
      entities: [
        {
          source: 'q.ts:2',
          methods: [
            { id: 'method:Q.isEmpty', name: 'isEmpty', static: false },
            { id: 'method:Q.pop', name: 'pop', static: false },
          ],
          invariants: [],
        },
      ],
      useCases: [],
    } as unknown as IR;
    const ids = ['method:Q.isEmpty', 'method:Q.pop'];
    const outcomes = await exerciseRules({
      ir: two,
      root,
      command: ['bun', 'test'],
      ids,
      tests: {
        ...tests,
        cases: tests.cases.map((c) => ({ ...c, covers: ids })),
      },
      budgetMs: 2000,
    });
    expect([...outcomes]).toEqual([
      ['method:Q.isEmpty', 'timeout'],
      ['method:Q.pop', 'budget'],
    ]);
  },
  CLI_TEST_TIMEOUT_MS,
);

describe('a covering test that never loads the rule is no proof of anything', () => {
  const dir2 = mkdtempSync(join(tmpdir(), 'agentic-mutant-r5-'));
  afterAll(() => rm(dir2, { recursive: true, force: true }));
  const SRC = 'export function double(n: number) {\n  return n * 2;\n}\n';
  const HEAD =
    "import { test, expect } from 'bun:test';\nimport { double } from './rule';\n";
  const via = async (other: string, extra: Record<string, unknown> = {}) => {
    await writeFile(join(dir2, 'rule.ts'), SRC);
    await writeFile(
      join(dir2, 'x.test.ts'),
      `${HEAD}test('covers', () => expect(true).toBe(true));\ntest('other', () => {\n  ${other}\n});\n`,
    );
    return runMutant({
      command: ['bun', 'test'],
      root: dir2,
      covering: [
        {
          name: 'covers',
          file: 'x.test.ts',
          line: 3,
          status: 'passed',
          covers: [],
        },
      ],
      ranges: [
        {
          file: join(dir2, 'rule.ts'),
          start: SRC.indexOf('{'),
          end: SRC.lastIndexOf('}') + 1,
        },
      ],
      timeoutMs: 3000,
      ...extra,
    });
  };
  test(
    'a non-covering test that would loop under the mutant is not run: it cannot stop the check',
    async () => {
      expect(await via('if (double(1) === undefined) while (true);')).toBe(
        'survived',
      );
    },
    CLI_TEST_TIMEOUT_MS,
  );

  test(
    'a non-covering test that would kill the process under the mutant is not run: never killed',
    async () => {
      expect(await via('if (double(1) === undefined) process.exit(3);')).toBe(
        'survived',
      );
    },
    CLI_TEST_TIMEOUT_MS,
  );
});

test('a --preload ./setup.ts command cannot be narrowed: not-narrowed, and no mutant is run', async () => {
  const c = covering('[covers: fn] double');
  const ranges = [body(RULE, 'function double')];
  expect(
    await mutate(c, ranges, {
      command: ['bun', 'test', '--preload', './does-not-exist.ts'],
    }),
  ).toBe('not-narrowed');
});

test('covering tests outside the paths of the command: not-narrowed', async () => {
  const c = covering('[covers: fn] double');
  const ranges = [body(RULE, 'function double')];
  expect(await mutate(c, ranges, { command: ['bun', 'test', './sub'] })).toBe(
    'not-narrowed',
  );
});

test(
  'test.each rows under one key: a row failing under the mutant kills it even if another row passes',
  async () => {
    const base = await runTests(['bun', 'test', './each.test.ts'], root);
    const rows = base.cases.filter((c) => c.name.includes('rows'));
    expect(rows).toHaveLength(2);
    expect(await mutate(rows, [body(RULE, 'function double')])).toBe('killed');
  },
  CLI_TEST_TIMEOUT_MS,
);

test(
  'a run killed at the deadline does not wait for a child that holds stderr',
  async () => {
    const started = Date.now();
    expect(
      await mutate(
        other('grand.test.ts', 'grand', 3),
        [body(RULE, 'function double')],
        { timeoutMs: 3000 },
      ),
    ).toBe('timeout');
    expect(Date.now() - started).toBeLessThan(10_000);
  },
  CLI_TEST_TIMEOUT_MS,
);

test(
  'runMutant applies to a file whose name has regex characters',
  async () => {
    expect(
      await mutate(other('paren.test.ts', 'paren', 3), [
        rangeIn('rule(1).ts', 'function id'),
      ]),
    ).toBe('killed');
  },
  CLI_TEST_TIMEOUT_MS,
);

test(
  'the mutant keeps the code right after the body',
  async () => {
    expect(
      await mutate(other('tight.test.ts', 'tight', 3), [
        rangeIn('tight.ts', 'a()'),
      ]),
    ).toBe('survived');
  },
  CLI_TEST_TIMEOUT_MS,
);

describe('a non-zero exit that is not the mutant', () => {
  const dir = mkdtempSync(join(tmpdir(), 'agentic-mutant-exit-'));
  afterAll(() => rm(dir, { recursive: true, force: true }));
  const rangeOf = (file: string) => {
    const src = readFileSync(join(dir, file), 'utf8');
    const start = src.indexOf('{', src.indexOf('double'));
    return { file: join(dir, file), start, end: src.lastIndexOf('}') + 1 };
  };
  const via = (test: string, extra: Record<string, string> = {}) =>
    Promise.all([
      writeFile(
        join(dir, 'rule.ts'),
        'export function double(n: number) {\n  return n * 2;\n}\n',
      ),
      writeFile(join(dir, 'x.test.ts'), test),
      ...Object.entries(extra).map(([f, c]) => writeFile(join(dir, f), c)),
    ]).then(() =>
      runMutant({
        command: ['bun', 'test'],
        root: dir,
        covering: [
          {
            name: 'covers only',
            file: 'x.test.ts',
            line: 3,
            status: 'passed',
            covers: [],
          },
        ],
        ranges: [rangeOf('rule.ts')],
      }),
    );
  const HEAD =
    "import { afterAll, test } from 'bun:test';\nimport { double } from './rule';\n";

  test(
    'a threshold or a preload that fails the run does not kill a mutant that no test notices',
    async () => {
      expect(
        await via(HEAD + "test('covers only', () => void double(1));\n", {
          'bunfig.toml': '[test]\npreload = ["./exit1.ts"]\n',
          'exit1.ts':
            "import { afterAll } from 'bun:test';\nafterAll(() => {\n  process.exitCode = 1;\n});\n",
        }),
      ).toBe('survived');
    },
    CLI_TEST_TIMEOUT_MS,
  );

  test(
    'an unhandled error between tests under the mutant is a crash, not a kill',
    async () => {
      await rm(join(dir, 'bunfig.toml'), { force: true });
      expect(
        await via(
          HEAD +
            "test('covers only', () => {\n  hit = double(1) === undefined;\n});\nlet hit = false;\nafterAll(async () => {\n  if (hit) setTimeout(() => { throw new Error('late'); }, 0);\n  await new Promise((r) => setTimeout(r, 100));\n});\n",
        ),
      ).toBe('crashed');
    },
    CLI_TEST_TIMEOUT_MS,
  );
});

describe('the control run: a kill needs the covering tests to pass alone, unmutated', () => {
  const dir3 = mkdtempSync(join(tmpdir(), 'agentic-mutant-w3-'));
  afterAll(() => rm(dir3, { recursive: true, force: true }));
  const SRC = 'export class T {\n  f() {\n    return 1;\n  }\n}\n';
  const range = {
    file: join(dir3, 'target.ts'),
    start: SRC.indexOf('{\n    return'),
    end: SRC.indexOf('}') + 1,
  };
  const keyed = (name: string, line: number): TestCaseResult => ({
    name,
    file: 'b.test.ts',
    line,
    status: 'passed',
    covers: [],
  });
  const setup = async (asserts: string) => {
    await writeFile(join(dir3, 'target.ts'), SRC);
    await writeFile(
      join(dir3, 'a.test.ts'),
      "import { test } from 'bun:test';\ntest('setup', () => { (globalThis as any).ready = true; });\n",
    );
    await writeFile(
      join(dir3, 'b.test.ts'),
      `import { expect, test } from 'bun:test';\nimport { T } from './target';\ntest('covers', () => {\n  ${asserts}\n});\n`,
    );
    // The line of `test(` in b.test.ts is 3.
    return runMutant({
      command: ['bun', 'test'],
      root: dir3,
      covering: [keyed('covers', 3)],
      ranges: [range],
    });
  };
  test(
    'a covering test that fails only when its file runs alone is inconclusive, not killed',
    async () => {
      expect(
        await setup(
          'new T().f();\n  expect((globalThis as any).ready).toBe(true);',
        ),
      ).toBe('inconclusive');
    },
    CLI_TEST_TIMEOUT_MS,
  );
  test(
    'a real kill stays killed: the control passes',
    async () => {
      expect(await setup('expect(new T().f()).toBe(1);')).toBe('killed');
    },
    CLI_TEST_TIMEOUT_MS,
  );
  test(
    'two rules with the same covering file: one control run',
    async () => {
      await setup('expect(new T().f()).toBe(1);');
      const key = (id: string) => ({ ...keyed('covers', 3), covers: [id] });
      const IR2 = {
        entities: [
          {
            source: 'target.ts:1',
            methods: [
              { id: 'method:T.f', name: 'f', static: false },
              { id: 'method:T.g', name: 'f', static: false },
            ],
            invariants: [],
          },
        ],
        useCases: [],
      } as unknown as IR;
      await writeFile(
        join(dir3, 'target.ts'),
        `const Dec = () => (_c: unknown) => {};\n@Dec()\n${SRC}`,
      );
      const spy = spyOn(testRun, 'runTests');
      try {
        const out = await exerciseRules({
          ir: {
            ...IR2,
            entities: [{ ...IR2.entities[0]!, source: 'target.ts:2' }],
          } as unknown as IR,
          root: dir3,
          command: ['bun', 'test'],
          ids: ['method:T.f', 'method:T.g'],
          tests: {
            exitCode: 0,
            cases: [
              key('method:T.f'),
              { ...key('method:T.g'), name: 'covers' },
            ],
          },
        });
        expect([...out.values()]).toEqual(['killed', 'killed']);
        // two mutant runs + one shared control
        expect(spy).toHaveBeenCalledTimes(3);
      } finally {
        spy.mockRestore();
      }
    },
    CLI_TEST_TIMEOUT_MS,
  );
});

test(
  'the mutant and control runs write no project file: -u, --update-snapshots and --coverage* are dropped',
  async () => {
    const dir4 = mkdtempSync(join(tmpdir(), 'agentic-mutant-flags-'));
    try {
      await writeFile(
        join(dir4, 'r.ts'),
        'export const f = () => {\n  return 1;\n};\n',
      );
      await writeFile(
        join(dir4, 'r.test.ts'),
        "import { expect, test } from 'bun:test';\nimport { f } from './r';\ntest('t', () => expect(f()).toBe(1));\n",
      );
      const src = 'export const f = () => {\n  return 1;\n};\n';
      await runMutant({
        command: [
          'bun',
          'test',
          '-u',
          '--update-snapshots',
          '--coverage',
          '--coverage-reporter=lcov',
          `--coverage-dir=${join(dir4, 'cov')}`,
          './r.test.ts',
        ],
        root: dir4,
        covering: [
          {
            name: 't',
            file: 'r.test.ts',
            line: 3,
            status: 'passed',
            covers: [],
          },
        ],
        ranges: [
          {
            file: join(dir4, 'r.ts'),
            start: src.indexOf('{'),
            end: src.lastIndexOf('}') + 1,
          },
        ],
      });
      expect(existsSync(join(dir4, 'cov'))).toBe(false);
    } finally {
      await rm(dir4, { recursive: true, force: true });
    }
  },
  CLI_TEST_TIMEOUT_MS,
);

describe('the mutant and control runs execute only the covering tests, picked by name', () => {
  const dir5 = mkdtempSync(join(tmpdir(), 'agentic-mutant-w4-'));
  afterAll(() => rm(dir5, { recursive: true, force: true }));
  const SRC = 'export function double(n: number) {\n  return n * 2;\n}\n';
  const HEAD =
    "import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test';\nimport { appendFileSync } from 'node:fs';\nimport { double } from './rule';\nconst ran = (n: string) => appendFileSync(`${import.meta.dir}/ran.log`, `${n}\\n`);\n";
  const KILLS = 'ran(NAME); expect(double(2)).toBe(4);';
  const kills = (name: string) => KILLS.replace('NAME', JSON.stringify(name));
  const named =
    (...names: string[]) =>
    (c: TestCaseResult) =>
      names.includes(c.name);
  const logs = (name: string) => `ran(${JSON.stringify(name)});`;
  // Runs `body` as x.test.ts; `covering` are the names of the covering cases. Returns the outcome and the names the mutant and control runs executed.
  const scenario = async (
    body: string,
    covering: (c: TestCaseResult) => boolean,
    command: string[] = ['bun', 'test'],
  ) => {
    await writeFile(join(dir5, 'rule.ts'), SRC);
    await writeFile(join(dir5, 'x.test.ts'), HEAD + body);
    const base = await runTests(['bun', 'test'], dir5);
    await rm(join(dir5, 'ran.log'), { force: true });
    const outcome = await runMutant({
      command,
      root: dir5,
      covering: base.cases.filter(covering),
      ranges: [
        {
          file: join(dir5, 'rule.ts'),
          start: SRC.indexOf('{'),
          end: SRC.lastIndexOf('}') + 1,
        },
      ],
      timeoutMs: 10_000,
    });
    const log = await Bun.file(join(dir5, 'ran.log'))
      .text()
      .catch(() => '');
    return { outcome, ran: new Set(log.split('\n').filter(Boolean)) };
  };

  test(
    'R8: a non-covering test that schedules an error with the rule result cannot blame the covering test',
    async () => {
      const { outcome } = await scenario(
        "test('other', () => {\n  const r = double(1);\n  setTimeout(() => { (r as number).toFixed(); }, 20);\n});\ntest('covers', async () => {\n  await Bun.sleep(100);\n  expect(true).toBe(true);\n});\n",
        named('covers'),
      );
      expect(outcome).toBe('survived');
    },
    CLI_TEST_TIMEOUT_MS,
  );

  test(
    'a name with every regex metacharacter is matched exactly, and its look-alike does not run',
    async () => {
      const name = 'f(1) [a] . * + ? $ | \\ ^ {2}';
      const { outcome, ran } = await scenario(
        `test(${JSON.stringify(name)}, () => { ${kills(name)} });\ntest('f1 a  ', () => { ${logs('look-alike')} });\n`,
        named(name),
      );
      expect([outcome, [...ran]]).toEqual(['killed', [name]]);
    },
    CLI_TEST_TIMEOUT_MS,
  );

  test(
    'a covering test inside nested describes is selected, and the others of the file stay out',
    async () => {
      const { outcome, ran } = await scenario(
        `test('top', () => { ${logs('top')} });\ndescribe('outer', () => {\n  describe('inner', () => {\n    test('deep', () => { ${kills('deep')} });\n  });\n});\ndescribe('other', () => {\n  test('deep', () => { ${logs('other deep')} });\n});\n`,
        (c) =>
          c.name === 'deep' &&
          testRun.scopeOf(c).labels.join('/') === 'outer/inner',
      );
      // The body of `describe('other')` ran, so the kill is not trusted; its tests did not.
      expect([outcome, [...ran]]).toEqual(['not-narrowed', ['deep']]);
    },
    CLI_TEST_TIMEOUT_MS,
  );

  test(
    'the same own name in two describes: only the covering one runs',
    async () => {
      const { outcome, ran } = await scenario(
        `describe('A', () => {\n  test('same', () => { ${kills('A same')} });\n});\ndescribe('B', () => {\n  test('same', () => { ${logs('B same')} });\n});\n`,
        (c) => c.name === 'same' && testRun.scopeOf(c).labels[0] === 'A',
      );
      expect([outcome, [...ran]]).toEqual(['not-narrowed', ['A same']]);
    },
    CLI_TEST_TIMEOUT_MS,
  );

  test(
    'a covering name that is a prefix of another test name: the other does not run',
    async () => {
      const { outcome, ran } = await scenario(
        `test('top', () => { ${kills('top')} });\ntest('top longer', () => { ${logs('top longer')} });\ntest('longer top', () => { ${logs('longer top')} });\n`,
        named('top'),
      );
      expect([outcome, [...ran]]).toEqual(['killed', ['top']]);
    },
    CLI_TEST_TIMEOUT_MS,
  );

  test(
    'two tests with the same full name, one covering: not-narrowed, never killed',
    async () => {
      const { outcome } = await scenario(
        `test('dup', () => { expect(double(2)).toBe(4); });\ntest('dup', () => { expect(true).toBe(true); });\n`,
        (c) => c.name === 'dup' && c.line === 5,
      );
      expect(outcome).toBe('not-narrowed');
    },
    CLI_TEST_TIMEOUT_MS,
  );

  test(
    'one test that covers several ids: every rule is checked, with the test picked by its full name',
    async () => {
      await writeFile(
        join(dir5, 'two.ts'),
        'const Dec = () => (_c: unknown) => {};\n@Dec()\nexport class T {\n  f() {\n    return 1;\n  }\n  g() {\n    return 2;\n  }\n}\n',
      );
      await writeFile(
        join(dir5, 'two.test.ts'),
        HEAD.replace("'./rule'", "'./two'").replace('{ double }', '{ T }') +
          "test('[covers: method:T.f, method:T.g] both', () => {\n  expect([new T().f(), new T().g()]).toEqual([1, 2]);\n});\ntest('unrelated', () => { ran('unrelated'); });\n",
      );
      const tests = await runTests(['bun', 'test'], dir5);
      await rm(join(dir5, 'ran.log'), { force: true });
      const method = (id: string, name: string) => ({
        id,
        name,
        static: false,
      });
      const out = await exerciseRules({
        ir: {
          entities: [
            {
              source: 'two.ts:2',
              methods: [method('method:T.f', 'f'), method('method:T.g', 'g')],
              invariants: [],
            },
          ],
          useCases: [],
        } as unknown as IR,
        root: dir5,
        command: ['bun', 'test', './two.test.ts'],
        ids: ['method:T.f', 'method:T.g'],
        tests: {
          ...tests,
          cases: tests.cases.filter((c) => c.file === 'two.test.ts'),
        },
      });
      expect([...out]).toEqual([
        ['method:T.f', 'killed'],
        ['method:T.g', 'killed'],
      ]);
      expect(await Bun.file(join(dir5, 'ran.log')).exists()).toBe(false);
    },
    CLI_TEST_TIMEOUT_MS,
  );

  test(
    'two rules in one file, each with its own covering test: each control run is narrowed to its own tests',
    async () => {
      await writeFile(
        join(dir5, 'pair.ts'),
        'const Dec = () => (_c: unknown) => {};\n@Dec()\nexport class P {\n  f() {\n    return 1;\n  }\n  g() {\n    return 2;\n  }\n}\n',
      );
      await writeFile(
        join(dir5, 'pair.test.ts'),
        HEAD.replace("'./rule'", "'./pair'").replace('{ double }', '{ P }') +
          "test('[covers: method:P.f] f', () => expect(new P().f()).toBe(1));\ntest('[covers: method:P.g] g', () => expect(new P().g()).toBe(2));\n",
      );
      const tests = await runTests(['bun', 'test'], dir5);
      const method = (id: string, name: string) => ({
        id,
        name,
        static: false,
      });
      const out = await exerciseRules({
        ir: {
          entities: [
            {
              source: 'pair.ts:2',
              methods: [method('method:P.f', 'f'), method('method:P.g', 'g')],
              invariants: [],
            },
          ],
          useCases: [],
        } as unknown as IR,
        root: dir5,
        command: ['bun', 'test', './pair.test.ts'],
        ids: ['method:P.f', 'method:P.g'],
        tests: {
          ...tests,
          cases: tests.cases.filter((c) => c.file === 'pair.test.ts'),
        },
      });
      expect([...out]).toEqual([
        ['method:P.f', 'killed'],
        ['method:P.g', 'killed'],
      ]);
    },
    CLI_TEST_TIMEOUT_MS,
  );

  test(
    'a verify.test that already has -t or --test-name-pattern is not narrowed further',
    async () => {
      for (const flag of [['-t', 'covers'], ['--test-name-pattern=covers']]) {
        const { outcome, ran } = await scenario(
          `test('covers', () => { ${kills('covers')} });\n`,
          named('covers'),
          ['bun', 'test', ...flag],
        );
        expect([outcome, ran.size]).toEqual(['not-narrowed', 0]);
      }
    },
    CLI_TEST_TIMEOUT_MS,
  );

  test(
    'a hook of a describe with no covering test does not run; a hook of the covering test is its setup and still counts',
    async () => {
      const { outcome, ran } = await scenario(
        `test('covers', () => { ${kills('covers')} });\ndescribe('other', () => {\n  beforeAll(() => { ${logs('other hook')} });\n  test('nothing', () => {});\n});\n`,
        named('covers'),
      );
      expect([outcome, ran.has('other hook')]).toEqual(['not-narrowed', false]);
      // A file-level hook applies to the covering test: if its setup calls the rule and schedules an error, that is the test's own setup using the rule.
      const hooked = await scenario(
        "beforeEach(() => {\n  const r = double(1);\n  setTimeout(() => { (r as number).toFixed(); }, 20);\n});\ntest('covers', async () => {\n  await Bun.sleep(100);\n  expect(true).toBe(true);\n});\n",
        named('covers'),
      );
      expect(hooked.outcome).toBe('killed');
    },
    CLI_TEST_TIMEOUT_MS,
  );
});

describe('whatever else was loaded or ran is not the covering test: not-narrowed, never killed', () => {
  const dir6 = mkdtempSync(join(tmpdir(), 'agentic-mutant-w5-'));
  afterAll(() => rm(dir6, { recursive: true, force: true }));
  const SRC = 'export function double(n: number) {\n  return n * 2;\n}\n';
  const HEAD =
    "import { describe, expect, test } from 'bun:test';\nimport { double } from './rule';\n";
  // An error scheduled with the rule's result: it fires inside whichever test is running 20 ms later.
  const LATER =
    'const r = double(1);\nsetTimeout(() => { (r as number).toFixed(); }, 20);\n';
  const SLOW =
    "test('covers', async () => {\n  double(1);\n  await Bun.sleep(100);\n  expect(true).toBe(true);\n});\n";
  const KILLS = "test('covers', () => { expect(double(2)).toBe(4); });\n";
  // Runs x.test.ts (and `extra`, other files of the project); `covers` is the covering case.
  const scenario = async (
    body: string,
    extra: Record<string, string> = {},
    command: string[] = ['bun', 'test'],
  ) => {
    await rm(dir6, { recursive: true, force: true });
    await mkdir(dir6);
    await writeFile(join(dir6, 'rule.ts'), SRC);
    await writeFile(join(dir6, 'x.test.ts'), HEAD + body);
    for (const [name, text] of Object.entries(extra))
      await writeFile(join(dir6, name), HEAD + text);
    const base = await runTests(['bun', 'test', './x.test.ts'], dir6);
    return runMutant({
      command,
      root: dir6,
      covering: base.cases.filter((c) => c.name === 'covers'),
      ranges: [
        {
          file: join(dir6, 'rule.ts'),
          start: SRC.indexOf('{'),
          end: SRC.lastIndexOf('}') + 1,
        },
      ],
      timeoutMs: 10_000,
    });
  };

  test(
    'R9: an error scheduled in the body of a describe with no covering test cannot blame the covering test',
    async () => {
      expect(
        await scenario(
          `describe('other', () => {\n${LATER}  test('nothing', () => {});\n});\n${SLOW}`,
        ),
      ).toBe('not-narrowed');
    },
    CLI_TEST_TIMEOUT_MS,
  );

  test(
    'F4: a bare word that loads another test file, whose module code breaks the covering test only with the rule emptied, is not-narrowed',
    async () => {
      expect(
        await scenario(
          SLOW,
          { 'other.test.ts': `${LATER}test('nothing', () => {});\n` },
          ['bun', 'test', 'other'],
        ),
      ).toBe('not-narrowed');
    },
    CLI_TEST_TIMEOUT_MS,
  );

  test(
    'F4: a flag value in the space form (`--coverage-dir out`) is a bare word: not-narrowed',
    async () => {
      expect(
        await scenario(KILLS, {}, ['bun', 'test', '--coverage-dir', 'out']),
      ).toBe('not-narrowed');
    },
    CLI_TEST_TIMEOUT_MS,
  );

  test(
    'a bare word that is an existing path (`x.test.ts`) is still a text filter for Bun: not-narrowed',
    async () => {
      expect(await scenario(KILLS, {}, ['bun', 'test', 'x.test.ts'])).toBe(
        'not-narrowed',
      );
    },
    CLI_TEST_TIMEOUT_MS,
  );

  test(
    'a command line over the Windows limit, with a small name pattern, is not-narrowed',
    async () => {
      expect(
        await scenario(KILLS, {}, [
          'bun',
          'test',
          `--env-file=./${'a'.repeat(31_000)}`,
          './x.test.ts',
        ]),
      ).toBe('not-narrowed');
    },
    CLI_TEST_TIMEOUT_MS,
  );

  test(
    'a bundled short flag (`-uu`) is not-narrowed',
    async () => {
      expect(await scenario(KILLS, {}, ['bun', 'test', '-uu'])).toBe(
        'not-narrowed',
      );
    },
    CLI_TEST_TIMEOUT_MS,
  );

  test(
    'a non-covering top-level test of the covering file does not stop a real kill',
    async () => {
      expect(await scenario(`test('top', () => {});\n${KILLS}`)).toBe('killed');
    },
    CLI_TEST_TIMEOUT_MS,
  );

  test(
    'a non-covering test in a describe that also holds the covering test does not stop a real kill',
    async () => {
      expect(
        await scenario(
          `describe('d', () => {\n  test('sibling', () => {});\n  ${KILLS}});\n`,
        ),
      ).toBe('killed');
    },
    CLI_TEST_TIMEOUT_MS,
  );

  test(
    'a describe label with " > " gives no false warning',
    async () => {
      expect(await scenario(`describe('a > b', () => {\n  ${KILLS}});\n`)).toBe(
        'killed',
      );
    },
    CLI_TEST_TIMEOUT_MS,
  );
});

describe('the check never writes a project file', () => {
  const dir7 = mkdtempSync(join(tmpdir(), 'agentic-mutant-w5w-'));
  afterAll(() => rm(dir7, { recursive: true, force: true }));
  const SRC = 'export function double(n: number) {\n  return n * 2;\n}\n';
  // A snapshot with a key the .snap file lacks, and an inline snapshot with no argument: a plain run writes both.
  const TEST =
    "import { expect, test } from 'bun:test';\nimport { double } from './rule';\ntest('snap', () => { expect({ n: double(1) }).toMatchSnapshot(); });\ntest('inline', () => { expect({ n: double(1) }).toMatchInlineSnapshot(); });\n";
  const SNAP =
    '// Bun Snapshot v1, https://bun.sh/docs/test/snapshots\n\nexports[`other 1`] = `1`;\n';
  const hashes = (dir: string): Record<string, string> =>
    Object.fromEntries(
      readdirSync(dir, { recursive: true, withFileTypes: true })
        .filter((e) => e.isFile())
        .map((e) => {
          const file = join(e.parentPath, e.name);
          return [
            file.slice(dir.length),
            new Bun.CryptoHasher('sha256')
              .update(readFileSync(file))
              .digest('hex'),
          ];
        }),
    );
  const fixture = async (bunfig = '[test]\ncoverageReporter = ["lcov"]\n') => {
    await rm(dir7, { recursive: true, force: true });
    await mkdir(join(dir7, '__snapshots__'), { recursive: true });
    await writeFile(join(dir7, 'rule.ts'), SRC);
    await writeFile(join(dir7, 'x.test.ts'), TEST);
    await writeFile(join(dir7, '__snapshots__', 'x.test.ts.snap'), SNAP);
    await writeFile(join(dir7, 'bunfig.toml'), bunfig);
    // The covering cases come from a base run on a copy: the base run is the one allowed to write.
    const copy = `${dir7}-copy`;
    cpSync(dir7, copy, { recursive: true });
    try {
      return (await runTests(['bun', 'test', './x.test.ts'], copy)).cases;
    } finally {
      await rm(copy, { recursive: true, force: true });
    }
  };

  const RANGES = [
    {
      file: join(dir7, 'rule.ts'),
      start: SRC.indexOf('{'),
      end: SRC.lastIndexOf('}') + 1,
    },
  ];

  // Bun lets a bunfig `coverage = true` and its `coverageDir` win over the command line, so no flag stops the write: the rule is not checked.
  test(
    'a bunfig that turns coverage on is not checked, and nothing is written',
    async () => {
      const covering = await fixture(
        '[test]\ncoverage = true\ncoverageReporter = ["lcov"]\ncoverageDir = "cov"\n',
      );
      const before = hashes(dir7);
      expect(
        await runMutant({
          command: ['bun', 'test', './x.test.ts'],
          root: dir7,
          covering,
          ranges: RANGES,
          timeoutMs: 10_000,
        }),
      ).toBe('not-narrowed');
      expect(hashes(dir7)).toEqual(before);
    },
    CLI_TEST_TIMEOUT_MS,
  );

  test.each([
    [['--coverage']],
    [['--coverage-dir=out', '--coverage-reporter=lcov']],
    [['-u']],
    [['--update-snapshots']],
    [['--update-timings', '--timings=t.json']],
    [['-uu']],
    [['--coverage-dir', 'out']],
    [[]],
  ])(
    'bun test ./x.test.ts %j leaves every file of the project as it was',
    async (flags) => {
      const covering = await fixture();
      const before = hashes(dir7);
      await runMutant({
        command: ['bun', 'test', './x.test.ts', ...flags],
        root: dir7,
        covering,
        ranges: RANGES,
        timeoutMs: 10_000,
      });
      expect(hashes(dir7)).toEqual(before);
    },
    CLI_TEST_TIMEOUT_MS,
  );

  // A config file or a working directory the command points at can switch coverage on where the check does not look.
  test.each([
    [['--config=./cov.toml']],
    [['-c=./cov.toml']],
    [['--cwd=./sub']],
  ])(
    'bun test %j is not narrowed, and nothing is written',
    async (flags) => {
      const covering = await fixture();
      const cov =
        '[test]\ncoverage = true\ncoverageReporter = ["lcov"]\ncoverageDir = "cov"\n';
      await writeFile(join(dir7, 'cov.toml'), cov);
      await mkdir(join(dir7, 'sub'), { recursive: true });
      await writeFile(join(dir7, 'sub', 'bunfig.toml'), cov);
      await writeFile(join(dir7, 'sub', 'rule.ts'), SRC);
      await writeFile(join(dir7, 'sub', 'x.test.ts'), TEST);
      const before = hashes(dir7);
      expect(
        await runMutant({
          command: ['bun', 'test', ...flags, './x.test.ts'],
          root: dir7,
          covering,
          ranges: RANGES,
          timeoutMs: 10_000,
        }),
      ).toBe('not-narrowed');
      expect(hashes(dir7)).toEqual(before);
    },
    CLI_TEST_TIMEOUT_MS,
  );

  // A covering test that reaches `toMatchSnapshot()` only with the rule emptied: the base run never made the .snap, the mutant run would.
  describe('a snapshot reached only by the mutant', () => {
    const REACHED =
      "import { test, expect } from 'bun:test';\nimport { double } from './rule';\ntest('[covers: fn] cov', () => { if (double(1) === undefined) expect('mutant-only').toMatchSnapshot(); expect(1).toBe(1); });\n";
    const snapFixture = async (before?: (snapDir: string) => Promise<void>) => {
      await rm(dir7, { recursive: true, force: true });
      await mkdir(dir7, { recursive: true });
      await writeFile(join(dir7, 'rule.ts'), SRC);
      await writeFile(join(dir7, 'x.test.ts'), REACHED);
      await before?.(join(dir7, '__snapshots__'));
      const copy = `${dir7}-copy`;
      cpSync(dir7, copy, { recursive: true });
      try {
        return (await runTests(['bun', 'test', './x.test.ts'], copy)).cases;
      } finally {
        await rm(copy, { recursive: true, force: true });
      }
    };
    const mutate = async (covering: TestCaseResult[]) =>
      runMutant({
        command: ['bun', 'test', './x.test.ts'],
        root: dir7,
        covering,
        ranges: RANGES,
        timeoutMs: 10_000,
      });

    test(
      'leaves no .snap and no __snapshots__ folder behind',
      async () => {
        const covering = await snapFixture();
        const before = hashes(dir7);
        await mutate(covering);
        expect(hashes(dir7)).toEqual(before);
        expect(existsSync(join(dir7, '__snapshots__'))).toBe(false);
      },
      CLI_TEST_TIMEOUT_MS,
    );

    test(
      'keeps a folder that was already there, and removes only the .snap it made',
      async () => {
        const covering = await snapFixture((d) => mkdir(d));
        await mutate(covering);
        expect(existsSync(join(dir7, '__snapshots__'))).toBe(true);
        expect(readdirSync(join(dir7, '__snapshots__'))).toEqual([]);
      },
      CLI_TEST_TIMEOUT_MS,
    );

    test(
      'leaves a .snap that was already there byte for byte',
      async () => {
        const covering = await snapFixture(async (d) => {
          await mkdir(d);
          await writeFile(join(d, 'x.test.ts.snap'), SNAP);
        });
        const before = hashes(dir7);
        await mutate(covering);
        expect(hashes(dir7)).toEqual(before);
      },
      CLI_TEST_TIMEOUT_MS,
    );

    // Reached only with CI on and no mutant: the base run (no CI) never makes the .snap; the control run, which follows the kill, does.
    const CI_ONLY =
      "import { test, expect } from 'bun:test';\nimport { double } from './rule';\ntest('[covers: fn] cov', () => { if (process.env.CI && !process.env.AGENTIC_DDD_MUTANT) expect('ci-only').toMatchSnapshot(); expect(double(2)).toBe(4); });\n";
    const ciFixture = async (before?: (d: string) => Promise<void>) => {
      await snapFixture(before);
      await writeFile(join(dir7, 'x.test.ts'), CI_ONLY);
      return (await runTests(['bun', 'test', './x.test.ts'], dir7, { CI: '' }))
        .cases;
    };

    test(
      'a snapshot made by the control run is removed too',
      async () => {
        const covering = await ciFixture();
        const before = hashes(dir7);
        expect(await mutate(covering)).not.toBe('error');
        expect(hashes(dir7)).toEqual(before);
        expect(existsSync(join(dir7, '__snapshots__'))).toBe(false);
      },
      CLI_TEST_TIMEOUT_MS,
    );

    test(
      'a plain file named __snapshots__ is left alone and does not throw',
      async () => {
        const covering = await snapFixture();
        await writeFile(join(dir7, '__snapshots__'), 'not a folder');
        const before = hashes(dir7);
        await mutate(covering);
        expect(hashes(dir7)).toEqual(before);
      },
      CLI_TEST_TIMEOUT_MS,
    );

    // Bun follows a broken link and writes the file at its target, which would stay. The link is simulated with `spyOn` (a real one behaves differently on Windows).
    test(
      'a .snap that is a broken link is not narrowed: nothing runs and nothing is created',
      async () => {
        const covering = await snapFixture((d) => mkdir(d));
        const snap = join(dir7, '__snapshots__', 'x.test.ts.snap');
        const real = fs.lstatSync;
        const spy = spyOn(fs, 'lstatSync').mockImplementation(((
          path: string,
          ...rest: unknown[]
        ) =>
          path === snap
            ? { isSymbolicLink: () => true }
            : (real as (...a: unknown[]) => unknown)(path, ...rest)) as never);
        try {
          expect(await mutate(covering)).toBe('not-narrowed');
        } finally {
          spy.mockRestore();
        }
        expect(readdirSync(join(dir7, '__snapshots__'))).toEqual([]);
      },
      CLI_TEST_TIMEOUT_MS,
    );

    // A .snap that someone else wrote during the run is not the empty one Bun made.
    test(
      'a .snap with content written during the run is left as it is',
      async () => {
        const covering = await snapFixture();
        const snap = join(dir7, '__snapshots__', 'x.test.ts.snap');
        await writeFile(
          join(dir7, 'x.test.ts'),
          `import { test, expect } from 'bun:test';\nimport { mkdirSync, writeFileSync } from 'node:fs';\nimport { double } from './rule';\ntest('[covers: fn] cov', () => { if (double(1) === undefined) { mkdirSync(${JSON.stringify(dirname(snap))}, { recursive: true }); writeFileSync(${JSON.stringify(snap)}, 'written by someone else'); } expect(1).toBe(1); });\n`,
        );
        await mutate(covering);
        expect(readFileSync(snap, 'utf8')).toBe('written by someone else');
      },
      CLI_TEST_TIMEOUT_MS,
    );

    // The mutant run reaches `toMatchSnapshot()` and then dies: Bun leaves a 0-byte .snap, which is not the header either.
    test.each([['process.exit(1)'], ['process.abort()']])(
      'a 0-byte .snap left by a run that ended with %s is removed',
      async (how) => {
        const covering = await snapFixture();
        await writeFile(
          join(dir7, 'x.test.ts'),
          `import { test, expect } from 'bun:test';\nimport { double } from './rule';\ntest('[covers: fn] cov', () => { if (double(1) === undefined) { try { expect('m').toMatchSnapshot(); } catch {} ${how}; } expect(1).toBe(1); });\n`,
        );
        const before = hashes(dir7);
        await mutate(covering);
        expect(hashes(dir7)).toEqual(before);
        expect(existsSync(join(dir7, '__snapshots__'))).toBe(false);
      },
      CLI_TEST_TIMEOUT_MS,
    );

    // The header is not the whole test: a .snap that starts with it and holds more was not made empty by Bun.
    test(
      'a .snap that starts with the header but holds more is left as it is',
      async () => {
        const covering = await snapFixture();
        const snap = join(dir7, '__snapshots__', 'x.test.ts.snap');
        await writeFile(
          join(dir7, 'x.test.ts'),
          `import { test, expect } from 'bun:test';\nimport { mkdirSync, writeFileSync } from 'node:fs';\nimport { double } from './rule';\ntest('[covers: fn] cov', () => { if (double(1) === undefined) { mkdirSync(${JSON.stringify(dirname(snap))}, { recursive: true }); writeFileSync(${JSON.stringify(snap)}, ${JSON.stringify(SNAP)}); } expect(1).toBe(1); });\n`,
        );
        await mutate(covering);
        expect(readFileSync(snap, 'utf8')).toBe(SNAP);
      },
      CLI_TEST_TIMEOUT_MS,
    );

    test(
      'a header-only .snap that was already there stays',
      async () => {
        const header = SNAP.split('\n')[0] + '\n';
        const covering = await snapFixture(async (d) => {
          await mkdir(d);
          await writeFile(join(d, 'x.test.ts.snap'), header);
        });
        const before = hashes(dir7);
        await mutate(covering);
        expect(hashes(dir7)).toEqual(before);
      },
      CLI_TEST_TIMEOUT_MS,
    );

    // A link that points at something is not a broken one.
    test(
      'a .snap that is a valid link is not blocked',
      async () => {
        const covering = await snapFixture(async (d) => {
          await mkdir(d);
          await writeFile(join(d, 'x.test.ts.snap'), SNAP);
        });
        const snap = join(dir7, '__snapshots__', 'x.test.ts.snap');
        const real = fs.lstatSync;
        const spy = spyOn(fs, 'lstatSync').mockImplementation(((
          path: string,
          ...rest: unknown[]
        ) =>
          path === snap
            ? { isSymbolicLink: () => true }
            : (real as (...a: unknown[]) => unknown)(path, ...rest)) as never);
        try {
          expect(await mutate(covering)).not.toBe('not-narrowed');
        } finally {
          spy.mockRestore();
        }
      },
      CLI_TEST_TIMEOUT_MS,
    );

    // The snapshot cleanup runs before the temporary folder is removed, so a failure of that `rm` does not skip it.
    test(
      'a failing rm of the temp folder does not skip the snapshot cleanup',
      async () => {
        const covering = await snapFixture();
        const real = fsp.rm;
        let temp: string | undefined;
        const spy = spyOn(fsp, 'rm').mockImplementation(((
          path: string,
          opts?: { recursive?: boolean },
        ) => {
          if (
            opts?.recursive &&
            path.includes('agentic-mutant-') &&
            !path.startsWith(dir7)
          ) {
            temp = path;
            return Promise.reject(new Error('EBUSY'));
          }
          return (real as (...a: unknown[]) => Promise<void>)(path, opts);
        }) as never);
        try {
          await expect(mutate(covering)).rejects.toThrow('EBUSY');
        } finally {
          spy.mockRestore();
          if (temp) await rm(temp, { recursive: true, force: true });
        }
        expect(existsSync(join(dir7, '__snapshots__'))).toBe(false);
      },
      CLI_TEST_TIMEOUT_MS,
    );

    // Rows from a `for` loop share one key; the mutant run has one row fewer, so it is not a survivor.
    test(
      'fewer same-key cases (from a for loop) passing under the mutant than in the base run is inconclusive',
      async () => {
        await snapFixture();
        await writeFile(
          join(dir7, 'x.test.ts'),
          "import { test, expect } from 'bun:test';\nimport { double } from './rule';\nfor (let i = 0; i < 2; i++) { if (i === 0 || !process.env.AGENTIC_DDD_MUTANT) test('[covers: fn] each', () => { double(2); expect(1).toBe(1); }); }\n",
        );
        const covering = (await runTests(['bun', 'test', './x.test.ts'], dir7))
          .cases;
        expect(covering).toHaveLength(2);
        expect(await mutate(covering)).toBe('inconclusive');
      },
      CLI_TEST_TIMEOUT_MS,
    );

    // On a read-only project every removal fails with EROFS, even of a path that is not there: the cleanup must not try what the run did not create.
    test(
      'on a read-only project a run that made no snapshot gives its real outcome',
      async () => {
        await snapFixture();
        await writeFile(
          join(dir7, 'x.test.ts'),
          "import { test, expect } from 'bun:test';\nimport { double } from './rule';\ntest('[covers: fn] cov', () => { expect(double(2)).toBe(4); });\n",
        );
        const covering = (await runTests(['bun', 'test', './x.test.ts'], dir7))
          .cases;
        const erofs = () =>
          Object.assign(new Error('EROFS: read-only file system'), {
            code: 'EROFS',
          });
        const real = fsp.rm;
        const spies = [
          spyOn(fsp, 'rmdir').mockImplementation((() =>
            Promise.reject(erofs())) as never),
          spyOn(fsp, 'rm').mockImplementation(((
            path: string,
            ...rest: unknown[]
          ) =>
            String(path).startsWith(dir7)
              ? Promise.reject(erofs())
              : (real as (...a: unknown[]) => Promise<void>)(
                  path,
                  ...rest,
                )) as never),
        ];
        try {
          expect(await mutate(covering)).toBe('killed');
        } finally {
          for (const spy of spies) spy.mockRestore();
        }
      },
      CLI_TEST_TIMEOUT_MS,
    );

    // A failed removal is an `error` (verify reports it), and the other removals still run.
    test(
      'a removal that fails throws, and the other snapshots are still removed',
      async () => {
        const covering = await snapFixture();
        await writeFile(join(dir7, 'y.test.ts'), REACHED);
        const both = [
          ...covering,
          ...(await runTests(['bun', 'test', './y.test.ts'], dir7, { CI: '' }))
            .cases,
        ];
        rmSync(join(dir7, '__snapshots__'), { recursive: true, force: true });
        const first = join(dir7, '__snapshots__', 'x.test.ts.snap');
        const real = fsp.rm;
        let thrown = false;
        const spy = spyOn(fsp, 'rm').mockImplementation(((
          path: string,
          ...rest: unknown[]
        ) => {
          if (path === first && !thrown) {
            thrown = true;
            return Promise.reject(new Error('EBUSY'));
          }
          return (real as (...a: unknown[]) => Promise<void>)(path, ...rest);
        }) as never);
        try {
          await expect(
            runMutant({
              command: ['bun', 'test', './x.test.ts', './y.test.ts'],
              root: dir7,
              covering: both,
              ranges: RANGES,
              timeoutMs: 10_000,
            }),
          ).rejects.toThrow('EBUSY');
        } finally {
          spy.mockRestore();
        }
        expect(thrown).toBe(true);
        expect(existsSync(join(dir7, '__snapshots__', 'y.test.ts.snap'))).toBe(
          false,
        );
      },
      CLI_TEST_TIMEOUT_MS,
    );
  });
});

describe('a name pattern too large for the OS', () => {
  const dir8 = mkdtempSync(join(tmpdir(), 'agentic-mutant-w5s-'));
  afterAll(() => rm(dir8, { recursive: true, force: true }));

  // Windows writes `"` as `\"` (and doubles a `\` before it) when it builds the command line, so a name full of quotes passes 32,767 characters while the plain command is far under the limit.
  test('a name full of quotes that the Windows quoting would make too long is not narrowed', async () => {
    const quoted = Array.from({ length: 200 }, (_, i) => ({
      name: `${'"'.repeat(90)}${i}`,
      file: 'a.test.ts',
      line: 1 + i,
      status: 'passed' as const,
      covers: ['R'],
    }));
    expect(
      await runMutant({
        command: ['bun', 'test', './a.test.ts'],
        root: dir8,
        covering: quoted,
        ranges: [],
        timeoutMs: 10_000,
      }),
    ).toBe('not-narrowed');
  });

  // The ranges travel in an environment variable, which counts toward the same limit.
  test('ranges too large for the OS are not narrowed', async () => {
    const ranges = Array.from({ length: 1000 }, (_, i) => ({
      file: join(dir8, `${'d'.repeat(30)}${i}.ts`),
      start: 0,
      end: 1,
    }));
    expect(
      await runMutant({
        command: ['bun', 'test', './a.test.ts'],
        root: dir8,
        covering: [
          {
            name: 'n',
            file: 'a.test.ts',
            line: 1,
            status: 'passed',
            covers: [],
          },
        ],
        ranges,
        timeoutMs: 10_000,
      }),
    ).toBe('not-narrowed');
  });

  test(
    'only that rule is not checked; the next rule still is',
    async () => {
      await writeFile(
        join(dir8, 'pair.ts'),
        'const Dec = () => (_c: unknown) => {};\n@Dec()\nexport class P {\n  f() {\n    return 1;\n  }\n  g() {\n    return 2;\n  }\n}\n',
      );
      await writeFile(
        join(dir8, 'pair.test.ts'),
        "import { expect, test } from 'bun:test';\nimport { P } from './pair';\ntest('[covers: method:P.g] g', () => expect(new P().g()).toBe(2));\n",
      );
      const real = await runTests(['bun', 'test', './pair.test.ts'], dir8);
      // 2000 names of 100 characters: a pattern of about 200 KB, beyond the 128 KiB of one argument on Linux.
      const huge = Array.from({ length: 2000 }, (_, i) => ({
        name: `${String(i).padStart(4, '0')} ${'x'.repeat(95)}`,
        file: 'pair.test.ts',
        line: 100 + i,
        status: 'passed' as const,
        covers: ['method:P.f'],
      }));
      const method = (id: string, name: string) => ({
        id,
        name,
        static: false,
      });
      const out = await exerciseRules({
        ir: {
          entities: [
            {
              source: 'pair.ts:2',
              methods: [method('method:P.f', 'f'), method('method:P.g', 'g')],
              invariants: [],
            },
          ],
          useCases: [],
        } as unknown as IR,
        root: dir8,
        command: ['bun', 'test', './pair.test.ts'],
        ids: ['method:P.f', 'method:P.g'],
        tests: { ...real, cases: [...huge, ...real.cases] },
      });
      expect([...out]).toEqual([
        ['method:P.f', 'not-narrowed'],
        ['method:P.g', 'killed'],
      ]);
    },
    CLI_TEST_TIMEOUT_MS,
  );
});
