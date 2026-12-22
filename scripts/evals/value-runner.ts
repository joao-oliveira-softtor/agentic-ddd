import { appendFile, mkdir, mkdtemp } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { match } from 'ts-pattern';
import type {
  AdapterRequest,
  AdapterResult,
  AttemptWorkspace,
  EvalAdapter,
  ProcessResult,
} from './contracts';
import {
  createAttemptWorkspace,
  disposeWorkspace,
  sandboxCommand,
} from './isolation';
import type { Pricing } from './pricing';
import { COMMAND_TIMEOUT_MS } from './commands';
import { runProcess, verifierInfraError } from './process';
import { writeJson } from './value-evidence';
import {
  confine,
  copyProject,
  putBack,
  settle,
  writableIn,
} from './value-files';
import { frameworkItems } from './value-items';
import { planTasks } from './value-plan';
import type { Prompts, StagePrompts } from './value-prompts';
import { runRecord, type RunRecord } from './value-record';
import { sessionCost } from './value-session-cost';
import { sonnetShare, type Copy } from './value-share';
import {
  readOnlyFiles,
  type ProjectDocuments,
  type Starters,
} from './value-starters';
import { plannedStage, type Outcomes } from './value-work';

/**
 * One run of the value measurement (#364, section 2 of the #359 design): an arm builds a project and then
 * changes it. The sessions work on one folder, one after the other, each in a closed area.
 */
type Session = RunRecord['sessions'][number];
export type Stage = Session['stage'];
const STAGES: readonly Stage[] = ['build', 'change'];

const MINUTE = 60_000;
/** Proposed in section 2 of the design; the same for every arm. */
export const LIMITS = {
  longSessionMs: 60 * MINUTE,
  workSessionMs: 10 * MINUTE,
  /** Each command of the own check. */
  commandMs: COMMAND_TIMEOUT_MS,
  stageMs: { build: 180 * MINUTE, change: 90 * MINUTE },
};
export type Limits = typeof LIMITS;
/** An hour of `stream-json` passes the 8 MiB of the item campaigns. */
const SESSION_OUTPUT_BYTES = 256 * 1024 * 1024;
const MODELS: Record<
  Session['model'],
  Required<Pick<AdapterRequest, 'model'>> &
    Pick<AdapterRequest, 'reasoningEffort'>
> = {
  sonnet: { model: 'claude-sonnet-5-5', reasoningEffort: 'medium' },
  haiku: { model: 'claude-haiku-5-5' },
};

export interface RunInput {
  arm: keyof Prompts;
  project: string;
  run: number;
  documents: ProjectDocuments;
  starters: Starters;
  /** Configured without a reasoning effort: it would reach Haiku, which has none. */
  adapter: EvalAdapter;
  prompts: Prompts;
  pricing: Pricing;
  /** A new folder: the evidence and the project after each session, the system of each stage, the record. */
  outDir: string;
  /** Names the cause when a failure of the service or of the machine ended the session, not the arm. */
  outsideFailure: (result: AdapterResult) => Promise<string | null>;
  signal: AbortSignal;
  limits?: Limits;
}
/** A run lost to an outside failure has no record; what its sessions cost is still told. */
export type RunResult =
  | { status: 'finished'; record: RunRecord }
  | { status: 'outside_failure'; cause: string; sessions: Session[] };
class OutsideFailure extends Error {}

export interface SessionRequest
  extends Pick<Session, 'step' | 'model'>, Pick<AdapterRequest, 'prompt'> {
  /** The task or item of a work session. */
  name?: string;
  /** Absent: everything but the documents, which no session may write. */
  mayWrite?: (path: string) => boolean;
}
/** What the steps of an arm use. */
export interface Run {
  readonly stage: Stage;
  /** The project. Between sessions only the harness touches it. */
  readonly root: string;
  readonly outDir: string;
  /** `null` when the stage has no time left: the step does not happen. */
  session(request: SessionRequest): Promise<AdapterResult | null>;
  /** Runs a command over a copy of the project, in the closed area and with no network. */
  command(name: string, argv: readonly string[]): Promise<ProcessResult>;
}
/** The run, and what `runProject` tells of it at the end. */
interface OpenRun extends Run {
  /** Gives the project the documents of a stage and starts its time. */
  begin(stage: Stage): Promise<void>;
  readonly sessions: Session[];
  /** The project at the start of each stage and after each session. */
  readonly copies: Copy[];
}

