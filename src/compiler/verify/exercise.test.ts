import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { CLI_TEST_TIMEOUT_MS } from '../../../test/helpers/timeouts';
import ts from 'typescript';
import { findMethod } from '../ast';
import { analyzeProject } from '../compile';
import type { IR } from '../ir';
import { exerciseRules, mutantDeadline, mutationTargets } from './exercise';
import { COMMAND_TIMEOUT_MS } from './run-command';
import { runTests, type TestCaseResult, type TestRun } from './test-run';

const ROOT = resolve(import.meta.dir, '../../..');
let ir: IR;
beforeAll(async () => {
  ir = (await analyzeProject({ configPath: join(ROOT, 'agentic.config.ts') }))
    .ir;
});

const texts = (id: string) =>
  (mutationTargets(ir, ROOT, id) ?? []).map((r) =>
    readFileSync(r.file, 'utf8').slice(r.start, r.end),
  );

describe('mutationTargets (orders)', () => {
  test('método: o corpo, chaves incluídas', () => {
    const [body, ...rest] = texts('method:Order.cancel');
    expect(rest).toEqual([]);
    expect(body?.startsWith('{')).toBe(true);
    expect(body).toContain('CANCELLATION_REASON_REQUIRED');
  });

  test('invariante de entidade sem método: um intervalo por método', () => {
    expect(texts('invariant:Order/ao-menos-um-item')).toHaveLength(3);
  });

  test('invariante de método: o corpo do método', () => {
    expect(texts('invariant:Order/cancelamento-exige-motivo')).toEqual(
      texts('method:Order.cancel'),
    );
  });

  test('use-case: o corpo de execute', () => {
    const [body] = texts('usecase:cancel_order');
    expect(body?.startsWith('{')).toBe(true);
    expect(body).toContain('ctx.publish(order.pullEvents())');
  });

  test.each(['operator:order-operator', 'valueobject:OrderItem', 'x:y'])(
    '%s não tem alvo',
    (id) => {
      expect(mutationTargets(ir, ROOT, id)).toBeNull();
    },
  );
});

describe('findMethod', () => {
  const parse = (code: string) => {
    const sf = ts.createSourceFile('a.ts', code, ts.ScriptTarget.Latest, true);
    return sf.statements.find(ts.isClassDeclaration) as ts.ClassDeclaration;
  };
  test('acha pelo nome; null se não existe', () => {
    const cls = parse('class A { m() {} }');
    expect(findMethod(cls, 'm')?.name.getText()).toBe('m');
    expect(findMethod(cls, 'x')).toBeNull();
  });
  test('static and instance methods with one name are told apart', () => {
    const cls = parse('class A { static m() { return 1; } m() { return 2; } }');
    expect(findMethod(cls, 'm', true)?.body?.getText()).toBe('{ return 1; }');
    expect(findMethod(cls, 'm', false)?.body?.getText()).toBe('{ return 2; }');
  });
  test('com overloads devolve a implementação, não a primeira assinatura', () => {
    const cls = parse(
      'class A { m(a: string): void; m(a: number): void; m(a: unknown): void { return; } }',
    );
    expect(findMethod(cls, 'm')?.body?.getText()).toBe('{ return; }');
  });
});

describe('mutationTargets (two candidates of each kind)', () => {
  const SRC = [
    '@Dec()',
    'class A { m1() { return 1; } m2() { return 2; } }',
    '@Dec()',
    'class B { m1() { return 3; } m2() { return 4; } execute() { return 5; } }',
    '@Dec()',
    "class Q { 'cancel'() { return 6; } }",
    '',
  ].join('\n');
  let dir: string;
  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), 'agentic-targets-'));
    await writeFile(join(dir, 'a.ts'), SRC);
  });
  afterAll(() => rm(dir, { recursive: true, force: true }));

  const method = (cls: string, name: string) => ({
    id: `method:${cls}.${name}`,
    name,
  });
  const fake = {
    entities: [
      {
        source: 'a.ts:1',
        methods: [method('A', 'm1'), method('A', 'm2')],
        invariants: [{ id: 'invariant:A/all', on: null }],
      },
      {
        source: 'a.ts:3',
        methods: [method('B', 'm1'), method('B', 'm2')],
        invariants: [
          { id: 'invariant:B/all', on: null },
          { id: 'invariant:B/m2', on: 'method:B.m2' },
        ],
      },
    ],
    useCases: [
      { id: 'usecase:no-execute', source: 'a.ts:1' },
      {
        id: 'usecase:runs',
        source: 'a.ts:3',
        invariants: [{ id: 'invariant:runs/z' }],
      },
    ],
  } as unknown as IR;
  // A quoted method name is not found by `findMethod`.
  const quoted = {
    entities: [
      {
        source: 'a.ts:5',
        methods: [{ id: 'method:Q.cancel', name: 'cancel', static: false }],
        invariants: [{ id: 'invariant:Q/all', on: null }],
      },
    ],
    useCases: [],
  } as unknown as IR;
  const bodies = (id: string) =>
    (mutationTargets(fake, dir, id) ?? []).map((r) =>
      SRC.slice(r.start, r.end),
    );

  test('method: the second entity and the second method', () => {
    expect(bodies('method:B.m2')).toEqual(['{ return 4; }']);
    expect(bodies('method:A.m1')).toEqual(['{ return 1; }']);
  });
  test('use case: the one asked, its execute body', () => {
    expect(bodies('usecase:runs')).toEqual(['{ return 5; }']);
  });
  test('invariant of an entity (second one): every method, or only its own', () => {
    expect(bodies('invariant:B/all')).toEqual([
      '{ return 3; }',
      '{ return 4; }',
    ]);
    expect(bodies('invariant:B/m2')).toEqual(['{ return 4; }']);
  });
  test('invariant of a use case: its execute body', () => {
    expect(bodies('invariant:runs/z')).toEqual(['{ return 5; }']);
  });
  test('unknown ids and a use case without invariants have no target', () => {
    for (const id of [
      'method:B.nope',
      'usecase:nope',
      'invariant:nope',
      'invariant:no-execute/q',
    ])
      expect(mutationTargets(fake, dir, id)).toBeNull();
  });
  test('a rule that is in the IR but whose body is not in the source has an empty target list', () => {
    expect(mutationTargets(fake, dir, 'usecase:no-execute')).toEqual([]);
    expect(mutationTargets(quoted, dir, 'method:Q.cancel')).toEqual([]);
    expect(mutationTargets(quoted, dir, 'invariant:Q/all')).toEqual([]);
  });
});

