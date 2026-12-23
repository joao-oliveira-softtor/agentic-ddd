import { posix } from 'node:path';
import type { CompileError, IR } from '../../contracts/ir';
import type { ModuleConfig } from '../config';
import type { ResolvedConventions } from '../conventions';
import type { Delta } from '../delta/schema';
import { semanticDiff, type DiffItem } from '../diff';
import { loadModuleText, moduleFiles, untrackedDrift } from './generate';
import type { Written } from './parse';

/**
 * What differs between the code of a module and its text. Adapters are ignored:
 * the text cannot declare them, so they are never drift.
 */
export function textDrift(codeIR: IR, textIR: IR, module: string): DiffItem[] {
  return semanticDiff(codeIR, textIR).filter(
    (d) => d.module === module && !d.id.startsWith('adapter:'),
  );
}

/** The `compile` gate: for each module with `text`, a text error or the drift between it and the code (what the IR does not carry included); `texts` is the Delta read from each text that checked, `written` the declarations of all of them, as written, `warnings` what was not compared. */
export async function langErrors(
  root: string,
  modules: readonly ModuleConfig[],
  codeIR: IR,
  conventions: ResolvedConventions,
): Promise<{
  readonly errors: CompileError[];
  readonly texts: ReadonlyMap<string, Delta>;
  readonly written: Written;
  readonly warnings: string[];
}> {
  const errors: CompileError[] = [];
  const texts = new Map<string, Delta>();
  const written = new Map<string, string>();
  const warnings: string[] = [];
  for (const module of modules) {
    if (module.text === undefined) continue;
    const file = posix.join(module.path, module.text);
    const text = await loadModuleText(root, module);
    if (!text.ok) {
      for (const e of text.errors)
        errors.push({
          code: e.code,
          message: e.message,
          source: `${file}:${e.line}:${e.column}`,
        });
      continue;
    }
    texts.set(module.name, text.delta);
    for (const [id, source] of text.written) written.set(id, source);
    const untracked = untrackedDrift({
      module,
      text,
      codeIR,
      files: await moduleFiles(root, module.path),
      conventions,
    });
    warnings.push(...untracked.warnings);
    const drift = [
      ...textDrift(codeIR, text.ir, module.name).map((d) => `${d.kind} ${d.id}`),
      ...untracked.drift.map((label) => `modified ${label}`),
    ];
    if (drift.length > 0)
      errors.push({
        code: 'lang.drift',
        message: [
          `the code of module "${module.name}" differs from its text; to match the text, the code needs:`,
          ...drift,
          'run `bun run agentic generate`',
        ].join('\n'),
        source: file,
      });
  }
  return { errors, texts, written, warnings };
}