/** For a folder name: the name of a task comes from a model. */
const folderName = (parts: (string | undefined)[]) =>
  parts
    .filter(Boolean)
    .join('-')
    .replaceAll(/[^\w-]+/g, '-')
    .slice(0, 100);
const limitOf = (step: Session['step'], limits: Limits) =>
  step === 'work' || step === 'redo'
    ? limits.workSessionMs
    : limits.longSessionMs;

function openRun(
  input: RunInput,
  limits: Limits,
  workspace: AttemptWorkspace,
): OpenRun {
  const { documents, outDir, signal } = input;
  const { root } = workspace;
  const sessions: Session[] = [];
  const copies: Copy[] = [];
  let stage: Stage = 'build';
  let given: Record<string, string> = {};
  let deadline = 0;
  let commands = 0;
  const keep = async (folder: string, by: Copy['by']) => {
    await copyProject(root, folder);
    copies.push({ folder, by });
  };
  /** The bill, one line at a time, so that a run that stops anywhere still tells what it spent. */
  const bill = (id: string, spec: SessionRequest, event: object) =>
    appendFile(
      join(outDir, 'sessions.jsonl'),
      JSON.stringify({
        id,
        stage,
        step: spec.step,
        model: spec.model,
        ...event,
      }) + '\n',
    );
  async function account(
    id: string,
    spec: SessionRequest,
    result: AdapterResult,
  ) {
    const { problem, ...cost } = await sessionCost(result, input.pricing);
    const session: Session = {
      stage,
      step: spec.step,
      model: spec.model,
      costUsd: cost.costUsd,
      durationMs: result.durationMs,
      cutByTime: cost.partial || result.transport === 'timeout',
    };
    sessions.push(session);
    await bill(id, spec, { transport: result.transport, ...session, problem });
    return problem;
  }
  return {
    get stage() {
      return stage;
    },
    root,
    outDir,
    sessions,
    copies,
    async begin(next) {
      stage = next;
      given = readOnlyFiles(documents, stage);
      await putBack(root, given);
      await keep(join(outDir, `${stage}-start`), 'harness');
      deadline = performance.now() + limits.stageMs[stage];
    },
    async session(spec) {
      const timeoutMs = Math.min(
        limitOf(spec.step, limits),
        Math.floor(deadline - performance.now()),
      );
      if (timeoutMs <= 0) return null;
      const mayWrite = (path: string) =>
        !Object.hasOwn(given, path) && (spec.mayWrite?.(path) ?? true);
      const id = folderName([
        String(sessions.length + 1).padStart(3, '0'),
        stage,
        spec.step,
        spec.name,
      ]);
      const evidenceDir = join(outDir, 'sessions', id);
      // Before the money is spent: a session with this line alone was lost with the harness.
      await bill(id, spec, {
        started: new Date().toISOString(),
        promptChars: spec.prompt.length,
      });
      const result = await input.adapter.run(
        {
          id,
          mode: 'implementation',
          ...MODELS[spec.model],
          cwd: root,
          // A test may print one, and no command takes it in its arguments.
          prompt: spec.prompt.replaceAll('\0', ''),
          timeoutMs,
          evidenceDir,
          writable: await writableIn(root, mayWrite),
          outputLimitBytes: SESSION_OUTPUT_BYTES,
        },
        { signal },
      );
      const problem = await account(id, spec, result);
      await settle(root);
      await confine(root, copies.at(-1)!.folder, mayWrite);
      await keep(join(evidenceDir, 'project'), spec.model);
      signal.throwIfAborted();
      if (problem) throw Error(`value runner: ${id}: ${problem}`);
      const cause = await input.outsideFailure(result);
      if (cause) throw new OutsideFailure(cause);
      return result;
    },
    async command(name, argv) {
      const area = {
        ...workspace,
        root: join(await mkdtemp(join(dirname(root), 'check-')), 'workspace'),
      };
      try {
        await copyProject(root, area.root);
        const result = await runProcess(
          {
            argv: await sandboxCommand(area, argv, { network: false }),
            cwd: area.root,
            env: { PATH: '/tools:/usr/bin:/bin', HOME: '/home/eval' },
            timeoutMs: limits.commandMs,
            evidenceDir: join(
              outDir,
              'commands',
              folderName([String(++commands).padStart(3, '0'), stage, name]),
            ),
            statusChannel: true,
          },
          { signal },
        );
        signal.throwIfAborted();
        if (verifierInfraError(result))
          throw Error(`value runner: ${name}: ${result.diagnostic}`);
        return result;
      } finally {
        await disposeWorkspace(area);
      }
    },
  };
}

