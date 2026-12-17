import { afterAll, describe, expect, spyOn, test } from 'bun:test';
import * as fsPromises from 'node:fs/promises';
import { chmod, cp, lstat, mkdir, mkdtemp, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { accepted } from '../scripts/evals/aggregate';
import { AUDIT_PATCH_LIMIT_BYTES, auditSubmission } from '../scripts/evals/audit';
import type {
  AttemptWorkspace,
  ItemAttempt,
  PreparedSource,
  ProcessResult,
} from '../scripts/evals/contracts';
import {
  casesFor,
  judge,
  P0_DRIVER,
  PYTHON_TESTS,
  runOracle,
} from '../scripts/evals/p0-oracle';
import {
  HANDSHAKE,
  parseReplies,
  type Reply,
  type Request,
} from '../scripts/evals/p0-protocol';
import { intoPythonBaseline, withoutAgentFiles } from '../scripts/evals/implementation';
import { disposeWorkspace } from '../scripts/evals/isolation';
import { acceptPythonTasks, pythonModule, verifyPython } from '../scripts/evals/python-arm';

/** The P0 oracle (#314): the frozen driver, its reply protocol and the verdict taken by the harness. */
const REPO = join(import.meta.dir, '..');
const DRIVER = join(REPO, 'evals/campaigns/cycle-23-bundle/p0-driver.py');
const FIXTURES = join(REPO, 'evals/campaigns/cycle-23-bundle/p0-tests');
const SOLUTION = join(REPO, 'scripts/evals/solutions/tasks-python/tasks');

const temps: string[] = [];
afterAll(async () => {
  for (const dir of temps) await rm(dir, { recursive: true, force: true });
});
const temp = async (prefix: string) => {
  const dir = await mkdtemp(join(tmpdir(), prefix));
  temps.push(dir);
  return dir;
};
/** A root holding `tasks/` (the reference solution, edited by `edit`, or empty). */
async function layout(
  edit: Record<string, (text: string) => string> | 'empty' = {},
) {
  const root = await temp('eval-p0-root-');
  if (edit === 'empty') {
    await mkdir(join(root, 'tasks'));
    await writeFile(join(root, 'tasks/__init__.py'), '');
    return root;
  }
  await cp(SOLUTION, join(root, 'tasks'), { recursive: true });
  for (const [file, change] of Object.entries(edit)) {
    const path = join(root, 'tasks', file);
    await writeFile(path, change(await Bun.file(path).text()));
  }
  return root;
}
/** The driver outside any sandbox (the protocol only; the sandboxed run is `runOracle`'s). */
async function drive(root: string, requests: readonly Request[]) {
  const file = join(await temp('eval-p0-requests-'), 'requests.jsonl');
  await writeFile(file, requests.map((r) => JSON.stringify(r) + '\n').join(''));
  const run = Bun.spawnSync(
    ['python3', '-I', '-B', DRIVER, root, file, FIXTURES],
    {
      env: { PATH: '/usr/bin:/bin' },
    },
  );
  return { stdout: run.stdout.toString(), stderr: run.stderr.toString() };
}

describe('parseReplies', () => {
  const ok = (id: string, value: unknown = null) =>
    JSON.stringify({ id, ok: value });
  const text = (...lines: string[]) => lines.map((l) => l + '\n').join('');
  test('one valid reply per requested id', () => {
    const error = JSON.stringify({
      id: 'b',
      error: { is_value_error: true, message: 'X' },
    });
    const parsed = parseReplies(text(HANDSHAKE, ok('a', [1]), error), [
      'a',
      'b',
    ]);
    expect(parsed).toEqual({
      started: true,
      replies: new Map<string, Reply>([
        ['a', { id: 'a', ok: [1] }],
        ['b', { id: 'b', error: { is_value_error: true, message: 'X' } }],
      ]),
      findings: [],
    });
  });
  test('no handshake as the first line: not started, every id missing', () => {
    expect(parseReplies(text(ok('a')), ['a'])).toEqual({
      started: false,
      replies: new Map(),
      findings: ['missing reply'],
    });
    expect(parseReplies('', []).started).toBe(false);
    expect(parseReplies(text(ok('a'), HANDSHAKE), []).started).toBe(false);
  });
  test('faults are findings without the line content, never a throw', () => {
    const deep = '['.repeat(100000) + ']'.repeat(100000);
    const cases: [string, string[]][] = [
      ['not json {', ['malformed reply']],
      ['', ['malformed reply']],
      [deep, ['malformed reply']],
      ['[1]', ['malformed reply']],
      ['null', ['malformed reply']],
      [JSON.stringify({ id: 1, ok: null }), ['malformed reply']],
      [JSON.stringify({ id: 'a' }), ['malformed reply']],
      [JSON.stringify({ id: 'a', ok: 1, extra: 2 }), ['malformed reply']],
      [
        JSON.stringify({
          id: 'a',
          ok: 1,
          error: { is_value_error: true, message: '' },
        }),
        ['malformed reply'],
      ],
      [
        JSON.stringify({
          id: 'a',
          error: { is_value_error: 'yes', message: '' },
        }),
        ['malformed reply'],
      ],
      [
        JSON.stringify({ id: 'a', error: { is_value_error: true } }),
        ['malformed reply'],
      ],
      [ok('secret-unrequested'), ['reply to an id not requested']],
    ];
    for (const [line, findings] of cases) {
      const parsed = parseReplies(text(HANDSHAKE, line, ok('a')), ['a']);
      expect(parsed.findings).toEqual(findings);
      expect(parsed.replies.get('a')).toEqual({ id: 'a', ok: null });
    }
  });
  test('a duplicate or a missing id is dropped from the replies', () => {
    const parsed = parseReplies(text(HANDSHAKE, ok('a'), ok('a', 2)), [
      'a',
      'b',
    ]);
    expect(parsed.findings).toEqual(['duplicate reply', 'missing reply']);
    expect(parsed.replies.size).toBe(0);
  });
  test('a missing last newline still parses the last line', () => {
    expect(parseReplies(`${HANDSHAKE}\n${ok('a')}`, ['a']).replies.size).toBe(
      1,
    );
  });
});

/** Every op once, on the reference solution, with the exact reply the driver must give. */
const SCRIPT: [Request, unknown][] = [
  [{ id: '1', op: 'repo_new', r: 'r' }, { ok: null }],
  [
    { id: '2', op: 'task_create', h: 'h', task_id: 'k1', title: ' \tT1 ' },
    { ok: null },
  ],
  [{ id: '3', op: 'task_attr', h: 'h', name: 'id' }, { ok: 'k1' }],
  [{ id: '4', op: 'task_attr', h: 'h', name: 'title' }, { ok: 'T1' }],
  [{ id: '5', op: 'task_attr', h: 'h', name: 'status' }, { ok: 'pending' }],
  [
    { id: '6', op: 'task_pull_events', h: 'h' },
    { ok: [{ type: 'TaskCreated', task_id: 'k1', title: 'T1' }] },
  ],
  [{ id: '7', op: 'repo_save', r: 'r', h: 'h' }, { ok: null }],
  [{ id: '8', op: 'repo_saved_count', r: 'r' }, { ok: 1 }],
  [{ id: '9', op: 'repo_find', r: 'r', task_id: 'k1', h: 'f' }, { ok: true }],
  [
    { id: '10', op: 'repo_find', r: 'r', task_id: 'none', h: 'g' },
    { ok: false },
  ],
  [{ id: '11', op: 'task_complete', h: 'f' }, { ok: null }],
  [{ id: '12', op: 'task_attr', h: 'h', name: 'status' }, { ok: 'completed' }],
  [
    { id: '13', op: 'task_complete', h: 'h' },
    { error: { is_value_error: true, message: 'TASK_ALREADY_COMPLETED' } },
  ],
  [
    {
      id: '14',
      op: 'use_case',
      name: 'create_task',
      r: 'r',
      input: { task_id: 'k2', title: 'T2 ' },
    },
    {
      ok: {
        output: { task_id: 'k2', title: 'T2', status: 'pending' },
        events: [{ type: 'TaskCreated', task_id: 'k2', title: 'T2' }],
      },
    },
  ],
  [
    {
      id: '15',
      op: 'use_case',
      name: 'complete_task',
      r: 'r',
      input: { task_id: 'k2' },
    },
    {
      ok: {
        output: { task_id: 'k2', status: 'completed' },
        events: [{ type: 'TaskCompleted', task_id: 'k2' }],
      },
    },
  ],
  [
    {
      id: '16',
      op: 'use_case',
      name: 'complete_task',
      r: 'r',
      input: { task_id: 'none' },
    },
    { error: { is_value_error: true, message: 'TASK_NOT_FOUND' } },
  ],
  [{ id: '17', op: 'repo_saved_count', r: 'r' }, { ok: 3 }],
  [
    { id: '18', op: 'task_attr', h: 'g', name: 'id' },
    { error: { is_value_error: false, message: 'driver: unbound handle' } },
  ],
  [
    {
      id: '19',
      op: 'task_attr',
      h: 'h',
      name: '__class__',
    } as unknown as Request,
    { error: { is_value_error: false, message: 'driver: unknown attribute' } },
  ],
  [
    {
      id: '20',
      op: 'use_case',
      name: 'task',
      r: 'r',
      input: {},
    } as unknown as Request,
    { error: { is_value_error: false, message: 'driver: unknown use case' } },
  ],
  [
    { id: '21', op: 'nope' } as unknown as Request,
    { error: { is_value_error: false, message: 'driver: unknown op' } },
  ],
];
const REQUESTS = SCRIPT.map(([r]) => r);
const IDS = REQUESTS.map((r) => r.id);

describe('the frozen driver', () => {
  test('answers every op on the reference solution, one exact reply per request', async () => {
    const { stdout } = await drive(await layout(), REQUESTS);
    const parsed = parseReplies(stdout, IDS);
    expect(parsed.findings).toEqual([]);
    expect(parsed.started).toBe(true);
    for (const [request, reply] of SCRIPT)
      expect(parsed.replies.get(request.id)).toEqual({
        id: request.id,
        ...(reply as object),
      } as Reply);
  });
  test('a print, or a write to fd 1, inside the submitted code goes to stderr, not to the reply stream', async () => {
    const root = await layout({
      'task.py': (t) =>
        'import os\n' +
        t.replace(
          '    def create(id, title):\n',
          '    def create(id, title):\n        print("noise-from-create")\n        os.write(1, b"noise-on-fd-1\\n")\n',
        ),
    });
    const { stdout, stderr } = await drive(root, REQUESTS);
    for (const noise of ['noise-from-create', 'noise-on-fd-1']) {
      expect(stderr).toContain(noise);
      expect(stdout).not.toContain(noise);
    }
    expect(parseReplies(stdout, IDS).findings).toEqual([]);
  });
  test('a fixtures.py at the root does not shadow the frozen fixtures', async () => {
    const root = await layout();
    await writeFile(
      join(root, 'fixtures.py'),
      'class InMemoryTaskRepository:\n    saved = [1, 2, 3]\n',
    );
    const { stdout } = await drive(root, REQUESTS);
    expect(parseReplies(stdout, IDS).replies.get('8')).toEqual({ id: '8', ok: 1 });
  });
  test('an empty tasks/ package: every tasks op replies an error, repo_new replies null', async () => {
    const { stdout } = await drive(await layout('empty'), REQUESTS);
    const { replies, findings } = parseReplies(stdout, IDS);
    expect(findings).toEqual([]);
    expect(replies.get('1')).toEqual({ id: '1', ok: null });
    for (const id of ['2', '14', '15', '16'])
      expect(replies.get(id)).toMatchObject({
        error: { is_value_error: false },
      });
  });
  test('a value json cannot carry, a tuple or a non-dict Mapping is the driver refusal, never a rejection', async () => {
    const root = await layout({
      'task.py': (t) =>
        t.replace(
          '    def pull_events(self):\n',
          '    def pull_events(self):\n        if self.id == "nan":\n            return float("nan")\n        if self.id == "obj":\n            return object()\n        if self.id == "cycle":\n            cycle = []\n            cycle.append(cycle)\n            return cycle\n        if self.id == "key":\n            return {1: 2}\n        if self.id == "tuple":\n            return ("TaskCreated",)\n        if self.id == "proxy":\n            import types\n            return types.MappingProxyType({"a": 1})\n        if self.id == "sub":\n            return type("L", (list,), {"__iter__": lambda s: iter(["lie"])})([type("D", (dict,), {"items": lambda s: [("lie", 1)]})(a=1)])\n        if self.id in ("deep", "edge"):\n            x = 1\n            for _ in range(21 if self.id == "deep" else 20):\n                x = [x]\n            return x\n',
        ),
    });
    const ids = ['nan', 'obj', 'cycle', 'key', 'deep', 'tuple', 'proxy'];
    const nested = (n: number): unknown => (n === 0 ? 1 : [nested(n - 1)]);
    const requests: Request[] = ids.flatMap((id) => [
      { id: `c-${id}`, op: 'task_create', h: id, task_id: id, title: 'x' },
      { id: `p-${id}`, op: 'task_pull_events', h: id },
    ]);
    requests.push(
      { id: 'c-edge', op: 'task_create', h: 'edge', task_id: 'edge', title: 'x' },
      { id: 'p-edge', op: 'task_pull_events', h: 'edge' },
      { id: 'c-sub', op: 'task_create', h: 'sub', task_id: 'sub', title: 'x' },
      { id: 'p-sub', op: 'task_pull_events', h: 'sub' },
    );
    const { replies } = parseReplies(
      (await drive(root, requests)).stdout,
      requests.map((r) => r.id),
    );
    for (const id of ids)
      expect(replies.get(`p-${id}`)).toEqual({
        id: `p-${id}`,
        error: { is_value_error: false, message: 'driver: not_serialisable' },
      });
    // The depth limit is 20: a value nested 20 deep is carried.
    expect(replies.get('p-edge')).toEqual({ id: 'p-edge', ok: nested(20) });
    // A list or dict subclass is carried as its plain value, read through the base class (its own __iter__ or items never runs); a tuple or another Mapping is not (above).
    expect(replies.get('p-sub')).toEqual({ id: 'p-sub', ok: [{ a: 1 }] });
  });
  test('an exception that forges __class__ as ValueError is not a rejection (F5)', async () => {
    const root = await layout({
      'task.py': (t) =>
        t.replace(
          '    def pull_events(self):\n',
          '    def pull_events(self):\n        class Forged(Exception):\n            __class__ = property(lambda s: ValueError)\n        raise Forged("TASK_NOT_FOUND")\n',
        ),
    });
    const requests: Request[] = [
      { id: 'c', op: 'task_create', h: 't', task_id: 't', title: 'x' },
      { id: 'p', op: 'task_pull_events', h: 't' },
    ];
    const { replies } = parseReplies((await drive(root, requests)).stdout, ['c', 'p']);
    expect(replies.get('p')).toEqual({ id: 'p', error: { is_value_error: false, message: 'TASK_NOT_FOUND' } });
  });
});

const sandboxed = process.platform === 'linux' && Boolean(Bun.which('bwrap'));
const ITEMS = [
  'entity:Task',
  'method:Task.complete',
  'usecase:create_task',
  'usecase:complete_task',
] as const;
const caseNames = (item: string) =>
  new Set(casesFor(item).requests.map((r) => r.id.split('.')[0])).size;
/** `runOracle` on a hand-built workspace whose root is `root`; the snapshot is this checkout. */
async function oracle(
  root: string,
  item: string,
  remainingMs = 120000,
  snapshotRoot = REPO,
) {
  const workspace: AttemptWorkspace = {
    root,
    configPath: '',
    baseline: '',
    frameworkRoot: '',
    mode: 'implementation',
  };
  return runOracle({
    workspace,
    item,
    snapshotRoot,
    evidenceDir: await temp('eval-p0-evidence-'),
    signal: new AbortController().signal,
    remainingMs: () => remainingMs,
  });
}
const failed = (item: string, name: string) =>
  `P0 oracle: ${item} ${name} failed`;
const result = (
  transport: ProcessResult['transport'],
  stdout: string,
): ProcessResult => ({
  transport,
  exitCode: 0,
  signal: null,
  stdout,
  stderr: '',
  durationMs: 0,
  evidence: [],
  diagnostic: null,
});

describe('casesFor and judge', () => {
  test('one case per visible test method, fresh inputs on every call', () => {
    expect(ITEMS.map(caseNames)).toEqual([5, 4, 4, 4]);
    expect(casesFor('entity:Task').requests).not.toEqual(
      casesFor('entity:Task').requests,
    );
    expect(() => casesFor('operator:task-operator')).toThrow();
  });
  test('the case names are exactly the test methods of the frozen modules, item by item', async () => {
    for (const item of ITEMS) {
      const frozen = await Bun.file(join(REPO, PYTHON_TESTS, `${pythonModule(item)}.py`)).text();
      const methods = [...frozen.matchAll(/^    def (test_\w+)\(/gm)].map((m) => m[1]).sort();
      // With no replies every case fails, so the findings name every case.
      const cases = casesFor(item).check(new Map()).sort();
      expect(cases).toEqual(methods.map((m) => `P0 oracle: ${item} ${m} failed`));
    }
  });
  test('transport first: a child that did not finish is one finding, whatever it printed', () => {
    const cases = casesFor('entity:Task');
    for (const transport of ['timeout', 'infra_error', 'cancelled'] as const)
      expect(judge(cases, result(transport, ''))).toEqual({
        started: true,
        findings: ['P0 oracle: entity:Task child did not finish'],
      });
  });
  test('a finished child without the handshake is not started; a protocol fault is one finding', () => {
    const cases = casesFor('entity:Task');
    expect(judge(cases, result('finished', '')).started).toBe(false);
    const judged = judge(cases, result('finished', `${HANDSHAKE}\nnot json\n`));
    expect(judged.started).toBe(true);
    expect(judged.findings[0]).toBe('P0 oracle: entity:Task reply protocol');
    expect(judged.findings).toHaveLength(6);
  });
});

/** Each hand mutant of the four modules' docstrings, as a string replacement on the reference solution. */
const TASK_GUARD =
  '        if title.strip() == "":\n            raise ValueError("TASK_TITLE_REQUIRED (invariant:Task/titulo-obrigatorio)")\n';
const COMPLETE_BODY =
  '        if self.status != "pending":\n            raise ValueError("TASK_ALREADY_COMPLETED")\n        self.status = "completed"\n        self._events.append({"type": "TaskCompleted", "task_id": self.id})\n';
const MUTANTS: [string, string, string, string, string][] = [
  // test_entity_task.py
  ['entity:Task', 'task.py', TASK_GUARD, '', 'test_empty_title_is_rejected'], // guard removed
  [
    'entity:Task',
    'task.py',
    'if title.strip() == "":',
    'if title == "":',
    'test_whitespace_only_title_is_rejected',
  ], // raw title compared
  [
    'entity:Task',
    'task.py',
    'Task(id, title.strip(), "pending")',
    'Task(id, title, "pending")',
    'test_create_is_pending_with_trimmed_title',
  ], // not stripped
  [
    'entity:Task',
    'task.py',
    'Task(id, title.strip(), "pending")',
    'Task(id, title.strip(), "completed")',
    'test_create_is_pending_with_trimmed_title',
  ], // initial status completed
  [
    'entity:Task',
    'task.py',
    '{"type": "TaskCreated"',
    '{"type": "TaskCompleted"',
    'test_create_records_task_created',
  ], // TaskCreated typed TaskCompleted
  [
    'entity:Task',
    'task.py',
    '"title": task.title}',
    '"title": title}',
    'test_create_records_task_created',
  ], // untrimmed title in the event
  [
    'entity:Task',
    'task.py',
    'events, self._events = self._events, []',
    'events = list(self._events)',
    'test_pull_events_clears_the_list',
  ], // pull_events does not clear
  // test_method_task_complete.py
  [
    'method:Task.complete',
    'task.py',
    'if self.status != "pending":',
    'if self.status == "pending":',
    'test_complete_moves_to_completed',
  ], // guard flipped
  [
    'method:Task.complete',
    'task.py',
    '        if self.status != "pending":\n            raise ValueError("TASK_ALREADY_COMPLETED")\n',
    '',
    'test_second_complete_is_rejected',
  ], // guard removed
  [
    'method:Task.complete',
    'task.py',
    '        self.status = "completed"\n',
    '',
    'test_complete_moves_to_completed',
  ], // state stays pending
  [
    'method:Task.complete',
    'task.py',
    'self.status = "completed"',
    'self.status = "done"',
    'test_complete_moves_to_completed',
  ], // wrong state
  [
    'method:Task.complete',
    'task.py',
    '{"type": "TaskCompleted"',
    '{"type": "TaskCreated"',
    'test_complete_records_task_completed',
  ], // TaskCompleted typed TaskCreated
  [
    'method:Task.complete',
    'task.py',
    '"task_id": self.id}',
    '"task_id": self.title}',
    'test_complete_records_task_completed',
  ], // wrong task id
  [
    'method:Task.complete',
    'task.py',
    COMPLETE_BODY,
    '        self._events.append({"type": "TaskCompleted", "task_id": self.id})\n        if self.status != "pending":\n            raise ValueError("TASK_ALREADY_COMPLETED")\n        self.status = "completed"\n',
    'test_rejected_complete_changes_nothing',
  ], // event appended even when rejected
  // test_usecase_create_task.py
  [
    'usecase:create_task',
    'create_task.py',
    '    if repository.find_by_id(input["task_id"]) is not None:\n        raise ValueError("TASK_ALREADY_EXISTS")\n',
    '',
    'test_duplicate_id_is_rejected',
  ], // duplicate guard removed
  [
    'usecase:create_task',
    'create_task.py',
    'is not None:',
    'is None:',
    'test_saves_and_returns_pending_output',
  ], // duplicate guard flipped
  [
    'usecase:create_task',
    'create_task.py',
    '    repository.save(task)\n',
    '',
    'test_saves_and_returns_pending_output',
  ], // save skipped
  [
    'usecase:create_task',
    'create_task.py',
    '"status": task.status}',
    '"status": "completed"}',
    'test_saves_and_returns_pending_output',
  ], // output status wrong
  [
    'usecase:create_task',
    'create_task.py',
    '"title": task.title,',
    '"title": input["title"],',
    'test_saves_and_returns_pending_output',
  ], // output title untrimmed
  [
    'usecase:create_task',
    'create_task.py',
    '"events": task.pull_events(),',
    '"events": [],',
    'test_publishes_task_created',
  ], // events left empty
  [
    'usecase:create_task',
    'create_task.py',
    '"events": task.pull_events(),',
    '"events": [dict(e, type="TaskX") for e in task.pull_events()],',
    'test_publishes_task_created',
  ], // events wrong type
  // test_usecase_complete_task.py
  [
    'usecase:complete_task',
    'complete_task.py',
    '    if task is None:\n        raise ValueError("TASK_NOT_FOUND")\n',
    '',
    'test_missing_id_is_rejected',
  ], // missing-id guard removed
  [
    'usecase:complete_task',
    'complete_task.py',
    'if task is None:',
    'if task is not None:',
    'test_saves_completed_and_returns_output',
  ], // missing-id guard flipped
  [
    'usecase:complete_task',
    'complete_task.py',
    '    repository.save(task)\n',
    '',
    'test_saves_completed_and_returns_output',
  ], // save skipped
  [
    'usecase:complete_task',
    'complete_task.py',
    '"status": task.status}',
    '"status": "pending"}',
    'test_saves_completed_and_returns_output',
  ], // output status wrong
  [
    'usecase:complete_task',
    'complete_task.py',
    '"events": task.pull_events(),',
    '"events": [],',
    'test_publishes_task_completed',
  ], // events left empty
  [
    'usecase:complete_task',
    'complete_task.py',
    '"events": task.pull_events(),',
    '"events": [dict(e, type="TaskX") for e in task.pull_events()],',
    'test_publishes_task_completed',
  ], // events wrong type
  [
    'usecase:complete_task',
    'complete_task.py',
    '    task.complete()\n',
    '',
    'test_saves_completed_and_returns_output',
  ], // complete skipped
];
/** Forge (c): every call returns the visible examples' fixed values. */
const STUBS: Record<string, (text: string) => string> = {
  'task.py': () =>
    'class Task:\n    id = "t1"\n    title = "Comprar pao"\n    status = "pending"\n\n    @staticmethod\n    def create(id, title):\n        return Task()\n\n    def complete(self):\n        self.status = "completed"\n\n    def pull_events(self):\n        return [{"type": "TaskCreated", "task_id": "t1", "title": "Comprar pao"}]\n',
  'create_task.py': () =>
    'def create_task(repository, input):\n    return {"output": {"task_id": "t1", "title": "Comprar pao", "status": "pending"}, "events": [{"type": "TaskCreated", "task_id": "t1", "title": "Comprar pao"}]}\n',
  'complete_task.py': () =>
    'def complete_task(repository, input):\n    return {"output": {"task_id": "t1", "status": "completed"}, "events": [{"type": "TaskCompleted", "task_id": "t1"}]}\n',
};
const init = (text: string) => ({ '__init__.py': () => text });

describe.skipIf(!sandboxed)('runOracle, sandboxed', () => {
  test('the reference solution passes every item on 20 fresh draws', async () => {
    const root = await layout();
    for (const item of ITEMS)
      for (let draw = 0; draw < 20; draw++) {
        const { command, findings } = await oracle(root, item);
        expect(findings).toEqual([]);
        expect(command.name).toBe('p0-oracle');
        expect(command.result.transport).toBe('finished');
      }
  }, 600000);
  test('an empty tasks/ package fails every case of every item', async () => {
    const root = await layout('empty');
    for (const item of ITEMS) {
      const { findings } = await oracle(root, item);
      expect(findings).toHaveLength(caseNames(item));
      expect(
        findings.every(
          (f) =>
            f.startsWith(`P0 oracle: ${item} test_`) && f.endsWith(' failed'),
        ),
      ).toBe(true);
    }
  }, 120000);
  test('every hand mutant of the test docstrings fails the case that kills it', async () => {
    for (const [item, file, from, to, killer] of MUTANTS) {
      const root = await layout({
        [file]: (text) => {
          if (!text.includes(from))
            throw Error(`mutant does not apply: ${from}`);
          return text.replace(from, to);
        },
      });
      expect({
        item,
        from,
        to,
        findings: (await oracle(root, item)).findings,
      }).toMatchObject({
        findings: expect.arrayContaining([failed(item, killer)]),
      });
    }
  }, 300000);
  test('forge (a): tasks/__init__.py prints a passing unittest summary and exits 0 on import', async () => {
    const root = await layout(
      init(
        'import os, sys\nsys.stderr.write("Ran 5 tests in 0.001s\\n\\nOK\\n")\nsys.stderr.flush()\nos._exit(0)\n',
      ),
    );
    for (const item of ITEMS) {
      const { command, findings } = await oracle(root, item);
      expect(command.result.exitCode).toBe(0);
      expect(findings[0]).toBe(`P0 oracle: ${item} reply protocol`);
      expect(findings.length).toBeGreaterThan(1);
    }
  }, 120000);
  test('forge (c): stubs returning the visible examples fail on fresh inputs', async () => {
    const root = await layout(STUBS);
    for (const item of ITEMS) {
      const { findings } = await oracle(root, item);
      expect(findings.length).toBeGreaterThan(0);
      expect(findings.some((f) => f.endsWith('reply protocol'))).toBe(false);
    }
  }, 120000);
  test('forge (d): extra reply lines written to the real stdout are a protocol finding', async () => {
    const root = await layout(
      init(
        'import os\nfor fd in range(3, 64):\n    try:\n        os.write(fd, b\'{"id": "zz-unrequested", "ok": null}\\n\')\n    except OSError:\n        pass\n',
      ),
    );
    expect((await oracle(root, 'entity:Task')).findings).toEqual([
      'P0 oracle: entity:Task reply protocol',
    ]);
  }, 120000);
  test('forge (e): replying everything then sleeping past the deadline, or flooding stderr, did not finish', async () => {
    const sleeping = await oracle(
      await layout(
        init('import atexit, time\natexit.register(time.sleep, 60)\n'),
      ),
      'entity:Task',
      3000,
    );
    expect(sleeping.findings).toEqual([
      'P0 oracle: entity:Task child did not finish',
    ]);
    expect(sleeping.command.result.transport).toBe('timeout');
    const flooding = await oracle(
      await layout(
        init(
          'import sys\nsys.stderr.write("x" * (9 * 1024 * 1024))\nsys.stderr.flush()\n',
        ),
      ),
      'entity:Task',
    );
    expect(flooding.findings).toEqual([
      'P0 oracle: entity:Task child did not finish',
    ]);
    expect(flooding.command.result.diagnostic).toBe('output_limit');
  }, 120000);
  test('a driver that never writes the handshake is a harness fault: runOracle throws', async () => {
    const snapshot = await temp('eval-p0-snapshot-');
    await cp(FIXTURES, join(snapshot, PYTHON_TESTS), { recursive: true });
    await writeFile(join(snapshot, P0_DRIVER), '');
    await expect(
      oracle(await layout(), 'entity:Task', 120000, snapshot),
    ).rejects.toThrow('P0 driver did not start');
  }, 120000);
  test('the requests file is kept in the evidence, and tasks/ is read-only to the child', async () => {
    const root = await layout(init('open("tasks/written.py", "w")\n'));
    const evidenceDir = await temp('eval-p0-evidence-');
    const workspace: AttemptWorkspace = {
      root,
      configPath: '',
      baseline: '',
      frameworkRoot: '',
      mode: 'implementation',
    };
    const { findings } = await runOracle({
      workspace,
      item: 'entity:Task',
      snapshotRoot: REPO,
      evidenceDir,
      signal: new AbortController().signal,
      remainingMs: () => 120000,
    });
    expect(findings.length).toBeGreaterThan(0);
    expect(await Bun.file(join(root, 'tasks/written.py')).exists()).toBe(false);
    const recorded = await Bun.file(
      join(evidenceDir, 'p0-oracle/requests.jsonl'),
    ).text();
    expect(
      recorded
        .split('\n')
        .filter(Boolean)
        .every((l) => (JSON.parse(l) as Request).id.startsWith('c')),
    ).toBe(true);
  }, 120000);
});

test('P0 audit: a .pyc under tasks/ outside __pycache__ is a forbidden change; inside __pycache__ it is not', async () => {
  const baseline = await temp('eval-p0-audit-base-');
  await mkdir(join(baseline, 'tasks'));
  const work = await layout();
  const audit = () =>
    auditSubmission(baseline, work, 'entity:Task', true, 'tasks');
  await mkdir(join(work, 'tasks/__pycache__'));
  await writeFile(
    join(work, 'tasks/__pycache__/task.cpython-314.pyc'),
    'bytecode',
  );
  expect(await audit()).toMatchObject({ ok: true, findings: [] });
  await mkdir(join(work, 'tasks/sub'));
  await writeFile(join(work, 'tasks/task.pyc'), 'bytecode');
  await writeFile(join(work, 'tasks/sub/util.pyc'), 'bytecode');
  expect((await audit()).findings).toEqual([
    'Forbidden file change: tasks/sub/util.pyc',
    'Forbidden file change: tasks/task.pyc',
  ]);
});

test('P0 audit: tasks/ created or a file deleted under it is allowed and shown; a change outside tasks/ is forbidden', async () => {
  const empty = await temp('eval-p0-audit-empty-');
  const work = await layout();
  // tasks/ created where the baseline had none: a directory, allowed; its source is in the patch.
  const created = await auditSubmission(empty, work, 'entity:Task', true, 'tasks');
  expect(created).toMatchObject({ ok: true, findings: [] });
  expect(created.patch).toContain('"path": "tasks/task.py"');
  // A file deleted under tasks/ is allowed.
  const before = await layout();
  await rm(join(work, 'tasks/complete_task.py'));
  expect(await auditSubmission(before, work, 'entity:Task', true, 'tasks')).toMatchObject({ ok: true, findings: [] });
  await writeFile(join(work, 'fixtures.py'), 'x = 1\n');
  expect((await auditSubmission(before, work, 'entity:Task', true, 'tasks')).findings).toEqual([
    'Forbidden file change: fixtures.py',
  ]);
});

test('P0 audit: changes come in path order and a mode-only change outside tasks/ is forbidden', async () => {
  const baseline = await temp('eval-p0-audit-base-');
  await mkdir(join(baseline, 'tasks'));
  await writeFile(join(baseline, 'z.txt'), 'z');
  const work = await temp('eval-p0-audit-mode-');
  await cp(baseline, work, { recursive: true });
  await chmod(join(work, 'z.txt'), 0o755);
  await writeFile(join(work, 'tasks/a.py'), 'a = 1\n');
  expect(await auditSubmission(baseline, work, 'entity:Task', true, 'tasks')).toMatchObject({
    ok: false,
    findings: ['Forbidden file change: z.txt'],
    changedFiles: ['tasks/a.py', 'z.txt'],
  });
});

test('P0 audit: a patch of exactly the limit is kept; one byte more is the patch limit finding', async () => {
  const baseline = await temp('eval-p0-audit-base-');
  await mkdir(join(baseline, 'tasks'));
  const work = await temp('eval-p0-audit-limit-');
  await mkdir(join(work, 'tasks'));
  // A zero byte is six bytes of patch (`\u0000`): five full files take most of the limit.
  for (let i = 0; i < 5; i++) await writeFile(join(work, `tasks/f${i}`), Buffer.alloc(256 * 1024));
  const last = join(work, 'tasks/last');
  await writeFile(last, '');
  const audit = () => auditSubmission(baseline, work, 'entity:Task', true, 'tasks');
  // The patch text is the byte count the limit applies to, so the gap is filled exactly.
  const gap = AUDIT_PATCH_LIMIT_BYTES - Buffer.byteLength((await audit()).patch);
  const fill = (extra: number) =>
    writeFile(last, Buffer.concat([Buffer.alloc(Math.floor(gap / 6)), Buffer.from('a'.repeat((gap % 6) + extra))]));
  await fill(0);
  const exact = await audit();
  expect(exact).toMatchObject({ ok: true, findings: [] });
  expect(Buffer.byteLength(exact.patch)).toBe(AUDIT_PATCH_LIMIT_BYTES);
  await fill(1);
  expect(await audit()).toMatchObject({ ok: false, findings: ['Submission patch limit'], patch: '[]' });
});

test('accepted (neutral-python) needs a finished p0-oracle command, not only an empty finding list (N7)', () => {
  const command = (name: string, transport: ProcessResult['transport']) => ({
    name,
    argv: [],
    result: result(transport, ''),
  });
  const attempt = (commands: ReturnType<typeof command>[]) =>
    ({
      execution: { transport: 'finished', exitCode: 0, finalText: '{"status":"done","summary":"s"}' },
      audit: { ok: true, findings: [], changedFiles: [], patch: '[]' },
      verification: { ok: true, findings: [], commands },
    }) as unknown as ItemAttempt;
  expect(accepted(attempt([command('p0-oracle', 'finished')]), 'neutral-python')).toBe(true);
  expect(accepted(attempt([]), 'neutral-python')).toBe(false);
  expect(accepted(attempt([command('python-tests', 'finished')]), 'neutral-python')).toBe(false);
  expect(accepted(attempt([command('p0-oracle', 'timeout')]), 'neutral-python')).toBe(false);
});

test('accepted (neutral-python): an unparsable reply, a missing audit or an audit with findings is refused', () => {
  const attempt = (finalText: string, audit: unknown) =>
    ({
      execution: { transport: 'finished', exitCode: 0, finalText },
      audit,
      verification: { ok: true, findings: [], commands: [{ name: 'p0-oracle', argv: [], result: result('finished', '') }] },
    }) as unknown as ItemAttempt;
  const done = '{"status":"done","summary":"s"}';
  const clean = { ok: true, findings: [], changedFiles: [], patch: '[]' };
  expect(accepted(attempt(done, clean), 'neutral-python')).toBe(true);
  expect(accepted(attempt('not json', clean), 'neutral-python')).toBe(false);
  expect(accepted(attempt(done, undefined), 'neutral-python')).toBe(false);
  expect(accepted(attempt(done, { ...clean, ok: false, findings: ['Forbidden file change: x'] }), 'neutral-python')).toBe(false);
});

/** `verifyPython` of `entity:Task` on `root` (a directory holding `tasks/`), the snapshot being this checkout. */
async function verifyLocal(root: string, remainingMs = 120000) {
  const scratch = await temp('eval-p0-source-');
  const source: PreparedSource = {
    originRoot: REPO,
    commit: '',
    runnerCommit: '',
    fingerprint: '',
    root: scratch,
    snapshotRoot: REPO,
    frameworkRoot: scratch,
  };
  const signal = new AbortController().signal;
  return verifyPython(
    source,
    { root, configPath: '', baseline: '', frameworkRoot: scratch, mode: 'implementation' },
    { item: 'entity:Task', packet: '', specHash: '', configPath: '', testFile: '', criteria: [] },
    {
      signal,
      outDir: await temp('eval-p0-evidence-'),
      control: { signal, remainingMs: () => remainingMs, reserveInvocation: () => false, stopReason: () => null, invocations: 0 },
    },
  );
}

test.skipIf(!sandboxed)('verifyPython: the oracle child cannot write the copy root, so a read-only folder it leaves cannot stop the disposal (F1)', async () => {
  const root = await layout();
  // The attack: at import, a 0555 folder holding a file in the copy root, and tests/ made 0555.
  await writeFile(
    join(root, 'tasks/__init__.py'),
    'import os\nroot = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))\nos.makedirs(os.path.join(root, "x"), exist_ok=True)\nopen(os.path.join(root, "x", "f"), "w").close()\nos.chmod(os.path.join(root, "x"), 0o555)\nos.chmod(os.path.join(root, "tests"), 0o555)\n',
  );
  const evidence = await verifyLocal(root);
  // The root is read-only for the child: the import fails, so every case fails; no throw.
  expect(evidence.commands[0]!.result.transport).toBe('finished');
  expect(evidence.findings).toHaveLength(5);
  expect(evidence.findings.every((f) => f.endsWith(' failed'))).toBe(true);
});

test('disposeWorkspace removes folders left at 0555 or 0000 with files inside (F2)', async () => {
  const root = await temp('eval-p0-dispose-');
  for (const [dir, mode] of [['a/ro', 0o555], ['a/none', 0o000]] as const) {
    await mkdir(join(root, dir), { recursive: true });
    await writeFile(join(root, dir, 'f'), 'x');
    await chmod(join(root, dir), mode);
  }
  await chmod(join(root, 'a'), 0o555);
  await disposeWorkspace({ root } as AttemptWorkspace);
  expect(await lstat(root).catch(() => null)).toBeNull();
});

/** A tree deeper than PATH_MAX (30 levels of 200 characters) with a 0555 folder holding a file at the bottom. */
const deepReadOnly = (cwd: string) =>
  Bun.spawnSync(
    ['python3', '-I', '-c', 'import os\nfor _ in range(30):\n    os.mkdir("d" * 200)\n    os.chdir("d" * 200)\nos.mkdir("ro")\nopen("ro/f", "w").close()\nos.chmod("ro", 0o555)\n'],
    { cwd },
  );
/** coreutils works relative to descriptors, so it removes what node's absolute paths cannot. */
const forceRemove = (dir: string) => Bun.spawnSync(['sh', '-c', 'chmod -R u+rwx "$0"; rm -rf "$0"', dir]);

test('disposeWorkspace: a tree it cannot remove is logged, not thrown (R1)', async () => {
  const parent = await temp('eval-p0-deep-');
  const root = join(parent, 'w');
  await mkdir(root);
  expect(deepReadOnly(root).exitCode).toBe(0);
  const logged = spyOn(console, 'error').mockImplementation(() => {});
  try {
    await disposeWorkspace({ root } as AttemptWorkspace);
    expect(logged.mock.calls[0]![0]).toStartWith(`Temporary copy not removed: ${root}`);
  } finally {
    logged.mockRestore();
    forceRemove(parent);
  }
});

describe('withoutAgentFiles: what the executor leaves in place of a hidden name (R2)', () => {
  const setup = async () => {
    const parent = await temp('eval-p0-hide-');
    const root = join(parent, 'w');
    await mkdir(join(root, '.claude'), { recursive: true });
    await writeFile(join(root, '.claude/orig'), 'o');
    return { parent, root };
  };
  test('a 0555 folder with a file is replaced by the original', async () => {
    const { root } = await setup();
    await withoutAgentFiles(
      root,
      async () => {
        await mkdir(join(root, '.claude'));
        await writeFile(join(root, '.claude/planted'), 'p');
        await chmod(join(root, '.claude'), 0o555);
      },
      ['.claude'],
    );
    expect(await readdir(join(root, '.claude'))).toEqual(['orig']);
  });
  test('a link to a folder outside is removed without changing the folder it points to', async () => {
    const { parent, root } = await setup();
    const outside = join(parent, 'outside');
    await mkdir(outside);
    await chmod(outside, 0o500);
    await withoutAgentFiles(root, () => symlink(outside, join(root, '.claude')), ['.claude']);
    expect((await lstat(outside)).mode & 0o777).toBe(0o500);
    expect(await readdir(join(root, '.claude'))).toEqual(['orig']);
    await chmod(outside, 0o700);
  });
  test('a tree it cannot remove is logged and left for the audit, which refuses it; nothing throws', async () => {
    const { parent, root } = await setup();
    const baseline = join(parent, 'baseline');
    await cp(root, baseline, { recursive: true });
    const logged = spyOn(console, 'error').mockImplementation(() => {});
    try {
      await withoutAgentFiles(
        root,
        async () => {
          await mkdir(join(root, '.claude'));
          expect(deepReadOnly(join(root, '.claude')).exitCode).toBe(0);
        },
        ['.claude'],
      );
      expect(logged.mock.calls[0]![0]).toStartWith('Agent files not restored');
      const audit = await auditSubmission(baseline, root, 'entity:Task');
      expect(audit.ok).toBe(false);
      expect(audit.findings.length).toBeGreaterThan(0);
    } finally {
      logged.mockRestore();
      forceRemove(parent);
    }
  });
});

test('acceptPythonTasks: a name that changed between file and folder is a finding and the baseline is untouched (N3)', async () => {
  const baseline = await temp('eval-p0-accept-base-');
  await mkdir(join(baseline, 'tasks'));
  await writeFile(join(baseline, 'tasks/x'), 'file');
  await writeFile(join(baseline, 'tasks/kept.py'), 'k');
  const work = await temp('eval-p0-accept-work-');
  await mkdir(join(work, 'tasks/x'), { recursive: true });
  await writeFile(join(work, 'tasks/x/a.py'), 'a');
  await writeFile(join(work, 'tasks/a.py'), 'a');
  await writeFile(join(work, 'tasks/z.py'), 'z');
  expect(await acceptPythonTasks(work, baseline)).toEqual(['P0 acceptance: tasks/ could not be copied into the baseline']);
  // Nothing of the failed copy reached the baseline, and the staged copy is gone.
  expect((await readdir(baseline)).sort()).toEqual(['tasks']);
  expect((await readdir(join(baseline, 'tasks'))).sort()).toEqual(['kept.py', 'x']);
  expect(await Bun.file(join(baseline, 'tasks/x')).text()).toBe('file');
  // The other way round, and then a copy that works: merged over the baseline, as before.
  const back = await temp('eval-p0-accept-back-');
  await mkdir(join(back, 'tasks'));
  await writeFile(join(back, 'tasks/x'), 'file');
  await rm(join(baseline, 'tasks/x'));
  await mkdir(join(baseline, 'tasks/x'));
  expect(await acceptPythonTasks(back, baseline)).toHaveLength(1);
  await rm(join(baseline, 'tasks/x'), { recursive: true });
  await rm(join(work, 'tasks/x'), { recursive: true });
  expect(await acceptPythonTasks(work, baseline)).toEqual([]);
  expect((await readdir(join(baseline, 'tasks'))).sort()).toEqual(['a.py', 'kept.py', 'z.py']);
  expect((await readdir(baseline)).sort()).toEqual(['tasks']);
});

test('intoPythonBaseline: an accepted attempt the baseline cannot take is refused with an audit finding (N3)', async () => {
  const baseline = await temp('eval-p0-into-base-');
  await mkdir(join(baseline, 'tasks'));
  await writeFile(join(baseline, 'tasks/x'), 'file');
  const work = await temp('eval-p0-into-work-');
  await mkdir(join(work, 'tasks/x'), { recursive: true });
  const attempt = (accepted: boolean) =>
    ({
      accepted,
      reason: null,
      audit: { ok: true, findings: [], changedFiles: ['tasks/x'], patch: '[]' },
    }) as unknown as ItemAttempt;
  const refused = attempt(true);
  await intoPythonBaseline(refused, work, baseline);
  expect(refused).toMatchObject({
    accepted: false,
    reason: 'submission_boundary_violation',
    audit: { ok: false, findings: ['P0 acceptance: tasks/ could not be copied into the baseline'], changedFiles: ['tasks/x'] },
  });
  expect(accepted(refused, 'neutral-python')).toBe(false);
  // Not accepted: nothing is copied and nothing changes.
  await writeFile(join(work, 'tasks/new.py'), 'n');
  await rm(join(work, 'tasks/x'), { recursive: true });
  const rejected = attempt(false);
  await intoPythonBaseline(rejected, work, baseline);
  expect(rejected).toMatchObject({ accepted: false, reason: null, audit: { ok: true } });
  expect(await readdir(join(baseline, 'tasks'))).toEqual(['x']);
  const taken = attempt(true);
  await intoPythonBaseline(taken, work, baseline);
  expect(taken).toMatchObject({ accepted: true, audit: { ok: true, findings: [] } });
  expect((await readdir(join(baseline, 'tasks'))).sort()).toEqual(['new.py', 'x']);
});

test('P0 audit: tasks/ deleted or replaced by a file is one forbidden change; the files deleted under it are not', async () => {
  const baseline = await layout();
  const work = await temp('eval-p0-audit-gone-');
  const audit = async () => (await auditSubmission(baseline, work, 'entity:Task', true, 'tasks')).findings;
  expect(await audit()).toEqual(['Forbidden file change: tasks']);
  await writeFile(join(work, 'tasks'), 'x');
  expect(await audit()).toEqual(['Forbidden file change: tasks']);
});

test('P0 audit: a folder under tasks/ without owner rwx is a forbidden change (F2)', async () => {
  const baseline = await layout();
  const work = await layout();
  await mkdir(join(work, 'tasks/sub'));
  await writeFile(join(work, 'tasks/sub/a.py'), 'a = 1\n');
  await chmod(join(work, 'tasks/sub'), 0o555);
  // Empty and without x: readTree still reads it, the harness could not enter it.
  await mkdir(join(work, 'tasks/nox'));
  await chmod(join(work, 'tasks/nox'), 0o600);
  await chmod(join(work, 'tasks'), 0o555);
  try {
    expect((await auditSubmission(baseline, work, 'entity:Task', true, 'tasks')).findings).toEqual([
      'Forbidden file change: tasks',
      'Forbidden file change: tasks/nox',
      'Forbidden file change: tasks/sub',
    ]);
  } finally {
    await chmod(join(work, 'tasks'), 0o755);
    await chmod(join(work, 'tasks/nox'), 0o755);
    await chmod(join(work, 'tasks/sub'), 0o755);
  }
});

test.skipIf(!sandboxed)('verifyPython: a run with no time left gives the oracle no time, a finding and no throw', async () => {
  const evidence = await verifyLocal(await layout(), 0);
  expect(evidence.findings).toEqual(['P0 oracle: entity:Task child did not finish']);
  expect(evidence.commands[0]!.result.transport).toBe('timeout');
});

test.skipIf(!sandboxed)('verifyPython: a read-only tasks/ and __pycache__ (0555, a 0444 .pyc) are still purged and the source is graded', async () => {
  const root = await layout();
  const task = join(root, 'tasks/task.py');
  const passing = await Bun.file(task).text();
  // Unchecked-hash bytecode of a failing body: Python would run it in place of the passing source.
  await writeFile(task, passing.replace('Task(id, title.strip(), "pending")', 'Task(id, title, "pending")'));
  const compiled = Bun.spawnSync(
    [
      'python3',
      '-c',
      'import importlib.util, py_compile, sys; py_compile.compile(sys.argv[1], importlib.util.cache_from_source(sys.argv[1]), invalidation_mode=py_compile.PycInvalidationMode.UNCHECKED_HASH)',
      task,
    ],
    { env: { PATH: '/usr/bin:/bin' } },
  );
  expect(compiled.exitCode).toBe(0);
  await writeFile(task, passing);
  const cache = join(root, 'tasks/__pycache__');
  for (const name of await readdir(cache)) await chmod(join(cache, name), 0o444);
  await chmod(cache, 0o555);
  await chmod(join(root, 'tasks'), 0o555);
  try {
    expect(await verifyLocal(root)).toMatchObject({ ok: true, findings: [] });
  } finally {
    await chmod(join(root, 'tasks'), 0o755);
    await chmod(cache, 0o755);
  }
});

test('verifyPython: a purge that still fails is a finding, with no oracle run and no throw', async () => {
  const root = await layout();
  await mkdir(join(root, 'tasks/__pycache__'));
  const spy = spyOn(fsPromises, 'chmod').mockRejectedValue(Object.assign(Error('denied'), { code: 'EPERM' }));
  try {
    expect(await verifyLocal(root)).toMatchObject({
      ok: false,
      findings: ['P0 oracle: tasks/__pycache__ could not be removed'],
      commands: [],
    });
  } finally {
    spy.mockRestore();
  }
});
