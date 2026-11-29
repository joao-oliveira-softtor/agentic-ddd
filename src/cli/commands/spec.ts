import { readFile } from 'node:fs/promises';
import { neutralModel } from '../../compiler/bundle/neutral';
import type { IR } from '../../compiler/ir';
import { checkLang } from '../../compiler/lang';
import { formatCoded } from '../../contracts/codes';
import { parseArgs } from '../args';
import { USAGE } from '../usage';

const EMPTY_IR: IR = {
  irVersion: 1,
  modules: [],
  entities: [],
  events: [],
  useCases: [],
  operators: [],
};

export async function specCommand(args: readonly string[]): Promise<number> {
  const parsed = parseArgs(args, { booleans: [], values: [], positionals: 1 });
  if (typeof parsed === 'string') {
    console.error(`${parsed}\n${USAGE}`);
    return 2;
  }
  const file = parsed.positionals[0]!;
  const source = await readFile(file, 'utf8').catch(() => undefined);
  if (source === undefined) {
    const unreadable = {
      code: 'lang.file-unreadable',
      message: 'cannot read the file',
    } as const;
    console.error(`${file}: ${formatCoded(unreadable)}`);
    return 1;
  }
  const result = checkLang(source);
  if (!result.ok) {
    for (const e of result.errors)
      console.error(`${file}:${e.line}:${e.column}: ${formatCoded(e)}`);
    return 1;
  }
  const model = neutralModel(result.delta, [], EMPTY_IR);
  process.stdout.write(`${JSON.stringify(model, null, 2)}\n`);
  return 0;
}
