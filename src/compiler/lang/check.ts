import { validateDelta, type Delta } from '../delta/schema';
import { parseLang, type Positions } from './parse';
import type { LangError, Position } from './tokens';

export type CheckResult =
  { ok: true; delta: Delta } | { ok: false; errors: LangError[] };

const LAST_SEGMENT = /(\[\d+\]|\.[^.[\]]+)$/;
const START: Position = { line: 1, column: 1 };

/** The position of `path`, or of its closest parent that has one; 1:1 when none does. */
export function positionOf(positions: Positions, path: string): Position {
  for (let p = path; p !== ''; p = p.replace(LAST_SEGMENT, '')) {
    const found = positions.get(p);
    if (found) return found;
    if (!LAST_SEGMENT.test(p)) break;
  }
  return START;
}

// Same position keeps the validateDelta order (path, code, message): the sort is stable.
const compareErrors = (a: LangError, b: LangError): number =>
  a.line - b.line || a.column - b.column;

export function checkLang(source: string): CheckResult {
  const parsed = parseLang(source);
  if (!parsed.ok) return parsed;
  const checked = validateDelta(parsed.delta);
  if (checked.ok) return checked;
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
