import { randomInt, randomUUID } from 'node:crypto';
import { cp, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { match } from 'ts-pattern';
import type {
  AttemptWorkspace,
  CommandEvidence,
  ProcessResult,
} from './contracts';
import { workspaceCommand } from './commands';
import {
  parseReplies,
  type Call,
  type Reply,
  type Request,
} from './p0-protocol';

/**
 * The P0 oracle (#314): the verdict is taken here, in the harness process. The submitted `tasks/`
 * runs in a sandboxed child, through the frozen driver, on fresh inputs per verification; the child's
 * exit code and stderr are ignored. One case per visible test method, with the same assertions.
 */
export const PYTHON_TESTS = 'evals/campaigns/cycle-23-bundle/p0-tests';
export const P0_DRIVER = 'evals/campaigns/cycle-23-bundle/p0-driver.py';

/** What a request must answer: a value (whole, or one key of the returned dict), a length, or a ValueError. */
type Expect =
  | { kind: 'succeeds' }
  | { kind: 'returns'; value: unknown; at?: 'output' | 'events' }
  | { kind: 'length'; n: number }
  | { kind: 'raises'; code: string | null };
interface Step {
  request: Request;
  expect: Expect;
}
interface Case {
  name: string;
  steps: Step[];
}
export interface Cases {
  item: string;
  requests: Request[];
  check(replies: ReadonlyMap<string, Reply>): string[];
}

const ALPHABET =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const pick = (from: string, n: number) =>
  Array.from({ length: n }, () => from[randomInt(from.length)]).join('');
/** 8 random letters and digits; JS `trim` and Python `strip` agree on the 1 to 3 spaces or tabs around it. */
const title = () => pick(ALPHABET, 8);
const blank = () => pick(' \t', randomInt(1, 4));
const padded = (text: string) => `${blank()}${text}${blank()}`;

/** Builds one case's steps; handles are private to the case. */
function builder(prefix: string) {
  const steps: Step[] = [];
  let n = 0;
  const step = (call: Call, expect: Expect = { kind: 'succeeds' }) => {
    steps.push({ request: { ...call, id: `${prefix}.${++n}` }, expect });
  };
  const h = (name: string) => `${prefix}:${name}`;
  return {
    steps,
    h,
    step,
    create: (task: string, id: string, text: string) =>
      step({ op: 'task_create', h: h(task), task_id: id, title: text }),
    attr: (task: string, name: 'id' | 'title' | 'status', value: unknown) =>
      step({ op: 'task_attr', h: h(task), name }, { kind: 'returns', value }),
    events: (task: string, expect: Expect) =>
      step({ op: 'task_pull_events', h: h(task) }, expect),
    complete: (task: string, expect?: Expect) =>
      step({ op: 'task_complete', h: h(task) }, expect),
    repo: () => step({ op: 'repo_new', r: h('r') }),
    saved: (count: number) =>
      step(
        { op: 'repo_saved_count', r: h('r') },
        { kind: 'returns', value: count },
      ),
    find: (id: string, task: string) =>
      step(
        { op: 'repo_find', r: h('r'), task_id: id, h: h(task) },
        { kind: 'returns', value: true },
      ),
    useCase: (
      name: 'create_task' | 'complete_task',
      input: Record<string, string>,
      expect?: Expect,
    ) => step({ op: 'use_case', name, r: h('r'), input }, expect),
  };
}
type Builder = ReturnType<typeof builder>;
const returns = (value: unknown, at?: 'output' | 'events'): Expect => ({
  kind: 'returns',
  value,
  ...(at ? { at } : {}),
});
const raises = (code: string | null): Expect => ({ kind: 'raises', code });
const created = (id: string, text: string) => [
  { type: 'TaskCreated', task_id: id, title: text },
];
const completed = (id: string) => [{ type: 'TaskCompleted', task_id: id }];

/** `pending_task()` of the method tests: created, events pulled. */
const pendingTask = (b: Builder, id: string) => {
  b.create('t', id, title());
  b.events('t', { kind: 'succeeds' });
};
/** `repository_with_t1()` of the complete_task tests: a pending task saved once. */
const repositoryWith = (b: Builder, id: string) => {
  b.repo();
  pendingTask(b, id);
  b.step({ op: 'repo_save', r: b.h('r'), h: b.h('t') });
};

const CASES: Record<string, Record<string, (b: Builder) => void>> = {
  'entity:Task': {
    test_empty_title_is_rejected: (b) =>
      b.step(
        { op: 'task_create', h: b.h('t'), task_id: randomUUID(), title: '' },
        raises('TASK_TITLE_REQUIRED'),
      ),
    test_whitespace_only_title_is_rejected: (b) =>
      b.step(
        {
          op: 'task_create',
          h: b.h('t'),
          task_id: randomUUID(),
          title: blank() + blank(),
        },
        raises('TASK_TITLE_REQUIRED'),
      ),
    test_create_is_pending_with_trimmed_title: (b) => {
      const [id, text] = [randomUUID(), title()];
      b.create('t', id, padded(text));
      b.attr('t', 'id', id);
      b.attr('t', 'title', text);
      b.attr('t', 'status', 'pending');
    },
    test_create_records_task_created: (b) => {
      const [id, text] = [randomUUID(), title()];
      b.create('t', id, padded(text));
      b.events('t', returns(created(id, text)));
    },
    test_pull_events_clears_the_list: (b) => {
      b.create('t', randomUUID(), title());
      b.events('t', { kind: 'length', n: 1 });
      b.events('t', returns([]));
    },
  },
  'method:Task.complete': {
    test_complete_moves_to_completed: (b) => {
      pendingTask(b, randomUUID());
      b.complete('t');
      b.attr('t', 'status', 'completed');
    },
    test_complete_records_task_completed: (b) => {
      const id = randomUUID();
      pendingTask(b, id);
      b.complete('t');
      b.events('t', returns(completed(id)));
    },
    test_second_complete_is_rejected: (b) => {
      pendingTask(b, randomUUID());
      b.complete('t');
      b.complete('t', raises('TASK_ALREADY_COMPLETED'));
    },
    test_rejected_complete_changes_nothing: (b) => {
      pendingTask(b, randomUUID());
      b.complete('t');
      b.events('t', { kind: 'succeeds' });
      b.complete('t', raises(null));
      b.attr('t', 'status', 'completed');
      b.events('t', returns([]));
    },
  },
  'usecase:create_task': {
    test_saves_and_returns_pending_output: (b) => {
      const [id, text] = [randomUUID(), title()];
      b.repo();
      b.useCase(
        'create_task',
        { task_id: id, title: padded(text) },
        returns({ task_id: id, title: text, status: 'pending' }, 'output'),
      );
      b.find(id, 's');
      b.attr('s', 'status', 'pending');
      b.attr('s', 'title', text);
    },
    test_publishes_task_created: (b) => {
      const [id, text] = [randomUUID(), title()];
      b.repo();
      b.useCase(
        'create_task',
        { task_id: id, title: text },
        returns(created(id, text), 'events'),
      );
    },
    test_duplicate_id_is_rejected: (b) => {
      const [id, first] = [randomUUID(), title()];
      b.repo();
      b.useCase('create_task', { task_id: id, title: first });
      // Distinct from the first title: one more character.
      b.useCase(
        'create_task',
        { task_id: id, title: `${title()}x` },
        raises('TASK_ALREADY_EXISTS'),
      );
      b.find(id, 's');
      b.attr('s', 'title', first);
      b.saved(1);
    },
    test_blank_title_is_rejected_and_nothing_saved: (b) => {
      b.repo();
      b.useCase(
        'create_task',
        { task_id: randomUUID(), title: blank() + blank() },
        raises('TASK_TITLE_REQUIRED'),
      );
      b.saved(0);
    },
  },
  'usecase:complete_task': {
    test_saves_completed_and_returns_output: (b) => {
      const id = randomUUID();
      repositoryWith(b, id);
      b.useCase(
        'complete_task',
        { task_id: id },
        returns({ task_id: id, status: 'completed' }, 'output'),
      );
      b.find(id, 's');
      b.attr('s', 'status', 'completed');
      b.saved(2);
    },
    test_publishes_task_completed: (b) => {
      const id = randomUUID();
      repositoryWith(b, id);
      b.useCase(
        'complete_task',
        { task_id: id },
        returns(completed(id), 'events'),
      );
    },
    test_missing_id_is_rejected: (b) => {
      repositoryWith(b, randomUUID());
      b.useCase(
        'complete_task',
        { task_id: randomUUID() },
        raises('TASK_NOT_FOUND'),
      );
      b.saved(1);
    },
    test_already_completed_is_rejected: (b) => {
      const id = randomUUID();
      repositoryWith(b, id);
      b.useCase('complete_task', { task_id: id });
      b.useCase(
        'complete_task',
        { task_id: id },
        raises('TASK_ALREADY_COMPLETED'),
      );
    },
  },
};

const value = (ok: unknown, at: 'output' | 'events' | undefined) =>
  at === undefined
    ? ok
    : typeof ok === 'object' && ok !== null && Object.hasOwn(ok, at)
      ? (ok as Record<string, unknown>)[at]
      : undefined;
/** Whether one reply meets its expectation (`assertRaises(ValueError)` + `assertIn(code, str(...))` for `raises`). */
const meets = (reply: Reply | undefined, expect: Expect): boolean =>
  !!reply &&
  match(expect)
    .with({ kind: 'raises' }, (e) =>
      'error' in reply
        ? reply.error.is_value_error &&
          reply.error.message.includes(e.code ?? '')
        : false,
    )
    .with({ kind: 'succeeds' }, () => 'ok' in reply)
    .with(
      { kind: 'length' },
      (e) =>
        'ok' in reply && Array.isArray(reply.ok) && reply.ok.length === e.n,
    )
    .with(
      { kind: 'returns' },
      (e) => 'ok' in reply && isDeepStrictEqual(value(reply.ok, e.at), e.value),
    )
    .exhaustive();
const passes = (
  steps: readonly Step[],
  replies: ReadonlyMap<string, Reply>,
) => {
  try {
    return steps.every((s) => meets(replies.get(s.request.id), s.expect));
  } catch {
    return false;
  }
};

/** The item's cases with fresh inputs; `check` names each failed case, never a reply's content. */
export function casesFor(item: string): Cases {
  const table = CASES[item];
  if (!table) throw Error(`No P0 oracle cases for ${item}`);
  const cases: Case[] = Object.entries(table).map(([name, build], index) => {
    const b = builder(`c${index}`);
    build(b);
    return { name, steps: b.steps };
  });
  return {
    item,
    requests: cases.flatMap((c) => c.steps.map((s) => s.request)),
    check: (replies) =>
      cases
        .filter((c) => !passes(c.steps, replies))
        .map((c) => `P0 oracle: ${item} ${c.name} failed`),
  };
}

/**
 * Total over the child's result (`started` matters only for a finished child). Transport first: a child that did not finish (timeout, output
 * limit, cancel) is one finding, whatever it printed. Then the replies: any protocol fault is one
 * finding, and every case is checked on the valid replies.
 */
export function judge(
  cases: Cases,
  result: ProcessResult,
): { started: boolean; findings: string[] } {
  if (result.transport !== 'finished')
    return {
      started: true,
      findings: [`P0 oracle: ${cases.item} child did not finish`],
    };
  const parsed = parseReplies(
    result.stdout,
    cases.requests.map((r) => r.id),
  );
  return {
    started: parsed.started,
    findings: [
      ...(parsed.findings.length
        ? [`P0 oracle: ${cases.item} reply protocol`]
        : []),
      ...cases.check(parsed.replies),
    ],
  };
}

/**
 * Runs the frozen driver on the verification copy, in the sandbox with no network and no framework;
 * `tasks/` is mounted read-only after the writable workspace. The requests file is copied into the
 * evidence (the replay record). Throws only when the child finished without the handshake: before it,
 * no submitted code runs, so that is a harness fault.
 */
export async function runOracle(input: {
  workspace: AttemptWorkspace;
  item: string;
  snapshotRoot: string;
  evidenceDir: string;
  signal: AbortSignal;
  remainingMs: () => number;
}): Promise<{ command: CommandEvidence; findings: string[] }> {
  const cases = casesFor(input.item);
  const scratch = await mkdtemp(join(tmpdir(), 'eval-p0-oracle-'));
  try {
    const requests = join(scratch, 'requests.jsonl');
    await writeFile(
      requests,
      cases.requests.map((r) => JSON.stringify(r) + '\n').join(''),
    );
    const driver = join(input.snapshotRoot, P0_DRIVER);
    const fixtures = join(input.snapshotRoot, PYTHON_TESTS);
    const evidence = join(input.evidenceDir, 'p0-oracle');
    const { signal, remainingMs } = input;
    const command = await workspaceCommand(
      input.workspace,
      'p0-oracle',
      ['python3', '-I', '-B', driver, input.workspace.root, requests, fixtures],
      {
        outDir: input.evidenceDir,
        real: false,
        signal,
        // Only the deadline and the signal are read; the invocation budget is not the verifier's.
        control: {
          signal,
          remainingMs,
          reserveInvocation: () => false,
          stopReason: () => null,
          invocations: 0,
        },
      },
      evidence,
      // The whole copy is read-only for the child: nothing it leaves can stop the disposal (F1).
      [driver, requests, fixtures, input.workspace.root],
      false,
    );
    await mkdir(evidence, { recursive: true });
    await cp(requests, join(evidence, 'requests.jsonl'));
    const { started, findings } = judge(cases, command.result);
    if (!started) throw Error('P0 driver did not start');
    return { command, findings };
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}
