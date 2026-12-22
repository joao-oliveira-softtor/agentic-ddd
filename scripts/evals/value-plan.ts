import { clip } from '../orchestrate';
import { listFiles } from './value-files';
import type { Run } from './value-runner';
import {
  BLOCKED,
  CHECK_FAILED,
  NO_TIME,
  readWritten,
  saysBlocked,
  taskId,
  type Tasks,
} from './value-work';

/**
 * The tasks of P (#365): the files `work/NN-name.md` that Sonnet writes, each with a line `depends:` (other
 * tasks, or nothing) and a line `check:` (the command that tests it).
 */
const TASK_FILE = /^work\/\d[^/]*\.md$/;
const TYPECHECK = ['bun', 'node_modules/typescript/bin/tsc', '--noEmit'];

/** The value of a `name: value` line, also in a list or in bold. */
const valueOf = (text: string, name: string) =>
  new RegExp(`^[^\\w\\n]*${name}[^\\w\\n:]*:[ \\t*]*(.*)$`, 'im')
    .exec(text)?.[1]
    ?.trim() ?? '';

export function parseTask(text: string): {
  dependsOn: string[];
  /** Empty when the file names no command: the check is the typecheck alone. */
  check: string;
} {
  return {
    dependsOn: valueOf(text, 'depends(?: on)?')
      .split(/[\s,;]+/)
      .map(taskId)
      .filter((id) => /^\d/.test(id)),
    check: valueOf(text, 'check').replace(/^`(.*)`$/, '$1'),
  };
}

export function planTasks(run: Run, workPrompt: () => string): Tasks {
  /** What each task said when it was last tried: one that says something else is new work. */
  const tried = new Map<string, string>();
  const textOf = (id: string) => readWritten(run.root, `work/${id}.md`);

  async function check(id: string, command: string) {
    const results = [await run.command(`${id}-typecheck`, TYPECHECK)];
    if (command)
      results.push(await run.command(`${id}-check`, ['sh', '-c', command]));
    return {
      passed: results.every((r) => r.transport === 'finished' && !r.exitCode),
      output: results
        .map((r) => [r.stdout, r.stderr, r.diagnostic ?? ''].join('\n').trim())
        .filter(Boolean)
        .join('\n\n'),
    };
  }
  return {
    async list(outcomes) {
      const files = (await listFiles(run.root)).filter((path) =>
        TASK_FILE.test(path),
      );
      const ids = files.map(taskId).sort();
      return Promise.all(
        ids.map(async (id) => {
          const text = await textOf(id);
          return {
            id,
            // `01` is enough to name `01-cars`.
            dependsOn: parseTask(text).dependsOn.map(
              (name) =>
                ids.find((other) => other.startsWith(`${name}-`)) ?? name,
            ),
            finished:
              outcomes.get(id)?.finished === true && tried.get(id) === text,
          };
        }),
      );
    },
    async attempt(id, step) {
      const text = await textOf(id);
      tried.set(id, text);
      if (!text) return { finished: false, why: 'its file cannot be read' };
      const { check: command } = parseTask(text);
      let correction = '';
      for (;;) {
        const answer = await run.session({
          step,
          model: 'haiku',
          name: id,
          prompt: `${workPrompt()}\n\nTask work/${id}.md:\n\n${text}${correction}`,
          mayWrite: (path) => path.startsWith('src/'),
        });
        if (!answer) return NO_TIME;
        if (saysBlocked(answer))
          return { finished: false, why: BLOCKED, detail: answer.finalText! };
        const { passed, output } = await check(id, command);
        if (passed) return { finished: true };
        if (correction)
          return { finished: false, why: CHECK_FAILED, detail: output };
        correction = `\n\nPrevious attempt failure:\n\n${clip(output)}`;
      }
    },
  };
}
