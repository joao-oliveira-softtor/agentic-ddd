import type { IR } from '../../contracts/ir';
import { contractsOf } from '../graph';
import type { Written } from './parse';
import { tokenize } from './tokens';

// A lone CR ends a line in Markdown: shown as `\r` inside a text or a comment, a space between words.
const TEXT_COMMENT_OR_CR = /"(?:[^"\\\n]|\\.)*"|\/\/[^\n]*|\r/g;

const showCr = (source: string): string =>
  source
    .replaceAll('\r\n', '\n')
    .replace(TEXT_COMMENT_OR_CR, (m) =>
      m === '\r' ? ' ' : m.replaceAll('\r', '\\r'),
    );

/** The declaration of `id` as written, then the methods it uses (each under its name) and the ports it needs, then the `value` types all of them cite, directly or through another value; `undefined` when the text has no such item. */
export function writtenItem(
  written: Written,
  ir: IR,
  id: string,
): string | undefined {
  if (!written.has(id)) return undefined;
  const ids = new Set([
    id,
    ...contractsOf(ir, id).filter((i) => written.has(i)),
  ]);
  // A Set visits what is added during the loop, so a cited value brings the ones it cites.
  for (const cited of ids) {
    const lexed = tokenize(written.get(cited)!);
    if (!lexed.ok) continue;
    for (const { kind, value } of lexed.tokens)
      if (kind === 'name' && written.has(`valueobject:${value}`))
        ids.add(`valueobject:${value}`);
  }
  const title = (i: string): string =>
    i !== id && i.startsWith('method:') ? `// ${i.slice(7)}\n` : '';
  return [...ids].map((i) => title(i) + showCr(written.get(i)!)).join('\n\n');
}
