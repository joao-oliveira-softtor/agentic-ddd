import { appendFile } from 'node:fs/promises';
import { join } from 'node:path';
import { clip } from '../orchestrate';
import type { AdapterResult } from './contracts';
import { readPrivateFile } from './private-files';
import { clear, putBack } from './value-files';
import type { WorkPrompts } from './value-prompts';
import type { Run } from './value-runner';

/**
 * The steps of the arms where Sonnet prepares and Haiku writes the code (#365): work, own check, second
 * look, redo. What is here is the same for F and P; an arm only says what its tasks are and how one is tried.
 */
export interface Task {
  id: string;
  dependsOn: readonly string[];
  /** Nothing is left to do in it, unless the list to redo names it. */
  finished: boolean;
}
export type Outcome =
  | { finished: true }
  /** `detail` is what the check, or the model, said. */
  | { finished: false; why: string; detail?: string };
/** The last outcome of each task in the run, by id. */
export type Outcomes = Map<string, Outcome>;
export type WorkStep = 'work' | 'redo';
export interface Tasks {
  /** In the order to work. Read again before each pass, because the second look may change them. */
  list(outcomes: Outcomes): Promise<Task[]>;
  /** A session, its check and, if that fails, one correction. */
  attempt(id: string, step: WorkStep): Promise<Outcome>;
}

/** Sonnet writes here, one id per line, the finished tasks that must run again. */
const REDO = 'work/redo.txt';
/** The harness writes here, for the second look, how each task ended. */
const RESULTS = 'work/results.md';

/** What fits in the argument of a command, where the prompts go. */
const FILE_LIMIT = 100 * 1024;
/** A file a session wrote; one that is not there, is not a file or is too long, is empty. */
export const readWritten = (root: string, path: string) =>
  readPrivateFile(root, join(root, path), FILE_LIMIT).catch(() => '');
/** `- \`work/01-cars.md\`` names the task `01-cars`. */
export const taskId = (text: string) =>
  text.replace(/^[\s\-*`]+|[\s*`]+$/g, '').replace(/^work\/|\.md$/g, '');
/** The answer of a work session is JSON with a `status`; it counts also with other text around it. */
export const saysBlocked = ({ finalText }: AdapterResult) =>
  /"status"\s*:\s*"blocked"/.test(finalText ?? '');

export const NO_TIME: Outcome = {
  finished: false,
  why: 'the stage has no time left',
};
export const BLOCKED = 'returned by the model';
export const CHECK_FAILED = 'the check failed';
const waits = (ids: readonly string[]): Outcome => ({
  finished: false,
  why: `it depends on unfinished work: ${ids.join(', ')}`,
});

/** One pass over what is unfinished or listed to redo. */
async function pass(
  run: Run,
  tasks: Tasks,
  outcomes: Outcomes,
  step: WorkStep,
) {
  const redo = (await readWritten(run.root, REDO)).split('\n').map(taskId);
  const all = await tasks.list(outcomes);
  let pending = all.filter((t) => !t.finished || redo.includes(t.id));
  const ready = new Set(
    all.filter((t) => !pending.includes(t)).map((t) => t.id),
  );
  while (pending.length) {
    const isPending = (id: string) => pending.some((t) => t.id === id);
    // With none, the tasks left depend on each other.
    const task =
      pending.find((t) => !t.dependsOn.some(isPending)) ?? pending[0]!;
    pending = pending.filter((t) => t !== task);
    const missing = task.dependsOn.filter((id) => !ready.has(id));
    const outcome = missing.length
      ? waits(missing)
      : await tasks.attempt(task.id, step);
    if (outcome.finished) ready.add(task.id);
    outcomes.set(task.id, outcome);
    await appendFile(
      join(run.outDir, 'work.jsonl'),
      JSON.stringify({ stage: run.stage, step, id: task.id, ...outcome }) +
        '\n',
    );
  }
}

const resultLines = (id: string, outcome: Outcome | undefined) =>
  !outcome || outcome.finished
    ? [`## ${id}: finished`, '']
    : [
        `## ${id}: unfinished (${outcome.why})`,
        '',
        ...(outcome.detail ? [clip(outcome.detail), ''] : []),
      ];

/** One stage of F or P. `outcomes` goes from one stage to the next. */
export async function plannedStage(
  run: Run,
  prompts: WorkPrompts,
  tasks: Tasks,
  outcomes: Outcomes,
) {
  for (const path of [REDO, RESULTS]) await clear(run.root, path);
  await run.session({
    step: 'prepare',
    model: 'sonnet',
    prompt: prompts.prepare,
  });
  await pass(run, tasks, outcomes, 'work');
  const results = (await tasks.list(outcomes)).flatMap(({ id }) =>
    resultLines(id, outcomes.get(id)),
  );
  await clear(run.root, REDO);
  await putBack(run.root, {
    [RESULTS]: ['# Results of the work', '', ...results].join('\n'),
  });
  await run.session({
    step: 'second-look',
    model: 'sonnet',
    prompt: `${prompts.secondLook}\n\nThe results of the work are in ${RESULTS}.`,
  });
  await pass(run, tasks, outcomes, 'redo');
}
