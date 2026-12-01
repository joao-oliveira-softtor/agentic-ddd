import { readFile } from 'node:fs/promises';
import { posix, resolve } from 'node:path';
import { AgenticError } from '../../contracts/codes';
import type { IR } from '../../contracts/ir';
import type { ModuleConfig } from '../config';
import type { ResolvedConventions } from '../conventions';
import { renderText } from '../delta/render';
import { semanticDiff } from '../diff';
import { checkLang, type CheckResult } from './check';
import type { LangError } from './tokens';

/** The ok branch of `checkLang`. */
export type CheckOk = Extract<CheckResult, { ok: true }>;

export interface GenerateResult {
  /** Relative to the project root. */
  readonly write: readonly { path: string; content: string }[];
  /** Files to delete, relative to the project root. */
  readonly remove: readonly string[];
  /** Ids of the items that changed (for the command output). */
  readonly changed: readonly string[];
  /** Hint lines (rename). */
  readonly hints: readonly string[];
}

const failure = (code: LangError['code'], message: string): CheckResult => ({
  ok: false,
  errors: [{ code, message, line: 1, column: 1 }],
});

/**
 * Reads `<module.path>/<text>`, checks it and confirms its `module` is the config `name`.
 * The one way `generate` (and the drift gate) read the text of a module.
 */
export async function loadModuleText(
  root: string,
  module: ModuleConfig,
): Promise<CheckResult> {
  const file = posix.join(module.path, module.text ?? '');
  const source = await readFile(resolve(root, file), 'utf8').catch(
    () => undefined,
  );
  if (source === undefined)
    return failure('lang.file-unreadable', `${file}: cannot read the file`);
  const checked = checkLang(source, { file });
  if (checked.ok && checked.ir.modules[0]?.name !== module.name)
    return failure(
      'lang.module-mismatch',
      `${file}: the text declares module "${checked.ir.modules[0]?.name}" but agentic.config.ts names it "${module.name}"`,
    );
  return checked;
}

const unsupported = (what: string): AgenticError =>
  new AgenticError(
    'lang.generate-unsupported',
    `${what}: generate over existing code arrives in a later slice`,
  );

/**
 * The files to write so the code of a text module that has none matches its text.
 * Pure: the command does the writing.
 */
export function generateModule(input: {
  readonly module: ModuleConfig;
  readonly text: CheckOk;
  readonly codeIR: IR;
  /** Contents of the .ts files of the module folder, by path relative to the root. */
  readonly files: ReadonlyMap<string, string>;
  readonly allowRemove: boolean;
  readonly conventions: ResolvedConventions;
}): GenerateResult {
  const { module, text, codeIR, files, conventions } = input;
  const diff = semanticDiff(codeIR, text.ir).filter(
    (d) => d.module === module.name,
  );
  for (const d of diff)
    if (d.kind !== 'added') throw unsupported(`${d.id} is ${d.kind}`);
  const write = renderText(text.delta, text.extras, { conventions })
    .map((f) => ({ path: posix.join(module.path, f.path), content: f.content }))
    .filter((f) => !files.has(f.path));
  // shortcut: an added item whose file exists is told apart only when no file at all is new; a file per item arrives with the later slice.
  if (diff.length > 0 && write.length === 0)
    throw unsupported('the files of the added items already exist');
  return {
    write: diff.length === 0 ? [] : write,
    remove: [],
    changed: diff.map((d) => d.id),
    hints: [],
  };
}
