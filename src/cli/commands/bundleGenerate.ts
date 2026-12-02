import { writeFile } from 'node:fs/promises';
import { analyzeProject } from '../../compiler/compile';
import { quote } from '../../compiler/bundle/candidate';
import { formatCoded } from '../../contracts/codes';
import { parseArgs } from '../args';
import { USAGE } from '../usage';
import { planModules } from './generate';

/**
 * Internal: run by `compileBundle` in a child process, never documented in USAGE. Plans what
 * `generate` would write for the text of one module (nothing is written here, nothing removed) and
 * writes `{ write, remove, changed, removed }`, or `{ error: { code, message } }`, to `--out`.
 */
export async function bundleGenerateCommand(
  args: readonly string[],
): Promise<number> {
  const parsed = parseArgs(args, {
    booleans: [],
    values: ['--config', '--module', '--out'],
    positionals: 0,
  });
  const error =
    typeof parsed === 'string'
      ? parsed
      : (['--config', '--module', '--out'] as const)
          .filter((flag) => !parsed.values.has(flag))
          .map((flag) => `missing ${flag}`)[0];
  if (typeof parsed === 'string' || error !== undefined) {
    console.error(`${error}\n${USAGE}`);
    return 2;
  }
  const get = (flag: string) => parsed.values.get(flag)!;
  const { config, ir, errors } = await analyzeProject({
    configPath: get('--config'),
  });
  for (const e of errors)
    console.error(`${e.source ?? '-'}: ${formatCoded(e)}`);
  if (errors.length > 0) return 1;
  const module = config.modules.find(
    (m) => m.name === get('--module') && m.text !== undefined,
  );
  const planned = module && (await planModules(config, ir, [module], false));
  if (typeof planned === 'number') return planned;
  const result = planned
    ? (({ write, remove, changed, removed }) => ({
        write,
        remove,
        changed,
        removed,
      }))(planned[0]!.result)
    : {
        error: {
          code: 'bundle.module-unknown',
          message: `module ${quote(get('--module'))} is not a module with text in the base project`,
        },
      };
  await writeFile(get('--out'), JSON.stringify(result), { flag: 'wx' });
  return 0;
}
