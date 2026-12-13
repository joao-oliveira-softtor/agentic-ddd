import { afterAll, beforeAll, expect, test } from 'bun:test';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CLI_TEST_TIMEOUT_MS } from '../../../test/helpers/timeouts';
import { runMutant, type MutationRange } from './exercise';
import type { TestCaseResult } from './test-run';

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
let root: string;
beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), 'agentic-mutant-'));
  await writeFile(join(root, 'rule.ts'), RULE);
  await writeFile(join(root, 'other.ts'), 'export const x = { a: 1 };\n');
  await writeFile(join(root, 'rule.test.ts'), TEST);
});
afterAll(() => rm(root, { recursive: true, force: true }));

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
  'a covering case missing from the mutant JUnit counts as killed',
  async () => {
    const ranges = [body(RULE, 'add(')];
    expect(await run(ranges, ['[covers: sk] skipped under mutant'])).toBe(
      'killed',
    );
  },
  CLI_TEST_TIMEOUT_MS,
);
