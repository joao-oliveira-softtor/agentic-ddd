import { readFile } from 'node:fs/promises';
import { relative } from 'node:path';
import { stableStringify } from '../../compiler/canonical';
import { toPosix } from '../../compiler/ir';
import { neutralModel } from '../../compiler/bundle/neutral';
import { EMPTY_IR } from '../../compiler/diff';
import { workItems } from '../../compiler/graph';
import { checkLang, textWaves } from '../../compiler/lang/index';
import { formatCoded } from '../../contracts/codes';
import { parseArgs } from '../args';
import { USAGE } from '../usage';

export async function specCommand(args: readonly string[]): Promise<number> {
  const parsed = parseArgs(args, {
    booleans: ['--ir', '--graph', '--next'],
    values: [],
    positionals: 1,
  });
  if (typeof parsed === 'string') {
    console.error(`${parsed}\n${USAGE}`);
    return 2;
  }
  if (
    ['--ir', '--graph', '--next'].filter((o) => parsed.flags.has(o)).length > 1
  ) {
    console.error(`use only one of --ir, --graph, --next\n${USAGE}`);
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
  const result = checkLang(source, {
    file: toPosix(relative(process.cwd(), file)),
  });
  if (!result.ok) {
    for (const e of result.errors)
      console.error(`${file}:${e.line}:${e.column}: ${formatCoded(e)}`);
    return 1;
  }
  const text = parsed.flags.has('--ir')
    ? stableStringify(result.ir)
    : parsed.flags.has('--graph')
      ? stableStringify(workItems(result.ir))
      : parsed.flags.has('--next')
        ? textWaves(result.ir)
            .map((w, i) => `${i + 1}. ${w.join(', ')}\n`)
            .join('')
        : `${JSON.stringify(neutralModel(result.delta, [], EMPTY_IR), null, 2)}\n`;
  // Return only after the write finishes: the caller exits right after, which cuts a large piped output.
  await new Promise<void>((resolve) =>
    process.stdout.write(text, () => resolve()),
  );
  return 0;
}
