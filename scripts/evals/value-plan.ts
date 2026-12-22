import { clip } from '../orchestrate';
import { listFiles } from './value-files';
import type { Run } from './value-runner';
import {
  CHECK_FAILED,
  readWritten,
  taskNamed,
  unchecked,
  verdictOf,
  type Outcome,
  type Tasks,
  type WorkStep,
} from './value-work';

/**
 * The tasks of P (#365): the files `work/NN-name.md` that Sonnet writes, each with a line `depends:` (other
 * tasks, or nothing) and a line `check:` (the command that tests it).
 */
const TASK_FILE = /^work\/(\d[^/]*)\.md$/;
const TYPECHECK = ['bun', 'node_modules/typescript/bin/tsc', '--noEmit'];

/** A `depends:` line, also in a list or in bold, and the list below it. */
const DEPENDS =
  /^[^\w\n]*depends(?: on)?[^\w\n:]*:(.*(?:\n\s*[-*]\s*["'`]?(?:work\/)?\d.*)*)/im;
/** A `check:` line, or the block of code below it. */
const CHECK =
  /^[^\w\n]*check[^\w\n:]*:[ \t*]*(?:(\S.*)|\n\s*```.*\n([\s\S]*?)\n\s*```)/im;

export function parseTask(
  text: string,
  ids: readonly string[],
): {
  dependsOn: string[];
  /** Empty when the file names no command: the check is the typecheck alone. */
  check: string;
} {
  const [, line = '', block = ''] = CHECK.exec(text) ?? [];
  return {
    dependsOn: (DEPENDS.exec(text)?.[1] ?? '')
      .split(/[\s,;`'"*()[\]]+/)
      .filter((name) => /^(\.\/)?(work\/)?\d/.test(name))
      .map((name) => taskNamed(name, ids) ?? name),
    check: (/^`([^`]+)`/.exec(line)?.[1] ?? line).trim() || block.trim(),
  };
}

async function readPlan(root: string) {
  const ids = (await listFiles(root))
    .flatMap((path) => TASK_FILE.exec(path)?.[1] ?? [])
    .sort();
  return Promise.all(
    ids.map(async (id) => {
      const text = await readWritten(root, `work/${id}.md`);
      return { id, text, ...parseTask(text, ids) };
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
      results.push(await run.command(`${id}-check`, ['sh', '-c', check]));
    const { passed, output } = verdictOf(results);
    if (passed) return { finished: true };
    if (correction)
      return { finished: false, why: CHECK_FAILED, detail: output };
    correction = `\n\nPrevious attempt failure:\n\n${clip(output)}`;
  }
}

export function planTasks(run: Run, workPrompt: () => string): Tasks {
  let plan: Planned[] = [];
  return {
    async list(outcomes) {
      plan = await readPlan(run.root);
      return {
        tasks: plan.map(({ id, dependsOn }) => ({
          id,
          dependsOn,
          finished: outcomes.get(id)?.finished === true,
        })),
        ...(plan.length
          ? {}
          : { problem: 'There is no file with a name like work/01-name.md.' }),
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
