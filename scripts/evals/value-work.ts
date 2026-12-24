import { appendFile } from 'node:fs/promises';
import { join } from 'node:path';
import { clip } from '../orchestrate';
import type { AdapterResult, ProcessResult } from './contracts';
import { readPrivateFile } from './private-files';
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
  /**
   * What the check of a task that was finished says now, when it fails. Only in P, where a check may also
   * run the tests of other tasks, and the fault may not be of this one.
   */
  broken?: string;
}
export type Outcome =
  | { finished: true }
  /** `detail` is what the check, or the model, said. */
  | { finished: false; why: string; detail?: string };
/** The last outcome of each task in the run, by id. */
export type Outcomes = Map<string, Outcome>;
export type WorkStep = 'work' | 'redo';
export interface TaskList {
  /** In the order to work. */
  tasks: Task[];
  /** Why the tasks could not be read, or judged again. */
  problem?: string;
}
export interface Tasks {
  /**
   * Read again before each pass, because the second look may change them, and later work may break a
   * finished one. With `only`, no other finished task has to be checked again.
   */
  list(outcomes: Outcomes, only?: string): Promise<TaskList>;
  /** A session, its check and, if that fails, one correction. */
  attempt(id: string, step: WorkStep): Promise<Outcome>;
  /** Only in F: what Sonnet may write, and what the harness does with it after each session (#418). */
  plan?: {
    readonly mayWrite: (path: string) => boolean;
    carryOut(): Promise<void>;
  };
}

/** Sonnet writes here, one id per line, the finished tasks that must run again. */
export const REDO = 'work/redo.txt';
/** The harness writes here, for the second look, how each task ended. */
const RESULTS = 'work/results.md';

