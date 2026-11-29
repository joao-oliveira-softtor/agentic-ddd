import { readFile } from 'node:fs/promises';
import { neutralModel } from '../../compiler/bundle/neutral';
import { EMPTY_IR } from '../../compiler/diff';
import { checkLang } from '../../compiler/lang/index';
import { formatCoded } from '../../contracts/codes';
import { parseArgs } from '../args';
import { USAGE } from '../usage';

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
  const text = `${JSON.stringify(model, null, 2)}\n`;
  // Return only after the write finishes: the caller exits right after, which cuts a large piped output.
  await new Promise<void>((resolve) =>
    process.stdout.write(text, () => resolve()),
  );
  return 0;
}
