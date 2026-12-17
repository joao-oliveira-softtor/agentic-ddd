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
import { exerciseRules, mutationTargets } from './exercise';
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

  test.each(['method:Ghost.x', 'usecase:ghost', 'invariant:ghost'])(
    '%s: a reachable prefix with no owner in the IR is a body not found, not out of reach',
    (id) => {
      expect(mutationTargets(ir, ROOT, id)).toEqual([]);
    },
  );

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
    '@Dec()',
    'class K { [k]() { return 7; } }',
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
  // The IR records `String(key)`: a quoted name is `cancel`, a computed one has no plain name.
  const names = {
    entities: [
      {
        source: 'a.ts:5',
        methods: [{ id: 'method:Q.cancel', name: 'cancel', static: false }],
        invariants: [{ id: 'invariant:Q/all', on: null }],
      },
      {
        source: 'a.ts:7',
        methods: [{ id: 'method:K.k', name: 'k', static: false }],
        invariants: [{ id: 'invariant:K/all', on: null }],
      },
      // Declares no method: an entity invariant has no body to mutate.
      {
        source: 'a.ts:1',
        methods: [],
        invariants: [{ id: 'invariant:E/all', on: null }],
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
  test('ids with no owner in the IR, and a use case without invariants, have no body (not out of reach)', () => {
    for (const id of [
      'method:B.nope',
      'usecase:nope',
      'invariant:nope',
      'invariant:no-execute/q',
    ])
      expect(mutationTargets(fake, dir, id)).toEqual([]);
  });
  test('a quoted method name is found, a computed one is not', () => {
    expect(
      (mutationTargets(names, dir, 'method:Q.cancel') ?? []).map((r) =>
        SRC.slice(r.start, r.end),
      ),
    ).toEqual(['{ return 6; }']);
    expect(mutationTargets(names, dir, 'method:K.k')).toEqual([]);
    expect(mutationTargets(names, dir, 'invariant:K/all')).toEqual([]);
    expect(mutationTargets(fake, dir, 'usecase:no-execute')).toEqual([]);
  });
  test('an entity invariant on an entity with no methods is in the IR but has no body found', () => {
    expect(mutationTargets(names, dir, 'invariant:E/all')).toEqual([]);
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

  test('no covering test: no outcome; a failing one, a collection error: base-failed; a value object: out-of-reach', async () => {
    const id = 'method:Order.cancel';
    expect(await run(ok([]), [id])).toEqual(new Map());
    expect(await run(ok([kase([id], 'failed')]), [id])).toEqual(
      new Map([[id, 'base-failed']]),
    );
    expect(
      await run({ ...ok([kase([id], 'passed')]), collectionError: 'x' }, [id]),
    ).toEqual(new Map([[id, 'base-failed']]));
    const vo = 'valueobject:OrderItem';
    expect(await run(ok([kase([vo], 'passed')]), [vo])).toEqual(
      new Map([[vo, 'out-of-reach']]),
    );
  });

  describe('a fake project with a body not found, an entity with no methods and an operator', () => {
    const NF = 'usecase:no-execute';
    const EMPTY = 'invariant:E/all';
    const OP = 'operator:order-operator';
    const fake = {
      entities: [
        {
          source: 'a.ts:1',
          methods: [],
          invariants: [{ id: EMPTY, on: null }],
        },
      ],
      useCases: [{ id: NF, source: 'a.ts:1' }],
    } as unknown as IR;
    let dir: string;
    beforeAll(async () => {
      dir = await mkdtemp(join(tmpdir(), 'agentic-notfound-'));
      await writeFile(join(dir, 'a.ts'), '@Dec()\nclass A { run() {} }\n');
    });
    afterAll(() => rm(dir, { recursive: true, force: true }));

    test('every rule with covering tests gets an outcome, and none has a mutant run', async () => {
      const ids = [NF, EMPTY, OP, 'invariant:without-test'];
      const out = await exerciseRules({
        ir: fake,
        root: dir,
        command: ['bun', 'does-not-run'],
        ids,
        tests: ok([kase([NF, EMPTY, OP], 'passed')]),
      });
      expect([...out]).toEqual([
        [NF, 'not-found'],
        [EMPTY, 'not-found'],
        [OP, 'out-of-reach'],
      ]);
    });
  });

  test(
    'a covered rule gets the outcome of its mutant',
    async () => {
      const tests = await runTests(
        ['bun', 'test', './examples/orders/test/use-cases.test.ts'],
        ROOT,
      );
      const outcomes = await exerciseRules({
        ir,
        root: ROOT,
        command: ['bun', 'test', './examples/orders/test'],
        ids: ['usecase:cancel_order', 'operator:order-operator'],
        tests,
      });
      expect([...outcomes]).toEqual([['usecase:cancel_order', 'killed']]);
    },
    CLI_TEST_TIMEOUT_MS,
  );

  test(
    'a rule whose file also has a describe with no covering test is not-narrowed: the body of that describe ran',
    async () => {
      // order.test.ts has `describe('value objects de orders')` next to `describe('Order')` (ADR-0016, R9).
      const tests = await runTests(
        ['bun', 'test', './examples/orders/test/order.test.ts'],
        ROOT,
      );
      const outcomes = await exerciseRules({
        ir,
        root: ROOT,
        command: ['bun', 'test', './examples/orders/test'],
        ids: ['method:Order.cancel'],
        tests,
      });
      expect([...outcomes]).toEqual([['method:Order.cancel', 'not-narrowed']]);
    },
    CLI_TEST_TIMEOUT_MS,
  );
});
