import { join } from 'node:path';
import { match, P } from 'ts-pattern';
import { z } from 'zod';
import { object } from './adapters/native';
import type { AdapterResult } from './contracts';
import { readIfThere } from './value-evidence';
import type { RunRecord } from './value-record';

/** What the raw output of a run says of its money, and of why a session ended (#397). */
type Session = RunRecord['sessions'][number];

const billLine = z.union([
  z.object({
    id: z.string(),
    model: z.enum(['sonnet', 'haiku']),
    started: z.string(),
  }),
  z.object({
    id: z.string(),
    costUsd: z.number(),
    cutByTime: z.boolean(),
    model: z.enum(['sonnet', 'haiku']),
  }),
]);
/**
 * For a session that left no measure: what the design expects of a whole run of that model alone
 * (section 7). It is counted, never published as a cost.
 */
const UNMEASURED_USD = { sonnet: 3.1, haiku: 0.5 };
/** Only for the budget, a session cut by time counts twice (section 6). */
const counted = ({
  costUsd,
  cutByTime,
  model,
}: Pick<Session, 'costUsd' | 'cutByTime' | 'model'>) =>
  match([cutByTime, costUsd] as const)
    .with([true, 0], () => UNMEASURED_USD[model])
    .with([true, P._], () => 2 * costUsd)
    .with([false, P._], () => costUsd)
    .exhaustive();

export interface Bill {
  sessions: number;
  /** What was measured. */
  measuredUsd: number;
  /** What the budget takes it for. */
  countedUsd: number;
  /** The id of the last session. */
  last?: string;
}
const readLog = async (path: string) => (await readIfThere(path)) ?? '';
/** The JSON lines of a file; one cut in the middle is left out. */
export function* linesOf(text: string): Generator<Record<string, unknown>> {
  for (const line of text.split('\n'))
    try {
      const value = object(JSON.parse(line));
      if (value) yield value;
    } catch {
      // Not a whole line.
    }
}
/** `refused` says that the driver stopped the last session before it began: its line has no cost to look for. */
export async function readBill(
  outDir: string,
  refused: boolean,
): Promise<Bill> {
  const open = new Map<string, number>();
  let measuredUsd = 0;
  let countedUsd = 0;
  let sessions = 0;
  let last: string | undefined;
  for (const value of linesOf(await readLog(join(outDir, 'sessions.jsonl')))) {
    const line = billLine.parse(value);
    if ('started' in line) {
      open.set(line.id, UNMEASURED_USD[line.model]);
      last = line.id;
      sessions++;
      continue;
    }
    open.delete(line.id);
    measuredUsd += line.costUsd;
    countedUsd += counted(line);
  }
  if (refused) sessions -= open.size;
  // A session lost with the harness: nobody knows what it spent.
  else for (const reserve of open.values()) countedUsd += reserve;
  return { sessions, measuredUsd, countedUsd, last };
}

/** Error codes that are of the service, or of who may use it. Any other is about what was asked. */
const isOfService = (status: number) =>
  [401, 403, 408].includes(status) || status >= 500;
const eventsOf = async ({ evidence }: Pick<AdapterResult, 'evidence'>) => {
  const log = evidence.find((path) => path.endsWith('stdout.log'));
  return log ? [...linesOf(await readLog(log))] : [];
};
const limitOf = (event: Record<string, unknown>) =>
  object(event.rate_limit_info);

/** With no answer the CLI asks again, and then gives up: nothing comes after that but its own words. */
const endsWaiting = (events: readonly Record<string, unknown>[]) =>
  events.findLast(
    (e) =>
      e.subtype === 'api_retry' ||
      !(e.error || e.type === 'result' || e.type === 'rate_limit_event'),
  )?.subtype === 'api_retry';
/** The code of the error that ended a session. */
function errorCodeIn(events: readonly Record<string, unknown>[]) {
  const end = events.findLast((e) => e.type === 'result');
  return end?.is_error === true ? end.api_error_status : undefined;
}
/** What the service said, in the raw output of a session that did not finish. */
function causeIn(events: readonly Record<string, unknown>[]): string | null {
  const status = errorCodeIn(events);
  if (typeof status === 'number' && status !== 429)
    return isOfService(status) ? `service error: ${status}` : null;
  if (status !== 429 && !endsWaiting(events)) return null;
  return events.some((e) => limitOf(e)?.status === 'rejected')
    ? 'subscription limit'
    : 'service error: it refused, or did not answer';
}
/**
 * The cause, when a failure of the service or of the machine ended the session and not the team: the closed
 * list of section 6. The adapter gives one message for every error, so it comes from the raw output, whose
 * lines are written by the CLI: what the model says is inside them.
 */
export async function outsideCause(
  result: AdapterResult,
): Promise<string | null> {
  if (result.transport === 'finished') return null;
  const { diagnostic } = result;
  return /^(spawn_or_collection|credential_collection)/.test(diagnostic ?? '')
    ? `harness stopped: ${diagnostic}`
    : causeIn(await eventsOf(result));
}

const windowInfo = z.object({
  utilization: z.number(),
  /** In seconds. */
  resetsAt: z.number(),
});
const windows = z.object({ five_hour: windowInfo, seven_day: windowInfo });
export type Windows = z.infer<typeof windows>;
/** How much of the subscription's limits was used when a session ended, as the CLI told it. */
export async function windowsAfter(outDir: string, session: string) {
  const events = await eventsOf({
    evidence: [join(outDir, 'sessions', session, 'stdout.log')],
  });
  const told = events.map((e) => windows.safeParse(limitOf(e)?.unifiedWindows));
  return told.findLast((w) => w.success)?.data;
}