/** What fits in the argument of a command, where the prompts go. */
const FILE_LIMIT = 100 * 1024;
/** A file a session wrote; one that is not there, is not a file or is too long, is empty. */
export const readWritten = async (root: string, path: string) => {
  const text = await readPrivateFile(root, join(root, path), FILE_LIMIT).catch(
    () => '',
  );
  // No command takes one in its arguments.
  return text.replaceAll('\0', '');
};
/** `work/01-cars.md` names the task `01-cars`, and so does `01` alone; `1` only in a line of `numbers`. */
function taskNamed(word: string, ids: readonly string[], numbers: boolean) {
  const id = word.replace(/^(\.\/)?work\/|(\.md)?[.:]?$/g, '');
  if (ids.includes(id)) return id;
  // A task that is not there is still a name.
  if (!/^\d+$/.test(id)) return /^\d+-\w/.test(id) ? id : undefined;
  return ids.find(
    (i) => i.startsWith(`${id}-`) || (numbers && parseInt(i) === Number(id)),
  );
}
/** The tasks a line starts with: `1. 01-cars, 02: wrong total of 3 cars` names two. */
export function tasksIn(line: string, ids: readonly string[]): string[] {
  const words = line
    .replaceAll(/\([^)]*\)/g, ' ')
    .split(/[\s,;`'"*[\]&+#|]+/)
    .filter((w) => !/^(-|and|on|(redo|tasks?|items?):?|)$/i.test(w));
  // The number of a list.
  if (words.length > 1 && /^[1-9]\d*[.)]$/.test(words[0]!)) words.shift();
  const numbers = words.every((w) => /^\d+[.:]?$/.test(w));
  const names: string[] = [];
  for (const word of words) {
    const name = taskNamed(word, ids, numbers);
    if (!name) break;
    names.push(name);
    if (word.endsWith(':')) break;
  }
  return [...new Set(names)];
}
/** The answer of a work session is JSON with a `status`; it counts also with other text around it. */
export const saysBlocked = ({ finalText }: AdapterResult) =>
  [...(finalText ?? '').matchAll(/"status"\s*:\s*"(\w+)"/g)].at(-1)?.[1] ===
  'blocked';

/** What the commands of a check said, for the model that gets it back. */
export const verdictOf = (results: readonly ProcessResult[]) => ({
  passed: results.every((r) => r.transport === 'finished' && r.exitCode === 0),
  output: results
    .map((r) => [r.stdout, r.stderr, r.diagnostic ?? ''].join('\n').trim())
    .filter(Boolean)
    .join('\n\n'),
});

const NO_TIME: Outcome = {
  finished: false,
  why: 'the stage has no time left',
};
const BLOCKED = 'returned by the model';
export const CHECK_FAILED = 'the check failed';
/** How a session leaves its task when nothing is left to check. */
export const unchecked = (answer: AdapterResult | null): Outcome | null =>
  !answer
    ? NO_TIME
    : saysBlocked(answer)
      ? { finished: false, why: BLOCKED, detail: answer.finalText! }
      : null;
const waits = (ids: readonly string[]): Outcome => ({
  finished: false,
  why: `it depends on unfinished work: ${ids.join(', ')}`,
});

/** The finished tasks Sonnet lists to run again. A line that names none is told in the log. */
async function listedAgain(run: Run, ids: readonly string[], log: Log) {
  const again: string[] = [];
  for (const line of (await readWritten(run.root, REDO)).split('\n')) {
    const named = tasksIn(line, ids).filter((id) => ids.includes(id));
    again.push(...named);
    if (!named.length && line.trim()) await log({ unknown: line });
  }
  return again;
}
type Log = (event: object) => Promise<void>;

/** What a task depends on, directly or not. */
function allBelow({ id, dependsOn }: Task, all: readonly Task[]): string[] {
  const below = new Set(dependsOn);
  // A set also visits what is added on the way.
  for (const one of below)
    all.find((t) => t.id === one)?.dependsOn.forEach((next) => below.add(next));
  below.delete(id);
  return [...below];
}

/** Whether the repair of another task was enough. */
async function passesAgain(tasks: Tasks, outcomes: Outcomes, id: string) {
  const now = await tasks.list(outcomes, id);
  return !now.problem && now.tasks.some((t) => t.id === id && t.finished);
}

interface Pass {
  tasks: Tasks;
  outcomes: Outcomes;
  step: WorkStep;
  all: readonly Task[];
  again: readonly string[];
  ready: ReadonlySet<string>;
}
/** One task when its turn comes. With `kept`, its last result stays, and its check judges it in the next pass. */
async function turnOf(task: Task, pass: Pass) {
  const { tasks, outcomes, all, again, ready } = pass;
  // It was finished, and nobody lists it: only its check says that it must run.
  const broken =
    outcomes.get(task.id)?.finished === true && !again.includes(task.id);
  const mayBeInnocent = broken && task.broken !== undefined;
  const needs = mayBeInnocent ? allBelow(task, all) : task.dependsOn;
  const missing = needs.filter((id) => !ready.has(id));
  // What depends on an innocent one may work, as when nobody looked at it again.
  if (missing.length)
    return { outcome: waits(missing), kept: broken, isReady: mayBeInnocent };
  const outcome: Outcome =
    broken && (await passesAgain(tasks, outcomes, task.id))
      ? { finished: true }
      : await tasks.attempt(task.id, pass.step);
  return { outcome, kept: false, isReady: outcome.finished };
}

/** One pass over what is unfinished or listed to redo. */
async function pass(
  run: Run,
  tasks: Tasks,
  outcomes: Outcomes,
  step: WorkStep,
) {
  const log: Log = (event) =>
    appendFile(
      join(run.outDir, 'work.jsonl'),
      JSON.stringify({ stage: run.stage, step, ...event }) + '\n',
    );
  const { tasks: all } = await tasks.list(outcomes);
  const again = await listedAgain(
    run,
    all.map((t) => t.id),
    log,
  );
  let pending = all.filter((t) => !t.finished || again.includes(t.id));
  const isPending = (id: string) => pending.some((t) => t.id === id);
  // A finished task counts also when the plan no longer has it.
  const ready = new Set(
    [
      ...all.map((t) => t.id),
      ...[...outcomes].filter(([, o]) => o.finished).map(([id]) => id),
    ].filter((id) => !isPending(id)),
  );
  while (pending.length) {
    // What is below goes first, even through a finished one, unless that makes a circle.
    const task =
      pending.find((t) => !allBelow(t, all).some(isPending)) ??
      pending.find((t) => !t.dependsOn.some(isPending)) ??
      pending[0]!;
    pending = pending.filter((t) => t !== task);
    const { outcome, kept, isReady } = await turnOf(task, {
      tasks,
      outcomes,
      step,
      all,
      again,
      ready,
    });
    if (isReady) ready.add(task.id);
    if (!kept) outcomes.set(task.id, outcome);
    await log({ id: task.id, dependsOn: task.dependsOn, ...outcome });
  }
}

function resultLines(
  { id, finished, broken }: Task,
  outcome: Outcome | undefined,
) {
  if (finished) return [`## ${id}: finished`, ''];
  const { why, detail = '' } =
    outcome?.finished === false
      ? outcome
      : {
          why: 'it was finished, and work done after it broke it',
          detail: broken,
        };
  return [`## ${id}: unfinished (${why})`, '', clip(detail), ''];
}

/** One stage of F or P. `outcomes` goes from one stage to the next. */
export async function plannedStage(
  run: Run,
  prompts: WorkPrompts,
  tasks: Tasks,
  outcomes: Outcomes,
) {
  const planner = async (step: 'prepare' | 'second-look', prompt: string) => {
    const mayWrite = tasks.plan?.mayWrite;
    await run.session({ step, model: 'sonnet', prompt, mayWrite });
    await tasks.plan?.carryOut();
  };
  await run.put({ [REDO]: null, [RESULTS]: null });
  await planner('prepare', prompts.prepare);
  await pass(run, tasks, outcomes, 'work');
  const { tasks: all, problem } = await tasks.list(outcomes);
  const results = all.flatMap((t) => resultLines(t, outcomes.get(t.id)));
  if (problem !== undefined)
    results.push(
      'Not everything could be read or checked again:',
      '',
      clip(problem),
      '',
    );
  await run.put({
    [REDO]: null,
    [RESULTS]: ['# Results of the work', '', ...results].join('\n'),
  });
  await planner(
    'second-look',
    `${prompts.secondLook}\n\nThe results of the work are in ${RESULTS}.`,
  );
  await pass(run, tasks, outcomes, 'redo');
}
