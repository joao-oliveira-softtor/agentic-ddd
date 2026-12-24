import type { IR } from '../../contracts/ir';
import { contractsOf } from '../graph';
import { KEYWORDS } from './keywords';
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

const DATA = new RegExp(`(?:^|[\\s{}])(?:${KEYWORDS.data.join('|')})\\s*\\{`);

/** The text has the `data` section of an entity (texts and comments are not code). */
export const declaresData = (text: string): boolean =>
  DATA.test(text.replace(TEXT_COMMENT_OR_CR, ' '));

/** The declaration of `id` as written, for a method the `data` of its entity, then the methods the item uses (each under its name) and the ports it needs, then the `value` types all of them cite, directly or through another value; `undefined` when the text has no such item. */
export function writtenItem(
  written: Written,
  ir: IR,
  id: string,
): string | undefined {
  if (!written.has(id)) return undefined;
  const data = id.replace(/^method:(\w+)\..*$/, 'data:$1');
  const ids = new Set([
    id,
    ...[data, ...contractsOf(ir, id)].filter((i) => written.has(i)),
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
