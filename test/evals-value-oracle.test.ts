// An independent oracle of the reading rule, against the cases of the table (#385).
import { describe, expect, test } from 'bun:test';
import table from '../docs/superpowers/validation/2026-12-22-value-measurement/rule-cases.json';
import { campaign, type Spec } from './helpers/value-campaigns';
import { readOracle } from './helpers/value-oracle';

interface Case extends Spec {
  id: string;
  first?: string;
  quality?: string;
  money?: string;
  note?: string;
}
const cases = table.cases as unknown as Case[];

/** The words as the table prints them, next to the case data. */
function wordsOf(q: 'first' | 'quality' | 'money', answer: string): string {
  const words = (a: string) =>
    table.answers[q].find((x) => x.answer === a)!.words;
  const [, joined] = answer.split('no-claim: ');
  if (!joined) return words(answer);
  return `no claim: ${joined
    .split(', ')
    .map((name) => words(`no-claim: ${name}`).replace('no claim: ', ''))
    .join('; ')}`;
}
const noteOf = (q: string, note: string) =>
  table.notes.find((n) => n.question === q && n.note === note)!.words;

describe('the oracle against the cases of the table', () => {
  test(`the ${cases.length} cases, in both readings`, () => {
    for (const c of cases) {
      const read = readOracle(campaign(c));
      for (const r of [read.official, read.withoutFindings])
        for (const q of ['first', 'quality', 'money'] as const)
          if (c[q]) {
            expect([c.id, q, r[q].answer]).toEqual([c.id, q, c[q]!]);
            expect(r[q].words).toBe(
              wordsOf(q, c[q]!) +
                (q === (c.first ? 'first' : 'quality') && c.note
                  ? noteOf(q, c.note)
                  : ''),
            );
          }
      const noted = c.first
        ? read.official.first.note
        : read.official.quality.note;
      expect([c.id, noted]).toEqual([c.id, c.note ?? null]);
    }
  }, 5_000);
});