describe('mutationTargets (static and instance method with one name)', () => {
  const SRC =
    '@Dec()\nclass A { static create() { return 1; } create() { return 2; } }\n';
  let dir: string;
  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), 'agentic-static-'));
    await writeFile(join(dir, 'a.ts'), SRC);
  });
  afterAll(() => rm(dir, { recursive: true, force: true }));
  const fake = {
    entities: [
      {
        source: 'a.ts:1',
        methods: [
          { id: 'method:A.create#static', name: 'create', static: true },
          { id: 'method:A.create', name: 'create', static: false },
        ],
        invariants: [],
      },
    ],
    useCases: [],
  } as unknown as IR;
  const body = (id: string) =>
    (mutationTargets(fake, dir, id) ?? []).map((r) =>
      SRC.slice(r.start, r.end),
    );

  test('each id gets its own body', () => {
    expect(body('method:A.create#static')).toEqual(['{ return 1; }']);
    expect(body('method:A.create')).toEqual(['{ return 2; }']);
  });
});

describe('mutantDeadline', () => {
  const at = (file: string, time?: number): TestCaseResult => ({
    name: 'x',
    file,
    line: 1,
    status: 'passed',
    covers: [],
    ...(time === undefined ? {} : { time }),
  });
  const cases = [at('a.test.ts', 1.5), at('a.test.ts'), at('b.test.ts', 2)];

  test('30 s plus ten times the base time of the mutant files', () => {
    expect(mutantDeadline(cases, new Set(['a.test.ts']))).toBe(45_000);
    expect(mutantDeadline(cases, new Set(['a.test.ts', 'b.test.ts']))).toBe(
      65_000,
    );
  });
  test('no time (or no file) leaves the 30 s floor', () => {
    expect(mutantDeadline([], new Set(['a.test.ts']))).toBe(30_000);
    expect(mutantDeadline(cases, new Set(['c.test.ts']))).toBe(30_000);
  });
  test('never beyond the command deadline', () => {
    expect(mutantDeadline([at('a.test.ts', 1e6)], new Set(['a.test.ts']))).toBe(
      COMMAND_TIMEOUT_MS,
    );
  });
});

describe('exerciseRules', () => {
  const kase = (covers: string[], status: TestCaseResult['status']) => ({
    name: `[covers: ${covers.join(',')}] x`,
    file: 'examples/orders/test/order.test.ts',
    line: 1,
    status,
    covers,
  });
  const run = (tests: TestRun, ids: string[]) =>
    exerciseRules({
      ir,
      root: ROOT,
      command: ['bun', 'does-not-run'],
      ids,
      tests,
    });
  const ok = (cases: TestCaseResult[]): TestRun => ({ exitCode: 0, cases });

  test('nothing is run without covering tests, with a failing one, with a collection error or without a target', async () => {
    const id = 'method:Order.cancel';
    expect(await run(ok([]), [id])).toEqual(new Map());
    expect(await run(ok([kase([id], 'failed')]), [id])).toEqual(new Map());
    expect(
      await run({ ...ok([kase([id], 'passed')]), collectionError: 'x' }, [id]),
    ).toEqual(new Map());
    const vo = 'valueobject:OrderItem';
    expect(await run(ok([kase([vo], 'passed')]), [vo])).toEqual(new Map());
  });

  test('a rule whose body is not found is not-found, an operator has no outcome', async () => {
    const id = 'usecase:no-execute';
    const fake = {
      entities: [],
      useCases: [{ id, source: 'a.ts:1' }],
    } as unknown as IR;
    const dir = await mkdtemp(join(tmpdir(), 'agentic-notfound-'));
    try {
      await writeFile(join(dir, 'a.ts'), '@Dec()\nclass A { run() {} }\n');
      const out = await exerciseRules({
        ir: fake,
        root: dir,
        command: ['bun', 'does-not-run'],
        ids: [id, 'operator:order-operator'],
        tests: ok([kase([id, 'operator:order-operator'], 'passed')]),
      });
      expect([...out]).toEqual([[id, 'not-found']]);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  test(
    'a covered rule gets the outcome of its mutant',
    async () => {
      const tests = await runTests(
        ['bun', 'test', './examples/orders/test/order.test.ts'],
        ROOT,
      );
      const outcomes = await exerciseRules({
        ir,
        root: ROOT,
        command: ['bun', 'test', './examples/orders/test'],
        ids: ['method:Order.cancel', 'operator:order-operator'],
        tests,
      });
      expect([...outcomes]).toEqual([['method:Order.cancel', 'killed']]);
    },
    CLI_TEST_TIMEOUT_MS,
  );
});