/** S and H: one session does the work, and a new one of the same model compares it with the requirements. */
async function aloneStage(
  run: Run,
  model: Session['model'],
  prompts: StagePrompts,
) {
  await run.session({ step: 'prepare', model, prompt: prompts.prepare });
  await run.session({ step: 'second-look', model, prompt: prompts.secondLook });
}
/** What an arm does, and remembers from one stage to the next. */
interface Work {
  stage(stage: Stage): Promise<void>;
  /** What the record of this arm has besides the sessions. */
  measures(): Promise<object>;
}
function workOf({ arm, prompts }: RunInput, run: OpenRun): Work {
  const alone = (arm: 'S' | 'H', model: Session['model']): Work => ({
    stage: (stage) => aloneStage(run, model, prompts[arm][stage]),
    measures: () => Promise.resolve({}),
  });
  return match(arm)
    .with('S', () => alone('S', 'sonnet'))
    .with('H', () => alone('H', 'haiku'))
    .with('P', () => {
      const outcomes: Outcomes = new Map();
      const tasks = planTasks(run, () => prompts.P[run.stage].work);
      return {
        stage: (stage: Stage) =>
          plannedStage(run, prompts.P[stage], tasks, outcomes),
        measures: async () => ({ sonnetShare: await sonnetShare(run.copies) }),
      };
    })
    .with('F', () => {
      const outcomes: Outcomes = new Map();
      const items = frameworkItems(run, () => prompts.F[run.stage].work);
      return {
        async stage(stage: Stage) {
          await plannedStage(run, prompts.F[stage], items, outcomes);
          await items.verifyChanges();
        },
        measures: async () => ({
          sonnetShare: await sonnetShare(run.copies),
          verifyDone: items.verifyDone,
          missingUses: items.missingUses,
        }),
      };
    })
    .exhaustive();
}

const NO_MEASURES: Record<keyof Prompts, object> = {
  S: {},
  H: {},
  P: { sonnetShare: 0 },
  F: { sonnetShare: 0, verifyDone: false, missingUses: 0 },
};

export async function runProject(input: RunInput): Promise<RunResult> {
  const { arm, project, run: number, documents, starters, outDir } = input;
  const recordOf = (sessions: Session[], measures: object) =>
    runRecord.parse({ arm, project, run: number, sessions, ...measures });
  // What is wrong with the run is known before it is paid for.
  recordOf([], NO_MEASURES[arm]);
  // Never over the evidence of another run.
  await mkdir(outDir);
  const workspace = await createAttemptWorkspace(
    starters.sourceOf(arm),
    await starters.create(arm, documents),
    'implementation',
  );
  const run = openRun(input, input.limits ?? LIMITS, workspace);
  const { sessions } = run;
  let measures: object;
  try {
    const work = workOf(input, run);
    for (const stage of STAGES) {
      await run.begin(stage);
      await work.stage(stage);
      await copyProject(run.root, join(outDir, stage));
    }
    measures = await work.measures();
  } catch (error) {
    if (!(error instanceof OutsideFailure)) throw error;
    return { status: 'outside_failure', cause: error.message, sessions };
  } finally {
    await disposeWorkspace(workspace);
  }
  const record = recordOf(sessions, measures);
  // Whole or absent: a run with a record is finished, whatever stops after this.
  await writeJson(join(outDir, 'record.json'), record);
  return { status: 'finished', record };
}
