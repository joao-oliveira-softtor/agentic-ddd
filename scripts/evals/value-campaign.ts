import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { match } from 'ts-pattern';
import { z } from 'zod';
import { sha256 } from './isolation';
import { readBill, windowsAfter } from './value-bill';
import {
  hashOf,
  hashTree,
  readIfThere,
  writeJson,
  writeWhole,
} from './value-evidence';
import { runRecord } from './value-record';
import type { RunResult } from './value-runner';
import { SAMPLE_PROJECT, type Slot } from './value-schedule';

/**
 * The driver of the pilot and of the campaign (#397): one run at a time, in the order of the schedule. The
 * journal is all it remembers, so a run is never repeated, lost or paid for in silence, whatever stops it.
 */

/** Section 6: the only reasons to start a run again. `budget` is the driver's own stop, not a failure. */
const CAUSE =
  /^(subscription limit|service error|harness stopped|budget)(: |$)/;
const at = z.iso.datetime();
const usd = z.number().nonnegative();
const limits = {
  budgetUsd: z.number().positive(),
  lossesPerArm: z.int().nonnegative(),
};
/** A run that ended: what it left is in `runs/<slot>-<attempt>`, with its hashes next to it. */
const ending = {
  at,
  slot: z.int().positive(),
  attempt: z.int().positive(),
  sessions: z.int().nonnegative(),
  measuredUsd: usd,
  /** For the budget only. */
  countedUsd: usd,
  /** Of the list of hashes. */
  files: z.string(),
};
const journalEvent = z.discriminatedUnion('event', [
  /** What the campaign is, by the hash of `campaign.json`. */
  z.strictObject({
    event: z.literal('opened'),
    at,
    campaign: z.string(),
    ...limits,
  }),
  /** The owner answered a stop. */
  z.strictObject({
    event: z.literal('allowed'),
    at,
    reason: z.string().min(1),
    ...limits,
  }),
  z.strictObject({
    event: z.literal('started'),
    at,
    slot: z.int().positive(),
    attempt: z.int().positive(),
    block: z.int().positive(),
    project: z.string(),
    arm: z.enum(['F', 'P', 'S', 'H']),
    run: z.int().positive(),
  }),
  z.strictObject({ event: z.literal('finished'), ...ending }),
  z.strictObject({
    event: z.literal('lost'),
    cause: z.string().regex(CAUSE),
    ...ending,
  }),
  /** No run after this. */
  z.strictObject({ event: z.literal('ended'), at, reason: z.string().min(1) }),
  z.strictObject({ event: z.literal('judged'), at, files: z.string() }),
  /** The operator saw what the practice shows; without this, no sealed project is paid for. */
  z.strictObject({ event: z.literal('practice'), at }),
  /** These files of the runs have the token of that moment, which the owner has to revoke. */
  z.strictObject({
    event: z.literal('exposed'),
    at,
    files: z.array(z.string()),
  }),
  /** The first reading of a campaign, and the hash of the findings it used: no other can be used after it. */
  z.strictObject({ event: z.literal('read'), at, findings: z.string() }),
]);
export type JournalEvent = z.infer<typeof journalEvent>;
type Lost = Extract<JournalEvent, { event: 'lost' }>;
type Finished = Extract<JournalEvent, { event: 'finished' }>;

const journalPath = (folder: string) => join(folder, 'journal.jsonl');
export async function readJournal(folder: string): Promise<JournalEvent[]> {
  const text = await readFile(journalPath(folder), 'utf8');
  return text
    .trimEnd()
    .split('\n')
    .map((line) => journalEvent.parse(JSON.parse(line)));
}
/** Without the time, which the journal writes. */
type Untimed<E> = E extends unknown ? Omit<E, 'at'> : never;
export async function note(folder: string, event: Untimed<JournalEvent>) {
  const before = (await readIfThere(journalPath(folder))) ?? '';
  const line = journalEvent.parse({ ...event, at: new Date().toISOString() });
  await writeWhole(journalPath(folder), `${before}${JSON.stringify(line)}\n`);
}

