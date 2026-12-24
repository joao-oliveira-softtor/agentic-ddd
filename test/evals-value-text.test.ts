import { afterAll, describe, expect, test } from 'bun:test';
import { mkdir, symlink, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { ProcessResult } from '../scripts/evals/contracts';
import type { Run } from '../scripts/evals/value-runner';
import {
  isMade,
  itemsAt,
  makeCode,
  methodsIn,
  methodsOf,
  staleTests,
  typecheck,
} from '../scripts/evals/value-text';
import { removeTemps, temp } from './helpers/value-run';

/** What the harness reads around the code that the framework makes in F (#418). */
afterAll(removeTemps);

const VISIT = `import { notImplemented } from '@agentic-ddd/core';

export class Visit extends AggregateRoot<string> {
  #data: VisitData;
  constructor(id: string, data: VisitData) {
    super(id);
    this.#data = data;
  }
  @AgentMethod({
    description: 'Leaves.',
  })
  leave(at: number): number {
    return this.#fee(at);
  }
  #fee(at: number) {
    return at;
  }
  static open(): Visit {
    return notImplemented();
  }
}
export class Fee {
  constructor(readonly amount: number) {}
}
`;
const PATH = 'src/system/domain/visit.ts';
const TESTS = `import { x } from 'y';
test(covers(['method:Visit.open'], 'a'), () => {
  open();
});

test(covers(["invariant:Visit/one", 'invariant:Visit/two'], 'b'), () => {
  leave();
});
`;
const ITEMS = [
  {
    id: 'entity:Visit',
    obligations: ['method:Visit.open'],
    source: `${PATH}:3`,
  },
  {
    id: 'method:Visit.leave',
    obligations: ['invariant:Visit/one', 'invariant:Visit/two'],
    source: `${PATH}:9`,
  },
  { id: 'valueobject:Fee', obligations: [], source: `${PATH}:21` },
  { id: 'entity:Other', obligations: [], source: 'src/system/domain/o.ts:1' },
];
const project = async (files: Record<string, string>) => {
  const root = await temp('text');
  for (const [path, text] of Object.entries(files)) {
    await mkdir(dirname(join(root, path)), { recursive: true });
    await writeFile(join(root, path), text);
  }
  return root;
};
/** A run whose one command ends with this. */
const runOf = (root: string, exitCode: number, stdout: string, stderr = '') => {
  const end = () =>
    Promise.resolve({
      transport: 'finished',
      exitCode,
      stdout,
      stderr,
    } as ProcessResult);
  return { root, command: end, make: end } as unknown as Run;
};

test.each([
  [PATH, true],
  ['src/system/application/enter.ts', true],
  ['src/system/domain/visit.test.ts', false],
  ['src/system/domain.agentic', false],
  ['src/app.ts', false],
  ['src/contract.ts', false],
  ['changes/archive/0001-from-the-text/proposal.md', true],
  ['.agentic/domain.lock.json', true],
  ['.agents/skills/system-dev/SKILL.md', true],
  ['.claude/skills/system-dev', true],
  ['.agents/skills/agentic-ddd', false],
  ['.claude/skills/agentic-ddd/SKILL.md', false],
  ['.claude/skills/agentic-ddd-more', true],
  ['.claude/agents/agentic-ddd-executor.md', false],
  ['AGENTS.md', true],
  ['CLAUDE.md', true],
  ['docs/AGENTS.md', false],
  ['agentic.config.ts', false],
  ['package.json', false],
  ['work/redo.txt', false],
  ['my/changes/x', false],
])('what the framework makes, and only that, comes back: %s', (path, made) => {
  expect(isMade(path)).toBe(made);
});

test('the methods of the system, and which have a body: no test, no link, nothing outside it', async () => {
  const root = await project({
    [PATH]: VISIT,
    'src/system/domain/visit.test.ts': 'class InTest { a() { return 1; } }',
    'src/app.ts': 'class App { a() { return 1; } }',
  });
  await symlink(join(root, 'src/app.ts'), join(root, 'src/system/link.ts'));
  expect(await methodsOf(root)).toEqual([
    { name: 'Visit.leave', firstLine: 9, lastLine: 14, written: true },
    { name: 'Visit.#fee', firstLine: 15, lastLine: 17, written: true },
    { name: 'Visit.open', firstLine: 18, lastLine: 20, written: false },
  ]);
});

test('a class with no name and a method with no body are read too', () => {
  const text = `export default class { a(): void; a() { notImplemented(); } }`;
  expect(methodsIn(text).map((m) => [m.name, m.written])).toEqual([
    ['undefined.a', true],
    ['undefined.a', false],
  ]);
});

describe('the item of a line', () => {
  test.each([
    ['a method that is an item', 13, 'method:Visit.leave'],
    ['the first line of its decorator', 9, 'method:Visit.leave'],
    ['the end of a method', 14, 'method:Visit.leave'],
    ['a static method, which is of its entity', 19, 'entity:Visit'],
    ['the constructor', 6, 'entity:Visit'],
    ['a method that no text declares', 16, 'method:Visit.leave'],
    ['a class that is an item', 22, 'valueobject:Fee'],
    ['the line where an item begins', 3, 'entity:Visit'],
    ['the imports', 1, undefined],
  ])('%s', (_, line, id) => {
    expect(itemsAt(ITEMS, PATH, line, VISIT)).toEqual(id ? [id] : []);
  });
  test.each([
    [2, ['entity:Visit']],
    [4, ['entity:Visit']],
    [5, []],
    [7, ['method:Visit.leave']],
    [1, []],
  ])('in a test, the items that it names: line %s', (line, ids) => {
    const path = 'src/system/domain/visit.test.ts';
    expect(itemsAt(ITEMS, path, line, TESTS)).toEqual(ids);
  });
});

describe('what the typecheck says', () => {
  const files = { [PATH]: VISIT, 'src/app.ts': 'x', 'a.test.ts': TESTS };
  const said = async (code: number, text: string) => {
    const { broken, left } = await typecheck(
      runOf(await project(files), code, text),
      ITEMS,
    );
    return { broken: Object.fromEntries(broken), left };
  };
  test('goes to the items, with every line of each error, and the rest is left', async () => {
    const [one, two, three, four] = [
      `${PATH}(13,5): error TS2322: No.\n  Because of this.`,
      `${PATH}(12,1): error TS1: Nor here.`,
      `src/app.ts(1,1): error TS2: x.`,
      `a.test.ts(3,3): error TS3: y.`,
    ];
    const all = ['$ tsc', one, three, two, four, ''].join('\n');
    expect(await said(2, all)).toEqual({
      broken: {
        'method:Visit.leave': `${one}\n${two}`,
        'entity:Visit': four!,
      },
      left: [three!],
    });
  });
  test('only to an item, when all of it has one', async () => {
    const error = `${PATH}(12,1): error TS1: Nor here.`;
    expect(await said(2, error)).toEqual({
      broken: { 'method:Visit.leave': error },
      left: [],
    });
  });
  test('nothing when it passes, and all of it when it says no place', async () => {
    expect(await said(0, '')).toEqual({ broken: {}, left: [] });
    expect(await said(1, 'no compiler')).toEqual({
      broken: {},
      left: ['no compiler'],
    });
  });
});

test('a test of what the text no longer has goes to the item it is about', async () => {
  const item = (id: string, ...obligations: string[]) => ({
    id,
    obligations,
    source: 'src/system/domain/visit.ts:1',
  });
  const root = await project({
    'src/a.test.ts': `test(covers(['method:A.b', 'rule:gone'], 'x'));\ntest(covers(['rule:gone'], 'y'));`,
    'src/b.test.ts': `// rule:gone\ntest(covers(['criterion:0001/c', 'rule:kept'], 'z'));`,
    'src/c.test.ts': `test(covers(["entity:Old"], 'w'));`,
    'src/not-a-test.ts': `const a = 'rule:gone';`,
  });
  const before = [
    item('method:A.b', 'rule:kept'),
    item('entity:A', 'rule:gone', 'criterion:0001/c'),
    item('entity:Old'),
  ];
  const said = (at: string, id: string) =>
    `src/${at}: a test covers ${id}, which the text no longer has`;
  const now = [item('method:A.b', 'rule:kept'), item('entity:A')];
  const { stale, left } = await staleTests(root, before, now);
  expect([...stale]).toEqual([
    ['method:A.b', said('a.test.ts:1', 'rule:gone')],
    // No other id in the test: it goes to the item that had it.
    ['entity:A', said('a.test.ts:2', 'rule:gone')],
  ]);
  // The item is gone too.
  expect(left).toEqual([said('c.test.ts:1', 'entity:Old')]);
  expect(await staleTests(root, before, before)).toEqual({
    stale: new Map(),
    left: [],
  });
});

describe('what is wrong with a text', () => {
  const missing =
    'warning: code is missing in entity Visit: write the constructor';
  const compared =
    'warning: fields of value Fee are not compared with the text: why; check them by hand';
  const one =
    'warning: the parameters of method X.y is not compared with the text: why';
  test.each([
    ['a command that fails', 1, 'a', 'b', 'a\nb'],
    ['one that says nothing', 1, '', '', 'the commands did not end'],
    ['no warning', 0, 'wrote x', 'done', undefined],
    [
      'the warnings that ask for code by hand, once each',
      0,
      `wrote x\n${missing}\n${compared}`,
      `${missing}\n${one}\nwarning: another thing`,
      `${missing}\n${compared}\n${one}`,
    ],
    ['the words in another place', 0, `note ${missing}`, '', undefined],
  ])('%s', async (_, code, stdout, stderr, wrong) => {
    expect(await makeCode(runOf('', code, stdout, stderr))).toBe(wrong!);
  });
});
