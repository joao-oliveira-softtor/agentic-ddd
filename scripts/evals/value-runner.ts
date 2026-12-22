import { appendFile, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { AdapterRequest, AdapterResult, EvalAdapter } from './contracts';
import { createAttemptWorkspace, disposeWorkspace } from './isolation';
import type { Pricing } from './pricing';
import { copyProject, putBack, settle, writableExcept } from './value-files';
import type { Prompts, StagePrompts } from './value-prompts';
import { runRecord, type RunRecord } from './value-record';
import { sessionCost } from './value-session-cost';
import {
  readOnlyFiles,
  type ProjectDocuments,
  type Starters,
} from './value-starters';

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
  extends Pick<Session, 'step' | 'model'>, Pick<AdapterRequest, 'prompt'> {}
/** What the steps of an arm use in one stage. */
export interface StageRun {
  /** `null` when the stage has no time left: the step does not happen. */
  session(request: SessionRequest): Promise<AdapterResult | null>;
}

/** S and H: one session does the work, and a new one of the same model compares it with the requirements. */
async function alone(
  run: StageRun,
  model: Session['model'],
  prompts: StagePrompts,
) {
  await run.session({ step: 'prepare', model, prompt: prompts.prepare });
  await run.session({ step: 'second-look', model, prompt: prompts.secondLook });
}

const MODEL_OF = { S: 'sonnet', H: 'haiku' } as const;

export async function runProject(input: RunInput): Promise<RunResult> {
  const { arm, project, run, documents, starters, adapter, outDir } = input;
  const { limits = LIMITS } = input;
  const sessions: Session[] = [];
  const recordOf = (sessions: Session[]) =>
    runRecord.parse({ arm, project, run, sessions });
  // What is wrong with the run is known before it is paid for.
  recordOf([]);
  // Never over the evidence of another run.
  await mkdir(outDir);
  const workspace = await createAttemptWorkspace(
    starters.sourceOf(arm),
    await starters.create(arm, documents),
    'implementation',
  );
  const { root } = workspace;

  async function startStage(stage: Stage): Promise<StageRun> {
    const deadline = performance.now() + limits.stageMs[stage];
    const given = readOnlyFiles(documents, stage);
    await putBack(root, given);
    return {
      async session({ step, model, prompt }) {
        const timeoutMs = Math.min(
          limits.longSessionMs,
          Math.floor(deadline - performance.now()),
        );
        if (timeoutMs <= 0) return null;
        const id = `${String(sessions.length + 1).padStart(3, '0')}-${stage}-${step}`;
        const evidenceDir = join(outDir, 'sessions', id);
        const log = (event: object) =>
          appendFile(
            join(outDir, 'sessions.jsonl'),
            JSON.stringify({ id, stage, step, model, ...event }) + '\n',
          );
        // Before the money is spent: a session with this line alone was lost with the harness.
        await log({ started: new Date().toISOString() });
        const result = await adapter.run(
          {
            id,
            mode: 'implementation',
            ...MODELS[model],
            cwd: root,
            prompt,
            timeoutMs,
            evidenceDir,
            writable: await writableExcept(root, Object.keys(given)),
            outputLimitBytes: SESSION_OUTPUT_BYTES,
          },
          { signal: input.signal },
        );
        const { problem, ...cost } = await sessionCost(result, input.pricing);
        const measured: Session = {
          stage,
          step,
          model,
          costUsd: cost.costUsd,
          durationMs: result.durationMs,
          cutByTime: cost.partial || result.transport === 'timeout',
        };
        sessions.push(measured);
        // At once, so that a run that stops here still tells what it spent.
        await log({ transport: result.transport, ...measured, problem });
        await settle(root);
        await putBack(root, given);
        await copyProject(root, join(evidenceDir, 'project'));
        input.signal.throwIfAborted();
        if (problem) throw Error(`value runner: ${id}: ${problem}`);
        const cause = await input.outsideFailure(result);
        if (cause) throw new OutsideFailure(cause);
        return result;
      },
    };
  }

  try {
    for (const stage of STAGES) {
      await alone(
        await startStage(stage),
        MODEL_OF[arm],
        input.prompts[arm][stage],
      );
      await copyProject(root, join(outDir, stage));
    }
  } catch (error) {
    if (!(error instanceof OutsideFailure)) throw error;
    return { status: 'outside_failure', cause: error.message, sessions };
  } finally {
    await disposeWorkspace(workspace);
  }
  const record = recordOf(sessions);
  await writeFile(
    join(outDir, 'record.json'),
    JSON.stringify(record, null, 2) + '\n',
  );
  return { status: 'finished', record };
}
