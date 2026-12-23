import { clip } from '../orchestrate';
import { listFiles } from './value-files';
import type { Run } from './value-runner';
import {
  CHECK_FAILED,
  readWritten,
  tasksIn,
  unchecked,
  verdictOf,
  type Outcome,
  type Outcomes,
  type Tasks,
  type WorkStep,
} from './value-work';

/**
 * The tasks of P (#365): the files `work/NN-name.md` that Sonnet writes, each with a line `depends:` (other
 * tasks, or nothing) and a line `check:` (the command that tests it).
 */
const TASK_FILE = /^work\/(\d[^/]*)\.md$/;
const TYPECHECK = ['bun', 'node_modules/typescript/bin/tsc', '--noEmit'];

/** A `depends:` line, also in bold or in a list; with nothing in it, the list below it. */
const DEPENDS =
  /^[^\w\n]*depends(?: on)?[^\w\n:]*:[ \t*]*(?:(\S.*)|((?:\s*\n[ \t]*(?:[-*]|\d+[.)])[ \t].*)+))/im;
/** A `check:` line, or the block of code after it. */
const CHECK =
  /^[^\w\n]*check[^\w\n:]*:[ \t*]*(?:\s*```[^`\n]*\n([\s\S]*?)\n\s*```|(\S.*))/im;
/** Commands in code marks, whatever is said after them. */
const MARKED = /^`+[^`]+`+(?:\s*(?:&&|and|then|;)\s*`+[^`]+`+)*/;

/** `ids` are the tasks it may name. */
export function parseTask(
  written: string,
  ids: readonly string[],
): {
  dependsOn: string[];
  /** Empty when the file names no command: the check is the typecheck alone. */
  check: string;
} {
  const text = written.replaceAll('\r\n', '\n');
  const [, inline = '', list = ''] = DEPENDS.exec(text) ?? [];
  const [, block, line = ''] = CHECK.exec(text) ?? [];
  const marked = MARKED.exec(line)?.[0].matchAll(/`+([^`]+)`+/g) ?? [];
  const commands = [...marked].map(([, command]) => command).join(' && ');
  return {
    dependsOn: [
      ...new Set(
        (inline || list).split('\n').flatMap((named) => tasksIn(named, ids)),
      ),
    ],
    check: (block ?? (commands || line)).trim(),
  };
}

async function readPlan(root: string, outcomes: Outcomes) {
  const ids = (await listFiles(root))
    .flatMap((path) => TASK_FILE.exec(path)?.[1] ?? [])
    .sort();
  return Promise.all(
    ids.map(async (id) => {
      const text = await readWritten(root, `work/${id}.md`);
      // A plan may name a task it no longer has.
      const task = parseTask(text, [...ids, ...outcomes.keys()]);
      const dependsOn = task.dependsOn.filter((other) => other !== id);
      return { id, text, ...task, dependsOn };
    }),
  );
}
type Planned = Awaited<ReturnType<typeof readPlan>>[number];

async function attempt(
  run: Run,
  workPrompt: string,
  { id, text, check }: Planned,
  step: WorkStep,
): Promise<Outcome> {
  if (!text) return { finished: false, why: 'its file cannot be read' };
  let correction = '';
  for (;;) {
    const answer = await run.session({
      step,
      model: 'haiku',
      name: id,
      prompt: `${workPrompt}\n\nTask work/${id}.md:\n\n${text}${correction}`,
      mayWrite: (path) => path.startsWith('src/'),
    });
    const outcome = unchecked(answer);
    if (outcome) return outcome;
    const results = [await run.command(`${id}-typecheck`, TYPECHECK)];
    if (check)
      results.push(await run.command(`${id}-check`, ['sh', '-ec', check]));
    const { passed, output } = verdictOf(results);
    if (passed) return { finished: true };
    if (correction)
      return { finished: false, why: CHECK_FAILED, detail: output };
    correction = `\n\nPrevious attempt failure:\n\n${clip(output)}`;
  }
}

/** What Bun prints when a test file, or something it imports, does not load. */
const NOT_LOADED = /^# Unhandled error between tests\b/m;

/**
 * The checks of finished tasks, again, as `status` does in F: later work may have broken them. Without the
 * typecheck, which would give one error of type to every task. A check that is cut by time or does not load
 * says nothing of its task, and the last result stays; F does the same. After one cut by time no other runs:
 * in F one command judges all the items, and that is all it can cost.
 */
async function checkAgain(run: Run, tasks: readonly Planned[]) {
  const broken = new Map<string, string>();
  const mute: string[] = [];
  for (const { id, check } of tasks) {
    if (!check) continue;
    const result = await run.command(`${id}-again`, ['sh', '-ec', check]);
    const { passed, output } = verdictOf([result]);
    if (passed) continue;
    const ended = result.transport === 'finished';
    if (ended && !NOT_LOADED.test(output)) broken.set(id, output);
    else
      mute.push(
        `The check of ${id} does not load, or was cut by time, and its last result stays:\n\n${output}`,
      );
    if (!ended) break;
  }
  return { broken, problem: mute[0] };
}

export function planTasks(run: Run, workPrompt: () => string): Tasks {
  let plan: Planned[] = [];
  return {
    async list(outcomes, only) {
      plan = await readPlan(run.root, outcomes);
      const wasFinished = (id: string) => outcomes.get(id)?.finished === true;
      const { broken, problem } = await checkAgain(
        run,
        plan.filter(({ id }) => wasFinished(id) && (!only || id === only)),
      );
      return {
        tasks: plan.map(({ id, dependsOn }) => ({
          id,
          dependsOn,
          finished: wasFinished(id) && !broken.has(id),
          broken: broken.get(id),
        })),
        problem: plan.length
          ? problem
          : 'There is no file with a name like work/01-name.md.',
      };
    },
    attempt: (id, step) =>
      attempt(
        run,
        workPrompt(),
        plan.find((t) => t.id === id)!,
        step,
      ),
  };
}