export interface Place {
  slot: Slot;
  /** Its number in the order, from 1. */
  number: number;
  finished?: Finished;
  lost: Lost[];
  /** The attempt that started and has no end. */
  open?: number;
  /** Lost twice: it is not started again. */
  missing: boolean;
}
export interface State {
  places: Place[];
  budgetUsd: number;
  lossesPerArm: number;
  countedUsd: number;
  measuredUsd: number;
  /** A run of F or P lost twice, until the owner answers. */
  unanswered?: Place;
  ended?: string;
  judged?: string;
  findings?: string;
  exposed: string[];
  practiceSeen: boolean;
}
/** A run that never began a session cost nothing, and a stop of ours is not a failure. */
export const isLoss = ({ cause, sessions }: Lost) =>
  sessions > 0 && !cause.startsWith('budget');
export const lossesOf = (state: State, arm: Slot['arm']) =>
  state.places
    .filter((p) => p.slot.arm === arm)
    .flatMap((p) => p.lost.filter(isLoss)).length;

export const nameOf = ({ block, project, arm, run }: Slot) =>
  `${project} ${arm} ${run} (block ${block})`;

/** What the journal says, and nothing else. */
export function stateOf(
  schedule: readonly Slot[],
  journal: readonly JournalEvent[],
): State {
  const state: State = {
    places: schedule.map((slot, i) => ({
      slot,
      number: i + 1,
      lost: [],
      missing: false,
    })),
    budgetUsd: 0,
    lossesPerArm: 0,
    countedUsd: 0,
    measuredUsd: 0,
    exposed: [],
    practiceSeen: false,
  };
  const close = (event: Lost | Finished) => {
    const place = state.places[event.slot - 1]!;
    delete place.open;
    state.countedUsd += event.countedUsd;
    state.measuredUsd += event.measuredUsd;
    return place;
  };
  for (const event of journal)
    match(event)
      .with({ event: 'opened' }, { event: 'allowed' }, (e) => {
        state.budgetUsd = e.budgetUsd;
        state.lossesPerArm = e.lossesPerArm;
        delete state.unanswered;
      })
      .with({ event: 'started' }, (e) => {
        const place = state.places[e.slot - 1];
        if (!place || nameOf(e) !== nameOf(place.slot))
          throw Error(
            `value campaign: run ${e.slot} is not the one of the order`,
          );
        place.open = e.attempt;
      })
      .with({ event: 'finished' }, (e) => {
        close(e).finished = e;
      })
      .with({ event: 'lost' }, (e) => {
        const place = close(e);
        place.lost.push(e);
        place.missing = place.lost.filter(isLoss).length > 1;
        if (place.missing && 'FP'.includes(place.slot.arm))
          state.unanswered = place;
      })
      .with({ event: 'ended' }, (e) => {
        state.ended = e.reason;
      })
      .with({ event: 'judged' }, (e) => {
        state.judged = e.files;
      })
      .with({ event: 'read' }, (e) => {
        state.findings = e.findings;
      })
      .with({ event: 'practice' }, () => {
        state.practiceSeen = true;
      })
      .with({ event: 'exposed' }, (e) => {
        state.exposed.push(...e.files);
      })
      .exhaustive();
  return state;
}

export const runFolder = (folder: string, slot: number, attempt: number) =>
  join(folder, 'runs', `${String(slot).padStart(2, '0')}-${attempt}`);
export const hashesPath = (runDir: string) => `${runDir}.files.json`;

/** Section 7: what a run of each team is expected to cost, until one costs more. */
export const EXPECTED_USD = { F: 3.1, P: 2.8, S: 3.1, H: 0.5 };
/** Above this share of a limit of the subscription, a run could be lost to it. */
const FULL_WINDOW = 0.8;

export interface Stop {
  why:
    | 'complete'
    | 'ended'
    | 'losses'
    | 'budget'
    | 'window'
    | 'lost'
    | 'missing'
    | 'practice'
    | 'asked';
  text: string;
}
const nextOf = (state: State) =>
  state.places.find((p) => !p.finished && !p.missing);
