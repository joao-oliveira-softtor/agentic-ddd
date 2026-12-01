import { validateDelta, type Delta } from '../delta/schema';
import type { IR } from '../../contracts/ir';
import { langIR } from './build-ir';
import { parseLang, positionOf } from './parse';
import type { LangError } from './tokens';

export type CheckResult =
  { ok: true; delta: Delta; ir: IR } | { ok: false; errors: LangError[] };

// Same position keeps the validateDelta order (path, code, message): the sort is stable.
const compareErrors = (a: LangError, b: LangError): number =>
  a.line - b.line || a.column - b.column;

export function checkLang(
  source: string,
  options: { readonly file?: string } = {},
): CheckResult {
  const parsed = parseLang(source);
  if (!parsed.ok) return parsed;
  const checked = validateDelta(parsed.delta);
  if (checked.ok)
    return {
      ok: true,
      delta: checked.delta,
      ir: langIR({
        delta: checked.delta,
        positions: parsed.positions,
        file: options.file ?? 'module.agentic',
      }),
    };
  return {
    ok: false,
    errors: checked.errors
      .map(({ code, message, path }) => ({
        code,
        message,
        ...positionOf(parsed.positions, path),
      }))
      .sort(compareErrors),
  };
}
