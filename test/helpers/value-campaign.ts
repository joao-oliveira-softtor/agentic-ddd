import { appendFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  conduct,
  note,
  readJournal,
  stateOf,
  type ConductInput,
} from '../../scripts/evals/value-campaign';
import { writeJson } from '../../scripts/evals/value-evidence';
import type { judgeSystem } from '../../scripts/evals/value-judge';
import type { RunRecord } from '../../scripts/evals/value-record';
import type { RunResult } from '../../scripts/evals/value-runner';
import type { Slot } from '../../scripts/evals/value-schedule';
import { temp } from './value-run';

/** Runs of the campaign (#397) that cost nothing: no closed area and no session, only what a run leaves. */
type Session = RunRecord['sessions'][number];
export interface FakeRun {
  /** Cost of each session: one per stage, or more in the build. */
  costs?: number[];
  model?: Session['model'];
  cut?: boolean;
  /** The files of the system, after the build and at the end. */
  files?: Record<string, string>;
  /** What the CLI printed in each session. */
  log?: string;
  /** Ends as a failure of the service, after its sessions. */
  outside?: string;
  /** Runs before each session. */
  before?: (n: number) => void | Promise<void>;
}
export const MEASURES: Record<Slot['arm'], object> = {
  S: {},
  H: {},
  P: { sonnetShare: 0.5 },
  F: { sonnetShare: 0.5, verifyDone: true, missingUses: 0 },
};
/** Leaves in `outDir` what `runProject` leaves. */
export async function fakeRun(
  { project, arm, run }: Slot,
  outDir: string,
  beforeSession: () => Promise<void>,
  fake: FakeRun = {},
): Promise<RunResult> {
  await mkdir(outDir);
  const { costs = [1, 1], model = arm === 'H' ? 'haiku' : 'sonnet' } = fake;
  const sessions: Session[] = [];
  const bill = (line: object) =>
    appendFile(join(outDir, 'sessions.jsonl'), JSON.stringify(line) + '\n');
  for (const [i, costUsd] of costs.entries()) {
    const stage = i === costs.length - 1 ? 'change' : 'build';
    const step = i > 0 && stage === 'build' ? 'second-look' : 'prepare';
    const id = `00${i + 1}-${stage}-${step}`;
    await bill({
      id,
      stage,
      step,
      model,
      started: 'now',
      promptChars: 400,
    });
    await beforeSession();
    await fake.before?.(i + 1);
    const session: Session = {
      stage,
      step,
      model,
      costUsd,
      durationMs: 60_000,
      cutByTime: fake.cut ?? false,
    };
    const folder = join(outDir, 'sessions', id);
    await mkdir(folder, { recursive: true });
    await writeFile(join(folder, 'stdout.log'), fake.log ?? '');
    const transport = fake.cut ? 'timeout' : 'finished';
    await writeJson(join(folder, 'process.json'), { transport });
    sessions.push(session);
    await bill({ id, transport, ...session });
  }
  if (fake.outside)
    return { status: 'outside_failure', cause: fake.outside, sessions };
  for (const stage of ['build', 'change'])
    for (const [path, text] of Object.entries(fake.files ?? {})) {
      await mkdir(join(outDir, stage, 'src'), { recursive: true });
      await writeFile(join(outDir, stage, path), text);
    }
  const measures = MEASURES[arm];
  const record = { arm, project, run, sessions, ...measures } as RunRecord;
  await writeJson(join(outDir, 'record.json'), record);
  return { status: 'finished', record };
}

export interface Fake {
  folder: string;
  said: string[];
  /** The slots played, by number in the order, in the order they were played. */
  played: number[];
  conduct(
    runs?: (slot: Slot, number: number, attempt: number) => FakeRun,
    options?: Partial<ConductInput>,
  ): ReturnType<typeof conduct>;
  seePractice(): Promise<void>;
  state(): Promise<ReturnType<typeof stateOf>>;
}
export async function fakeCampaign(
  schedule: readonly Slot[],
  limits: { budgetUsd?: number; lossesPerArm?: number } = {},
): Promise<Fake> {
  const folder = await temp('campaign');
  await note(folder, {
    event: 'opened',
    campaign: '',
    budgetUsd: 1000,
    lossesPerArm: 2,
    ...limits,
  });
  const said: string[] = [];
  const played: number[] = [];
  return {
    folder,
    said,
    played,
    conduct: (runs = () => ({}), options = {}) =>
      conduct({
        folder,
        schedule,
        play: (slot, outDir, beforeSession) => {
          const number = schedule.indexOf(slot) + 1;
          played.push(number);
          const attempt = played.filter((n) => n === number).length;
          return fakeRun(
            slot,
            outDir,
            beforeSession,
            runs(slot, number, attempt),
          );
        },
        stopping: () => false,
        despiteWindow: false,
        say: (line) => said.push(line),
        ...options,
      }),
    /** What `practice` does after it shows. */
    seePractice: () => note(folder, { event: 'practice' }),
    state: async () => stateOf(schedule, await readJournal(folder)),
  };
}

/** A judge that believes the system, which says what it gets wrong. */
export const fakeJudge: typeof judgeSystem = async ({ submission, rules }) => {
  const app = await readFile(join(submission, 'src/app.ts'), 'utf8');
  const wrong = app.trim().split(' ');
  return Object.fromEntries(rules.map(({ id }) => [id, !wrong.includes(id)]));
};