const hidesPractice = ({ places, practiceSeen }: State, next: Place) =>
  !practiceSeen &&
  next.slot.project !== SAMPLE_PROJECT &&
  places.some((p) => p.slot.project === SAMPLE_PROJECT);
/** Why the next run may not start; `null` when it may. */
export function stopBefore(state: State): Stop | null {
  if (state.ended) return { why: 'ended', text: `Ended: ${state.ended}` };
  if (state.unanswered)
    return {
      why: 'missing',
      text: `Run ${state.unanswered.number}, ${nameOf(state.unanswered.slot)}, was lost twice, so F against P has no answer. Ask the owner whether the rest is worth its cost.`,
    };
  const next = nextOf(state);
  if (!next) return { why: 'complete', text: 'Every run is done.' };
  const arm = (['F', 'P', 'S', 'H'] as const).find(
    (a) => lossesOf(state, a) > state.lossesPerArm,
  );
  if (arm)
    return {
      why: 'losses',
      text: `Team ${arm} lost ${lossesOf(state, arm)} runs, more than ${state.lossesPerArm}. Ask the owner.`,
    };
  if (hidesPractice(state, next))
    return {
      why: 'practice',
      text: 'The practice is done. Look at what `practice` shows, and conduct again.',
    };
  const dearest = Math.max(
    EXPECTED_USD[next.slot.arm],
    ...state.places
      .filter((p) => p.slot.arm === next.slot.arm)
      .map((p) => p.finished?.countedUsd ?? 0),
  );
  if (state.countedUsd + dearest > state.budgetUsd)
    return {
      why: 'budget',
      text: `US$ ${state.countedUsd.toFixed(2)} counted, and the next run may cost ${dearest.toFixed(2)}: it does not fit in the US$ ${state.budgetUsd.toFixed(2)} of the budget. Ask the owner.`,
    };
  return null;
}
/** The limits as the last session of the last run saw them. */
async function windowStop(folder: string): Promise<Stop | null> {
  const ended = (await readJournal(folder)).findLast(
    (e) => e.event === 'finished' || e.event === 'lost',
  );
  if (!ended) return null;
  const outDir = runFolder(folder, ended.slot, ended.attempt);
  const { last } = await readBill(outDir, false);
  const windows = last && (await windowsAfter(outDir, last));
  const full = Object.values(windows || {}).filter(
    (w) => w.utilization >= FULL_WINDOW && w.resetsAt * 1000 > Date.now(),
  );
  if (!full.length) return null;
  const until = new Date(Math.max(...full.map((w) => w.resetsAt)) * 1000);
  return {
    why: 'window',
    text: `A limit of the subscription is at ${FULL_WINDOW * 100}% or more. Go on after ${until.toISOString()}.`,
  };
}

class BudgetStop extends Error {}
export interface ConductInput {
  folder: string;
  schedule: readonly Slot[];
  /** Plays one run in a new folder. `beforeSession` throws when the budget has no more money. */
  play: (
    slot: Slot,
    outDir: string,
    beforeSession: () => Promise<void>,
  ) => Promise<RunResult>;
  /** Whether the operator asked to stop after the run that is going. */
  stopping: () => boolean;
  /** Goes on with a limit of the subscription almost used. */
  despiteWindow: boolean;
  say: (line: string) => void;
}

