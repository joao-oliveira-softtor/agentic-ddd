import type { Coded } from '../../contracts/codes';
import { show } from '../delta/schema';

export interface Position {
  readonly line: number;
  readonly column: number;
}

export interface LangError extends Coded, Position {}

export type TokenKind = 'name' | 'text' | 'sign' | 'number' | 'end';

export interface Token extends Position {
  readonly kind: TokenKind;
  readonly value: string;
  /** Where the token is in `src`, end excluded. */
  readonly start: number;
  readonly end: number;
}

export type TokenizeResult =
  { ok: true; tokens: Token[]; src: string } | { ok: false; error: LangError };

// \p{M}: a mark continues a name (ẹ́ is e + two marks) but never starts one.
// Set subtraction (v flag), not a lookahead: Bun's regex engine drops a match that ends before an excluded character
// when the lookahead sits inside a repeated group. Hangul fillers are letters but invisible, so they never belong in a name.
const LETTER_OR_DIGIT = String.raw`[[\p{L}\p{M}\p{Nd}_]--\p{Default_Ignorable_Code_Point}]`;
const FIRST_LETTER = String.raw`[[\p{L}_]--\p{Default_Ignorable_Code_Point}]`;
// A hyphen continues a name only when a letter, digit or _ follows it.
const NAME = new RegExp(
  String.raw`${FIRST_LETTER}${LETTER_OR_DIGIT}*(?:-${LETTER_OR_DIGIT}+)*`,
  'vy',
);
const NUMBER = /\d+/y;
// Invisible or confusable characters (a plain space stays) are shown as U+XXXX in messages.
const INVISIBLE = /(?! )[\p{Cc}\p{Cf}\p{Z}\p{Default_Ignorable_Code_Point}]/gu;
/** A name for a message: invisibles as U+XXXX, then quoted and cut at 80 characters. */
export function shown(value: string): string {
  return show(
    value.replace(
      INVISIBLE,
      (c) =>
        `U+${c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')}`,
    ),
  );
}
const SIGN = /->|[{}():,|?.[\]]/y;
const SKIPPED = /(?:[ \t\r]+|\/\/[^\n]*)+/y;
const ESCAPES: Readonly<Record<string, string>> = {
  '"': '"',
  '\\': '\\',
  n: '\n',
};

const fail = (message: string, at: Position): TokenizeResult => ({
  ok: false,
  error: { code: 'lang.syntax', message, ...at },
});

function matchAt(re: RegExp, src: string, i: number): string | undefined {
  re.lastIndex = i;
  return re.exec(src)?.[0];
}

// The whole character at `i`, not half of a surrogate pair.
const charAt = (src: string, i: number): string =>
  String.fromCodePoint(src.codePointAt(i) as number);

type Text = { value: string; end: number } | { message: string; at: number };

// Reads from the opening quote at `start`; a failure carries the index to blame.
function readText(src: string, start: number): Text {
  let value = '';
  for (let i = start + 1; i < src.length && src[i] !== '\n'; i++) {
    const c = src[i] as string;
    if (c === '"') return { value, end: i + 1 };
    if (c !== '\\') {
      value += c;
      continue;
    }
    const next = src[i + 1];
    // A backslash ending the line (LF or CRLF) or the file leaves the text unclosed, not badly escaped.
    if (next === undefined || next === '\n' || next === '\r') break;
    const resolved = ESCAPES[next];
    if (resolved === undefined) {
      return {
        message: `unknown escape "\\${shown(charAt(src, i + 1)).slice(1, -1)}"`,
        at: i,
      };
    }
    value += resolved;
    i++;
  }
  return { message: 'text is not closed on the same line', at: start };
}

function readWord(
  src: string,
  i: number,
): { kind: 'name' | 'sign' | 'number'; value: string } | undefined {
  const name = matchAt(NAME, src, i);
  if (name !== undefined) return { kind: 'name', value: name };
  const number = matchAt(NUMBER, src, i);
  if (number !== undefined) return { kind: 'number', value: number };
  const sign = matchAt(SIGN, src, i);
  return sign === undefined ? undefined : { kind: 'sign', value: sign };
}

/** `src` is the text the tokens point into: the source in NFC, without its BOM. */
export function tokenize(source: string): TokenizeResult {
  const src = source.normalize('NFC').replace(/^\uFEFF/, '');
  const tokens: Token[] = [];
  let i = 0;
  let line = 1;
  let lineStart = 0;
  while (i < src.length) {
    const here = { line, column: i - lineStart + 1 };
    const skipped = matchAt(SKIPPED, src, i);
    if (skipped !== undefined) {
      i += skipped.length;
    } else if (src[i] === '\n') {
      line++;
      lineStart = ++i;
    } else if (src[i] === '"') {
      const text = readText(src, i);
      if ('message' in text) {
        return fail(text.message, { line, column: text.at - lineStart + 1 });
      }
      tokens.push({
        kind: 'text',
        value: text.value,
        ...here,
        start: i,
        end: text.end,
      });
      i = text.end;
    } else {
      const word = readWord(src, i);
      if (word === undefined) {
        return fail(`unknown character ${shown(charAt(src, i))}`, here);
      }
      const end = i + word.value.length;
      tokens.push({ ...word, ...here, start: i, end });
      i = end;
    }
  }
  const column = i - lineStart + 1;
  tokens.push({ kind: 'end', value: '', line, column, start: i, end: i });
  return { ok: true, tokens, src };
}
