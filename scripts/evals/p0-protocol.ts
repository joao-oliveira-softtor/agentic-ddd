import { isMatching, P } from 'ts-pattern';

/**
 * The line protocol between the P0 oracle (harness) and the frozen driver
 * (`evals/campaigns/cycle-23-bundle/p0-driver.py`). Handles `h` (task) and `r` (repository) are names
 * the harness chooses; the driver binds them to the objects it creates. A `Call` is what the driver
 * runs; a `Request` adds the id its reply carries.
 */
export type Call =
  | { op: 'repo_new'; r: string }
  | { op: 'task_create'; h: string; task_id: string; title: string }
  | { op: 'task_attr'; h: string; name: 'id' | 'title' | 'status' }
  | { op: 'task_complete'; h: string }
  | { op: 'task_pull_events'; h: string }
  | { op: 'repo_save'; r: string; h: string }
  | { op: 'repo_saved_count'; r: string }
  | { op: 'repo_find'; r: string; task_id: string; h: string }
  | {
      op: 'use_case';
      name: 'create_task' | 'complete_task';
      r: string;
      input: Record<string, string>;
    };
export type Request = { id: string } & Call;
export type Reply =
  | { id: string; ok: unknown }
  | { id: string; error: { is_value_error: boolean; message: string } };

export const HANDSHAKE = '{"handshake": "p0-driver/1"}';

const OK = { id: P.string, ok: P._ };
const ERROR = {
  id: P.string,
  error: { is_value_error: P.boolean, message: P.string },
};
const asReply = (value: unknown): Reply | null =>
  (isMatching(OK, value) || isMatching(ERROR, value)) &&
  Object.keys(value).length === 2
    ? value
    : null;
const parse = (line: string): unknown => {
  try {
    return JSON.parse(line);
  } catch {
    return undefined;
  }
};

/** The valid reply lines by requested id; a malformed line or an unrequested id adds a finding. */
function collect(
  lines: readonly string[],
  requested: ReadonlySet<string>,
  findings: Set<string>,
): Map<string, Reply[]> {
  const seen = new Map<string, Reply[]>();
  for (const line of lines) {
    const reply = asReply(parse(line));
    if (!reply) findings.add('malformed reply');
    else if (!requested.has(reply.id))
      findings.add('reply to an id not requested');
    else seen.set(reply.id, [...(seen.get(reply.id) ?? []), reply]);
  }
  return seen;
}

/**
 * Total over its input: findings name the fault only, never the line's content (they reach the
 * correction prompt). `replies` holds only the requested ids that got exactly one valid reply.
 */
export function parseReplies(
  stdout: string,
  ids: readonly string[],
): { started: boolean; replies: Map<string, Reply>; findings: string[] } {
  const lines = (stdout.endsWith('\n') ? stdout.slice(0, -1) : stdout).split(
    '\n',
  );
  const started = lines[0] === HANDSHAKE;
  const findings = new Set<string>();
  const seen = collect(started ? lines.slice(1) : [], new Set(ids), findings);
  const replies = new Map<string, Reply>();
  for (const id of ids) {
    const got = seen.get(id) ?? [];
    if (got.length === 1) replies.set(id, got[0]!);
    else findings.add(got.length ? 'duplicate reply' : 'missing reply');
  }
  return { started, replies, findings: [...findings] };
}
