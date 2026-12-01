import { posix } from 'node:path';
import type { CompileError, IR } from '../../contracts/ir';
import type { ModuleConfig } from '../config';
import { semanticDiff, type DiffItem } from '../diff';
import { loadModuleText } from './generate';

/**
 * What differs between the code of a module and its text. Adapters are ignored:
 * the text cannot declare them, so they are never drift.
 */
export function textDrift(codeIR: IR, textIR: IR, module: string): DiffItem[] {
  return semanticDiff(codeIR, textIR).filter(
    (d) => d.module === module && !d.id.startsWith('adapter:'),
  );
}

/** The `compile` gate: for each module with `text`, a text error or the drift between it and the code. */
export async function langErrors(
  root: string,
  modules: readonly ModuleConfig[],
  codeIR: IR,
): Promise<CompileError[]> {
  const errors: CompileError[] = [];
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
    const drift = textDrift(codeIR, text.ir, module.name);
    if (drift.length > 0)
      errors.push({
        code: 'lang.drift',
        message: [
          `the code of module "${module.name}" differs from its text; to match the text, the code needs:`,
          ...drift.map((d) => `${d.kind} ${d.id}`),
          'run `bun run agentic generate`',
        ].join('\n'),
        source: file,
      });
  }
  return errors;
}