/** Only one command writes the journal: the name goes away with the process, however it ends. */
export async function alone<T>(folder: string, work: () => Promise<T>) {
  let name: { stop(force: boolean): void };
  try {
    name = Bun.listen({
      unix: `\0value-campaign-${sha256(folder)}`,
      socket: { data() {} },
    });
  } catch {
    throw Error('value campaign: another command is working on this campaign');
  }
  try {
    return await work();
  } finally {
    name.stop(true);
  }
}
/** The record of a finished run; `null` when it did not get to the end. */
export async function recordIn(outDir: string, { project, arm, run }: Slot) {
  const text = await readIfThere(join(outDir, 'record.json'));
  if (text === null) return null;
  const record = runRecord.parse(JSON.parse(text));
  if (record.project !== project || record.arm !== arm || record.run !== run)
    throw Error('value campaign: the record is of another run');
  return record;
}
/** Writes how an attempt ended. What it left decides, so that it can be asked again after a crash. */
async function settle(
  { folder, say }: Pick<ConductInput, 'folder' | 'say'>,
  { slot, number }: Place,
  attempt: number,
  cause: string,
) {
  const outDir = runFolder(folder, number, attempt);
  await mkdir(outDir, { recursive: true });
  const finished = (await recordIn(outDir, slot)) !== null;
  const { last: _, ...bill } = await readBill(outDir, cause === 'budget');
  const hashes = await hashTree(outDir);
  await writeJson(hashesPath(outDir), hashes);
  const common = { slot: number, attempt, ...bill, files: hashOf(hashes) };
  await note(
    folder,
    finished
      ? { event: 'finished', ...common }
      : { event: 'lost', cause, ...common },
  );
  say(
    `run ${number}, ${nameOf(slot)}: ${finished ? 'finished' : `lost, ${cause}`}, US$ ${bill.measuredUsd.toFixed(2)}`,
  );
}
/** Plays an attempt, and tells why it was lost if it left no record. */
async function playOne(
  { folder, play }: ConductInput,
  { slot, number }: Place,
  attempt: number,
  leftUsd: number,
): Promise<string> {
  await mkdir(join(folder, 'runs'), { recursive: true });
  await note(folder, { event: 'started', slot: number, attempt, ...slot });
  const outDir = runFolder(folder, number, attempt);
  try {
    const result = await play(slot, outDir, async () => {
      const { countedUsd } = await readBill(outDir, true);
      if (countedUsd >= leftUsd) throw new BudgetStop();
    });
    return result.status === 'outside_failure'
      ? result.cause
      : 'harness stopped: the run has no record';
  } catch (error) {
    if (error instanceof BudgetStop) return 'budget';
    return `harness stopped: ${String(error).split('\n')[0]!.slice(0, 200)}`;
  }
}
const lostText = ({ number, missing, lost }: Place) =>
  `Run ${number} was lost: ${lost.at(-1)!.cause}. When that is over, conduct again: ${missing ? 'it was the second time, so it stays missing and the next one starts' : 'it starts again in the same place'}.`;

/** The attempt that a dead driver left without an end. */
export async function settleLeft(
  input: Pick<ConductInput, 'folder' | 'schedule' | 'say'>,
) {
  const { places } = stateOf(input.schedule, await readJournal(input.folder));
  const left = places.find((p) => p.open !== undefined);
  if (left)
    await settle(
      input,
      left,
      left.open!,
      'harness stopped: found in the middle',
    );
}
async function conductAll(input: ConductInput): Promise<Stop> {
  const { folder, schedule } = input;
  const state = async () => stateOf(schedule, await readJournal(folder));
  await settleLeft(input);
  for (;;) {
    const before = await state();
    const stop =
      stopBefore(before) ??
      (input.despiteWindow ? null : await windowStop(folder));
    if (stop) return stop;
    if (input.stopping())
      return { why: 'asked', text: 'Stopped between two runs, as asked.' };
    const next = nextOf(before)!;
    const attempt = next.lost.length + 1;
    const leftUsd = before.budgetUsd - before.countedUsd;
    const cause = await playOne(input, next, attempt, leftUsd);
    await settle(input, next, attempt, cause);
    const after = await state();
    const place = after.places[next.number - 1]!;
    // What made it fail is probably still there: the next run would be lost too.
    if (!place.finished)
      return stopBefore(after) ?? { why: 'lost', text: lostText(place) };
  }
}

/** Plays what is left, until a reason to stop. Conducting again goes on from there. */
export const conduct = (input: ConductInput): Promise<Stop> =>
  alone(input.folder, () => conductAll(input));
