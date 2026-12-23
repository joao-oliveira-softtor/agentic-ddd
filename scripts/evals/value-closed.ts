import { mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import { windowsAfter, readBill, type Windows } from './value-bill';
import {
  alone,
  hashesPath,
  isLoss,
  lossesOf,
  nameOf,
  note,
  readJournal,
  recordIn,
  runFolder,
  settleLeft,
  stateOf,
  stopBefore,
  type Place,
  type State,
} from './value-campaign';
import {
  changedPaths,
  hashOf,
  hashTree,
  readIfThere,
  readJson,
  writeJson,
} from './value-evidence';
import { inForce, judgeSystem, type Rule } from './value-judge';
import { readValue, type RunId } from './value-reading';
import { score, type RunRecord, type Score } from './value-record';
import { inItsBlock, SAMPLE_PROJECT, type Slot } from './value-schedule';

/**
 * From the runs to the reading (#398). Everything here reads what the campaign left and runs no session; the
 * scores stay in `closed/` until the reading.
 */
export const closedPath = (folder: string, ...names: string[]) =>
  join(folder, 'closed', ...names);
const twoDigits = (n: number) => String(n).padStart(2, '0');
const scoresPath = (folder: string) => closedPath(folder, 'scores');

export interface Recorded {
  folder: string;
  schedule: readonly Slot[];
}
const stateIn = async ({ folder, schedule }: Recorded) =>
  stateOf(schedule, await readJournal(folder));

/** What the reading compares, and the teams each comparison needs. */
const COMPARISONS = {
  'F against P': 'FP',
  'F against S': 'FS',
  'F against H': 'FH',
};
const comparisonsOf = ({ project, arm }: Slot) =>
  project === SAMPLE_PROJECT
    ? []
    : Object.entries(COMPARISONS).flatMap(([name, arms]) =>
        arms.includes(arm) ? [name] : [],
      );

/** A finished run whose files are not the ones it left. */
async function changedIn(folder: string, place: Place): Promise<string | null> {
  const { slot, number, finished } = place;
  const outDir = runFolder(folder, number, finished!.attempt);
  const hashes = z
    .record(z.string(), z.string())
    .parse(await readJson(hashesPath(outDir)));
  const changed =
    hashOf(hashes) === finished!.files
      ? changedPaths(hashes, await hashTree(outDir))
      : ['its list of hashes'];
  if (!changed.length) return null;
  const lost = comparisonsOf(slot).join(', ') || 'nothing';
  return `run ${number}, ${nameOf(slot)}: ${changed.slice(0, 5).join(', ')} changed (it is part of: ${lost})`;
}
const finishedIn = (state: State) => state.places.filter((p) => p.finished);
async function refuseChanged(folder: string, state: State) {
  const changed: string[] = [];
  for (const place of finishedIn(state)) {
    const what = await changedIn(folder, place);
    if (what) changed.push(what);
  }
  if (changed.length)
    throw Error(`value campaign: evidence changed:\n${changed.join('\n')}`);
}

/** The state after the last run: every run settled, or no more to come. */
export async function settledIn(c: Recorded): Promise<State> {
  const state = await stateIn(c);
  const stop = stopBefore(state);
  if (stop?.why !== 'complete' && stop?.why !== 'ended')
    throw Error(
      'value campaign: there are runs to do. This comes after the last one, or after `end`',
    );
  await refuseChanged(c.folder, state);
  return state;
}
/** No run after this: the owner decided to stop, or there is none left. */
export const endCampaign = (c: Recorded, reason: string) =>
  alone(c.folder, async () => {
    await settleLeft({ ...c, say: () => {} });
    if (!(await stateIn(c)).ended)
      await note(c.folder, { event: 'ended', reason });
  });

export interface Judging extends Recorded {
  rulesOf: (project: string) => Promise<readonly Rule[]>;
  /** What the systems of a team link to. */
  linkedBy: (arm: Slot['arm']) => string;
  judge?: typeof judgeSystem;
  signal: AbortSignal;
  say: (line: string) => void;
}
async function judgeRun(
  { folder, rulesOf, linkedBy, judge = judgeSystem, signal }: Judging,
  { slot, number, finished }: Place,
) {
  const rules = await rulesOf(slot.project);
  const evidence = closedPath(folder, 'judge', twoDigits(number));
  // What a judge that was stopped left.
  await rm(evidence, { recursive: true, force: true });
  const outDir = runFolder(folder, number, finished!.attempt);
  const read = (copy: 'build' | 'change', stage: 'build' | 'final') =>
    judge({
      submission: join(outDir, copy),
      rules: inForce(rules, stage),
      readOnly: [linkedBy(slot.arm)],
      evidenceDir: join(evidence, stage),
      signal,
    });
  const build = await read('build', 'build');
  return { build, final: await read('change', 'final') };
}
/** Scores every finished run, after the last one. Stopped in the middle, it goes on from there. */
export const judgeCampaign = (c: Judging) =>
  alone(c.folder, async () => {
    const { folder, say } = c;
    const state = await settledIn(c);
    if (state.judged) throw Error('value campaign: already judged');
    if (!state.ended)
      await note(folder, { event: 'ended', reason: 'every run is done' });
    await mkdir(scoresPath(folder), { recursive: true, mode: 0o700 });
    const places = finishedIn(state);
    for (const [i, place] of places.entries()) {
      const path = join(scoresPath(folder), `${twoDigits(place.number)}.json`);
      const done = await readIfThere(path);
      if (!done) await writeJson(path, await judgeRun(c, place));
      say(`judged ${i + 1} of ${places.length}`);
    }
    const files = hashOf(await hashTree(scoresPath(folder)));
    await note(folder, { event: 'judged', files });
  });

export interface ScoredRun {
  number: number;
  block: number;
  record: RunRecord;
  build: Score;
  final: Score;
  measuredUsd: number;
  countedUsd: number;
  /** The limits of the subscription when it ended. */
  windows?: Windows;
}
/** `runs` counts the losses of section 6; the cost is of every attempt that has no system. */
export interface Losses {
  runs: number;
  measuredUsd: number;
  countedUsd: number;
}
export interface Dataset {
  kind: 'pilot' | 'campaign';
  /** What it ran with, order and versions. */
  config: unknown;
  harness: string;
  runs: ScoredRun[];
  /** Runs of the order that have no system. */
  missing: { number: number; slot: Slot }[];
  lost: {
    number: number;
    slot: Slot;
    cause: string;
    /** One of the losses of section 6: a stop of our budget is not. */
    isLoss: boolean;
    measuredUsd: number;
    countedUsd: number;
  }[];
  /** Kept apart: no cost of a finished run has them inside. */
  lossesByTeam: Record<Slot['arm'], Losses>;
  /** Ids of the rules in force at each stage, by project. */
  rules: Record<string, { build: string[]; final: string[] }>;
}
function lossesIn(state: State, arm: Slot['arm']): Losses {
  const lost = state.places
    .filter((p) => p.slot.arm === arm)
    .flatMap((p) => p.lost);
  return {
    runs: lossesOf(state, arm),
    measuredUsd: lost.reduce((usd, e) => usd + e.measuredUsd, 0),
    countedUsd: lost.reduce((usd, e) => usd + e.countedUsd, 0),
  };
}
const scores = z.strictObject({ build: score, final: score });

/** All the campaign left, checked against what the journal says of it. */
export async function datasetOf(
  c: Recorded &
    Pick<Judging, 'rulesOf'> &
    Pick<Dataset, 'kind' | 'config' | 'harness'>,
): Promise<Dataset> {
  const { folder, schedule, kind, config, harness } = c;
  const state = await stateIn(c);
  if (!state.judged) throw Error('value campaign: not judged yet');
  if (hashOf(await hashTree(scoresPath(folder))) !== state.judged)
    throw Error('value campaign: the scores changed after the judge');
  await refuseChanged(folder, state);
  const projects = [...new Set(schedule.map((s) => s.project))];
  const runs: ScoredRun[] = [];
  for (const { number, slot, finished } of finishedIn(state)) {
    const outDir = runFolder(folder, number, finished!.attempt);
    const { last } = await readBill(outDir, false);
    runs.push({
      number,
      block: slot.block,
      record: (await recordIn(outDir, slot))!,
      ...scores.parse(
        await readJson(join(scoresPath(folder), `${twoDigits(number)}.json`)),
      ),
      measuredUsd: finished!.measuredUsd,
      countedUsd: finished!.countedUsd,
      windows: last ? await windowsAfter(outDir, last) : undefined,
    });
  }
  const rules: Dataset['rules'] = {};
  for (const project of projects) {
    const all = await c.rulesOf(project);
    const ids = (stage: 'build' | 'final') =>
      inForce(all, stage).map((r) => r.id);
    rules[project] = { build: ids('build'), final: ids('final') };
  }
  return {
    kind,
    config,
    harness,
    runs,
    rules,
    missing: state.places.flatMap(({ number, slot, finished }) =>
      finished ? [] : [{ number, slot }],
    ),
    lost: state.places.flatMap(({ number, slot, lost }) =>
      lost.map((attempt) => ({
        number,
        slot,
        cause: attempt.cause,
        isLoss: isLoss(attempt),
        measuredUsd: attempt.measuredUsd,
        countedUsd: attempt.countedUsd,
      })),
    ),
    lossesByTeam: {
      F: lossesIn(state, 'F'),
      P: lossesIn(state, 'P'),
      S: lossesIn(state, 'S'),
      H: lossesIn(state, 'H'),
    },
  };
}

/** What the two readers answer (section 6), by the names of the export. */
const findingList = z.array(
  z.strictObject({
    system: z.string().regex(/^S\d\d$/),
    /** The lines, and what they do. */
    where: z.string().min(1),
    /** Whether the second reader agrees. */
    confirmed: z.boolean(),
  }),
);
export const readersKey = z.record(
  z.string(),
  z.strictObject({
    project: z.string(),
    arm: z.enum(['F', 'P', 'S', 'H']),
    run: z.int().positive(),
  }),
);
export type ReadersKey = z.infer<typeof readersKey>;
/** The runs with a confirmed finding, once each. */
export function parseFindings(value: unknown, key: ReadersKey): RunId[] {
  const systems = findingList.parse(value).map((f) => f.system);
  const unknown = systems.find((system) => !Object.hasOwn(key, system));
  if (unknown) throw Error(`value campaign: no system ${unknown} was exported`);
  const confirmed = findingList.parse(value).filter((f) => f.confirmed);
  return [...new Set(confirmed.map((f) => f.system))].map((s) => key[s]!);
}

/** Who saw the result cannot change the findings: the first reading fixes them. */
export const fixFindings = (c: Recorded, findings: unknown) =>
  alone(c.folder, async () => {
    const { findings: used } = await stateIn(c);
    if (used === undefined)
      await note(c.folder, { event: 'read', findings: hashOf(findings) });
    else if (used !== hashOf(findings))
      throw Error('value campaign: it was already read with other findings');
  });

const idOf = ({ project, arm, run }: Omit<Slot, 'block'>) =>
  `${project} ${arm} ${run}`;
/** Which comparison lost a run, and which has a cost measured in part. */
function validityOf({ runs, missing }: Dataset) {
  const inPart = runs.filter((r) => r.record.sessions.some((s) => s.cutByTime));
  return Object.fromEntries(
    Object.entries(COMPARISONS).map(([name, arms]) => {
      const without = missing.filter((m) => arms.includes(m.slot.arm));
      return [
        name,
        {
          complete: !without.length,
          missing: without.map((m) => idOf(m.slot)),
          costInPart: inPart
            .filter((r) => arms.includes(r.record.arm))
            .map((r) => idOf(r.record)),
        },
      ];
    }),
  );
}
/** The reading of the campaign: pure, so it can be done again at any time. */
export function readDataset(dataset: Dataset, findings: readonly RunId[]) {
  const runs = [...dataset.runs].sort((a, b) => a.number - b.number);
  const sorted = { ...dataset, runs };
  const projects = Object.keys(dataset.rules);
  const moved = runs.find(
    ({ block, record }) => !inItsBlock({ ...record, block }, projects),
  );
  if (moved)
    throw Error(
      `value campaign: ${idOf(moved.record)} is not a run of block ${moved.block}`,
    );
  return {
    validity: validityOf(sorted),
    lossesByTeam: dataset.lossesByTeam,
    findings,
    reading: readValue({
      records: runs.map((r) => r.record),
      scores: runs.map(({ record: { project, arm, run }, build, final }) => ({
        project,
        arm,
        run,
        build,
        final,
      })),
      rules: dataset.rules,
      findings,
      lost: dataset.lost
        .filter((attempt) => attempt.isLoss)
        .map(({ slot: { project, arm, run }, measuredUsd }) => ({
          project,
          arm,
          run,
          costUsd: measuredUsd,
        })),
    }),
  };
}
