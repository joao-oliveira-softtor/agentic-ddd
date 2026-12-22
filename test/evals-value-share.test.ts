import { afterAll, describe, expect, test } from 'bun:test';
import { mkdir, symlink } from 'node:fs/promises';
import { join } from 'node:path';
import { putBack } from '../scripts/evals/value-files';
import {
  bodyLines,
  sonnetShare,
  type Copy,
} from '../scripts/evals/value-share';
import { removeTemps, temp } from './helpers/value-run';

/** How much of the final code came from a Sonnet session (#365). */
afterAll(removeTemps);

describe('the lines inside bodies', () => {
  test.each<[string, string, number[]]>([
    ['a function, without its braces', 'function f() {\n  a();\n}', [2]],
    ['one on a single line', 'function f() { a(); }', [1]],
    ['an empty body', 'function f() {\n}', []],
    [
      'blank lines and comments',
      'function f() {\n\n  // no\n  /* no */\n  a();\n  /** no */\n  b();\n}',
      [5, 7],
    ],
    [
      'a text on several lines',
      'const f = () => {\n  a(`x\n\n  y`);\n};',
      [2, 3, 4],
    ],
    [
      'an arrow without braces',
      'const f = () =>\n  a(\n    1,\n  );',
      [2, 3, 4],
    ],
    [
      'a function inside another, braces included',
      'function f() {\n  const g = () => {\n    a();\n  };\n}',
      [2, 3, 4],
    ],
    [
      'methods, accessors and constructors',
      'class A {\n  x = 1;\n  constructor() {\n    a();\n  }\n  get b() {\n    return 1;\n  }\n  @D({ text: "t" })\n  c(\n    d = 1,\n  ) {\n    e();\n  }\n}',
      [4, 7, 13],
    ],
    [
      'a comment and a blank line in the middle of a statement',
      'function f() {\n  a(\n    // no\n\n    1,\n  );\n}',
      [2, 5, 6],
    ],
    [
      'declarations',
      'import a from "a";\ninterface B { c(): void }\ndeclare function d(): void;\nconst e = { f: 1 };\ntype G = () => void;',
      [],
    ],
  ])('%s', (_, text, lines) => {
    expect([...bodyLines(text)].sort((a, b) => a - b)).toEqual(lines);
  });
});

describe('the share', () => {
  const body = (name: string, ...lines: string[]) =>
    `export function ${name}() {\n${lines.map((l) => `  ${l};\n`).join('')}}\n`;
  /** Each step adds its files to what was there. */
  async function share(...steps: [Copy['by'], Record<string, string>][]) {
    const copies: Copy[] = [];
    let files: Record<string, string> = {};
    for (const [by, written] of steps) {
      files = { ...files, ...written };
      const folder = await temp('copy');
      await mkdir(join(folder, 'src'));
      await putBack(folder, files);
      copies.push({ folder, by });
    }
    return sonnetShare(copies);
  }
  test('each line belongs to the session that wrote it', async () => {
    expect(
      await share(
        ['harness', {}],
        ['sonnet', { 'src/a.ts': body('a', 'one()', 'two()') }],
        [
          'haiku',
          {
            'src/a.ts': body('a', 'one()', 'three()'),
            'src/b/c.ts': body('b', 'four()', 'five()'),
          },
        ],
        ['sonnet', { 'src/b/c.ts': body('b', 'four()', 'six()') }],
      ),
    ).toBe(0.5);
  });
  test('the author is the one of the line itself, and not of the next', async () => {
    const text = body('a', 'one()', 'two()');
    expect(
      await share(
        ['haiku', { 'src/a.ts': text }],
        ['sonnet', { 'src/a.ts': text.replace('one', 'six') }],
      ),
    ).toBe(0.5);
  });
  test('code that moves keeps its author', async () => {
    const one = body(
      'one',
      'const plate = readThePlateOfTheCar()',
      'return plate',
    );
    const two = body(
      'two',
      'const fee = theFeeOfTheWholeMonth()',
      'return fee',
    );
    expect(
      await share(
        [
          'haiku',
          { 'src/a.ts': one + two, 'src/b.ts': one.replace('one', 'b') },
        ],
        ['sonnet', { 'src/a.ts': two, 'src/c.ts': one }],
      ),
    ).toBe(0);
  });
  test('a name that git refuses, and a line only TypeScript sees, change nothing', async () => {
    expect(
      await share(
        ['sonnet', { 'src/.git/a.ts': body('a', 'one("\u2028")', 'two()') }],
        ['haiku', { 'src/b.ts': body('b', 'one()', 'two()') }],
      ),
    ).toBe(0.5);
  });
  test('new spaces do not make a new author', async () => {
    const text = body('a', 'one()');
    expect(
      await share(
        ['haiku', { 'src/a.ts': text }],
        ['sonnet', { 'src/a.ts': text.replace('  one', '      one') }],
      ),
    ).toBe(0);
  });
  test('tests, the wiring file and anything outside src are left out, and so is what is gone', async () => {
    const mine = body('a', 'one()');
    expect(
      await share(
        [
          'sonnet',
          {
            'src/a.test.ts': mine,
            'src/a_test.ts': mine,
            'src/a.spec.ts': mine,
            'src/app.ts': mine,
            'smoke.ts': mine,
            'src/a.md': mine,
            'src/b.ts': mine,
          },
        ],
        ['haiku', { 'src/b.ts': '', 'src/c.ts': mine }],
      ),
    ).toBe(0);
  });
  test('a project without code has no share, and a link is not code', async () => {
    const folder = await temp('empty');
    await mkdir(join(folder, 'src'));
    await symlink('/etc/passwd', join(folder, 'src/link.ts'));
    expect(await sonnetShare([{ folder, by: 'sonnet' }])).toBe(0);
  });
});
