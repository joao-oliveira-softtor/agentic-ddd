import type { Written } from './parse';
import { tokenize } from './tokens';

/** The declaration of `id` as written, then the `value` types it cites, directly or through another value; `undefined` when the text has no such item. */
export function writtenItem(written: Written, id: string): string | undefined {
  if (!written.has(id)) return undefined;
  const ids = new Set([id]);
  // A Set visits what is added during the loop, so a cited value brings the ones it cites.
  for (const cited of ids) {
    const lexed = tokenize(written.get(cited)!);
    if (!lexed.ok) continue;
    for (const { kind, value } of lexed.tokens)
      if (kind === 'name' && written.has(`valueobject:${value}`))
        ids.add(`valueobject:${value}`);
  }
  return [...ids].map((i) => written.get(i)).join('\n\n');
}
