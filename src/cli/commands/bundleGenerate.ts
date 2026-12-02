import { writeFile } from 'node:fs/promises';
import { analyzeProject } from '../../compiler/compile';
import { quote } from '../../compiler/bundle/candidate';
import { AgenticError, formatCoded } from '../../contracts/codes';
import { parseArgs } from '../args';
import { USAGE } from '../usage';
import { planModules } from './generate';

const FLAGS = ['--config', '--module', '--out'] as const;

/** The three flags' values, or why the arguments are not accepted. */
function flagsOf(
  args: readonly string[],
): ReadonlyMap<string, string> | string {
  const parsed = parseArgs(args, {
    booleans: [],
    values: [...FLAGS],
    positionals: 0,
  });
  if (typeof parsed === 'string') return parsed;
  const missing = FLAGS.find((flag) => !parsed.values.has(flag));
  return missing ? `missing ${missing}` : parsed.values;
}

type Plan =
  | { error: { code: string; message: string } }
  | Exclude<Awaited<ReturnType<typeof planModules>>, number>;

/** What goes to `--out`: the files `generate` plans, or the coded refusal. */
function outcome(planned: Plan | undefined, name: string) {
  if (!planned)
    return {
      error: {
        code: 'bundle.module-unknown',
        message: `module ${quote(name)} is not a module with text in the base project`,
      },
    };
  if ('error' in planned) return planned;
  const { write, remove, changed, removed } = planned[0]!.result;
  return { write, remove, changed, removed };
}

/**
 * Internal: run by `compileBundle` in a child process, never documented in USAGE. Plans what
 * `generate` would write for the text of one module (nothing is written here, nothing removed) and
 * writes `{ write, remove, changed, removed }`, or `{ error: { code, message } }`, to `--out`.
 */
export async function bundleGenerateCommand(
  args: readonly string[],
): Promise<number> {
  const flags = flagsOf(args);
  if (typeof flags === 'string') {
    console.error(`${flags}\n${USAGE}`);
    return 2;
  }
  const get = (flag: string) => flags.get(flag)!;
  const { config, ir, errors } = await analyzeProject({
    configPath: get('--config'),
  });
  for (const e of errors)
    console.error(`${e.source ?? '-'}: ${formatCoded(e)}`);
  if (errors.length > 0) return 1;
  const module = config.modules.find(
    (m) => m.name === get('--module') && m.text !== undefined,
  );
  // The generator refuses with coded errors (not expressible, removes written code): the server passes the code on.
  const planned =
    module &&
    (await planModules(config, ir, [module], false).catch((e: unknown) => {
      if (!(e instanceof AgenticError)) throw e;
      return { error: { code: e.code, message: e.message } };
    }));
  if (typeof planned === 'number') return planned;
  const result = outcome(planned, get('--module'));
  await writeFile(get('--out'), JSON.stringify(result), { flag: 'wx' });
  return 0;
}
