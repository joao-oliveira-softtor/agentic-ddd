import { afterAll, describe, expect, test } from 'bun:test';
import { cp, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  HANDSHAKE,
  parseReplies,
  type Request,
} from '../scripts/evals/p0-protocol';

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
      replies: new Map<string, unknown>([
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
      });
  });
  test('a print inside the submitted code goes to stderr, not to the reply stream', async () => {
    const root = await layout({
      'task.py': (t) =>
        t.replace(
          '    def create(id, title):\n',
          '    def create(id, title):\n        print("noise-from-create")\n',
        ),
    });
    const { stdout, stderr } = await drive(root, REQUESTS);
    expect(stderr).toContain('noise-from-create');
    expect(stdout).not.toContain('noise-from-create');
    expect(parseReplies(stdout, IDS).findings).toEqual([]);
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
  test('a value json cannot carry is the driver refusal, never a rejection', async () => {
    const root = await layout({
      'task.py': (t) =>
        t.replace(
          '    def pull_events(self):\n',
          '    def pull_events(self):\n        if self.id == "nan":\n            return float("nan")\n        if self.id == "obj":\n            return object()\n        if self.id == "cycle":\n            cycle = []\n            cycle.append(cycle)\n            return cycle\n        if self.id == "key":\n            return {1: 2}\n',
        ),
    });
    const ids = ['nan', 'obj', 'cycle', 'key'];
    const requests: Request[] = ids.flatMap((id) => [
      { id: `c-${id}`, op: 'task_create', h: id, task_id: id, title: 'x' },
      { id: `p-${id}`, op: 'task_pull_events', h: id },
    ]);
    const { replies } = parseReplies(
      (await drive(root, requests)).stdout,
      requests.map((r) => r.id),
    );
    for (const id of ids)
      expect(replies.get(`p-${id}`)).toEqual({
        id: `p-${id}`,
        error: { is_value_error: false, message: 'driver: not_serialisable' },
      });
  });
});
