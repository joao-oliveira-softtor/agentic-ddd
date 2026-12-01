import { readFile } from 'node:fs/promises';
import { isAbsolute, relative, resolve } from 'node:path';
import { stableStringify } from '../../compiler/canonical';
import { toPosix } from '../../compiler/ir';
import { neutralModel } from '../../compiler/bundle/neutral';
import { EMPTY_IR } from '../../compiler/diff';
import { workItems } from '../../compiler/graph';
import {
  checkLang,
  textBrief,
  textPacket,
  textWaves,
} from '../../compiler/lang/index';
import type { IR } from '../../contracts/ir';
import { AgenticError, formatCoded } from '../../contracts/codes';
import { parseArgs } from '../args';
import { USAGE } from '../usage';

const BOOLEANS = ['--ir', '--graph', '--next'] as const;
const VALUES = ['--packet', '--brief'] as const;

function render(
  option: string | undefined,
  item: string,
  ir: IR,
  delta: Parameters<typeof neutralModel>[0],
): string {
  switch (option) {
    case '--ir':
      return stableStringify(ir);
    case '--graph':
      return stableStringify(workItems(ir));
    case '--next':
      return textWaves(ir)
        .map((w, i) => `${i + 1}. ${w.join(', ')}\n`)
        .join('');
    case '--packet':
      return textPacket(ir, item);
    case '--brief':
      return textBrief(ir, item);
    default:
      return `${JSON.stringify(neutralModel(delta, [], EMPTY_IR), null, 2)}\n`;
  }
}

function isOutsideRoot(file: string): boolean {
  const rel = toPosix(relative(process.cwd(), resolve(file)));
  return rel === '..' || rel.startsWith('../') || isAbsolute(rel);
}

function chosenOption(parsed: {
  flags: ReadonlySet<string>;
  values: ReadonlyMap<string, string>;
}): string | undefined | Error {
  const all = [...BOOLEANS, ...VALUES];
  const chosen = all.filter((o) => parsed.flags.has(o) || parsed.values.has(o));
  if (chosen.length > 1) return new Error(`use only one of ${all.join(', ')}`);
  return chosen[0];
}

function tryRender(
  file: string,
  ...args: Parameters<typeof render>
): string | undefined {
  try {
    return render(...args);
  } catch (error) {
    if (!(error instanceof AgenticError)) throw error;
    console.error(`${file}: ${formatCoded(error)}`);
    return undefined;
  }
}

export async function specCommand(args: readonly string[]): Promise<number> {
  const parsed = parseArgs(args, {
    booleans: BOOLEANS,
    values: VALUES,
    positionals: 1,
  });
  if (typeof parsed === 'string') {
    console.error(`${parsed}\n${USAGE}`);
    return 2;
  }
  const option = chosenOption(parsed);
  if (option instanceof Error) {
    console.error(`${option.message}\n${USAGE}`);
    return 2;
  }
  const file = parsed.positionals[0]!;
  if (
    option !== undefined &&
    parsed.values.has(option) &&
    isOutsideRoot(file)
  ) {
    const outside = {
      code: 'lang.file-outside-root',
      message: 'the file is outside the current folder',
    } as const;
    console.error(`${file}: ${formatCoded(outside)}`);
    return 1;
  }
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
  const text = tryRender(
    file,
    option,
    parsed.values.get(option ?? '') ?? '',
    result.ir,
    result.delta,
  );
  if (text === undefined) return 1;
  // Return only after the write finishes: the caller exits right after, which cuts a large piped output.
  await new Promise<void>((resolve) =>
    process.stdout.write(text, () => resolve()),
  );
  return 0;
}
