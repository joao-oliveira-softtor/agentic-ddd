/**
 * The second sentence (F against S), written again from the text of section 4 of
 * `2026-12-22-value-measurement-design.md` and not from `value-reading.ts`, so the two can be compared.
 * Scores are rules obeyed out of `rules`, the same number in both projects.
 */
import type { ValueInput } from '../../../../scripts/evals/value-reading';
import type { RunRecord, Score } from '../../../../scripts/evals/value-record';

export type Five = readonly number[];
export type Scores = readonly [Five, Five];
export interface Case {
  F: Scores;
  S: Scores;
  rules: number;
  /** Cost of a whole run, in USD. */
  costF: number;
  costS: number;
}

const total = (s: Scores) => s.flat().reduce((a, b) => a + b, 0);
/** Points that F is below S on average, over the ten runs of each. */
export const averageGap = ({ F, S, rules }: Pick<Case, 'F' | 'S' | 'rules'>) =>
  (10 * (total(S) - total(F))) / rules;

/** Duels in halves; `margin` is the head start of `a`, in points. */
export function halves(a: Five, b: Five, margin: number, rules: number) {
  let n = 0;
  for (const x of a)
    for (const y of b) {
      const d = 100 * (x - y) + margin * rules;
      n += d > 0 ? 2 : d === 0 ? 1 : 0;
    }
  return n;
}
const both = (a: Scores, b: Scores, margin: number, rules: number) =>
  halves(a[0], b[0], margin, rules) + halves(a[1], b[1], margin, rules);

/** Rules 1 to 5 of the text, in order, for costs measured in full. */
export function secondSentence(c: Case): string {
  const { F, S, rules } = c;
  const notBelow = ([0, 1] as const).every(
    (p) => F[p].reduce((a, b) => a + b, 0) >= S[p].reduce((a, b) => a + b, 0),
  );
  const cheap = 10 * c.costF <= 8 * c.costS;
  const close = both(F, S, 10, rules) >= 74;
  if (both(F, S, 0, rules) >= 74 && averageGap(c) <= -10 && notBelow)
    return 'better';
  if (both(S, F, 0, rules) >= 74)
    return cheap && close ? 'not-worth-it/but-cheaper' : 'not-worth-it';
  if (cheap && close) return 'worth-it';
  if (c.costF >= c.costS && both(F, S, 0, rules) < 74) return 'not-worth-it';
  return 'not-shown/no-rule-applies';
}

/**
 * The proposed correction: both uses of "less than 10 points worse" also need the averages to say it.
 * "Worth it" becomes "not shown", and "not worth it, but cheaper" loses the words after the comma.
 */
export function corrected(c: Case, said = secondSentence(c)): string {
  if (averageGap(c) < 10) return said;
  if (said === 'worth-it') return 'not-shown/no-rule-applies';
  return said === 'not-worth-it/but-cheaper' ? 'not-worth-it' : said;
}

/** The whole input of `readValue` for a case; P and H are filled with zeros and are not read here. */
export function input(c: Case, cutF = false, cutS = false): ValueInput {
  const ids = Array.from({ length: c.rules }, (_, i) => `R${i}`);
  const scoreOf = (n: number): Score =>
    Object.fromEntries(ids.map((id, i) => [id, i < n]));
  const records: RunRecord[] = [];
  const scores: ValueInput['scores'][number][] = [];
  const none: Scores = [Array(5).fill(0), Array(5).fill(0)];
  const teams = [
    ['F', c.F, c.costF, cutF],
    ['S', c.S, c.costS, cutS],
    ['P', none, 1, false],
    ['H', none, 1, false],
  ] as const;
  for (const [arm, obeyed, cost, cutByTime] of teams)
    (['alpha', 'beta'] as const).forEach((project, p) =>
      obeyed[p]!.forEach((n, i) => {
        const session = {
          step: 'prepare' as const,
          model: 'sonnet' as const,
          durationMs: 1,
          cutByTime,
        };
        const base = {
          project,
          run: i + 1,
          sessions: [
            { ...session, stage: 'build' as const, costUsd: cost },
            { ...session, stage: 'change' as const, costUsd: 0 },
          ],
        };
        records.push(
          arm === 'F'
            ? { ...base, arm, sonnetShare: 0, verifyDone: true, missingUses: 0 }
            : arm === 'P'
              ? { ...base, arm, sonnetShare: 0 }
              : { ...base, arm },
        );
        scores.push({
          project,
          arm,
          run: i + 1,
          build: scoreOf(n),
          final: scoreOf(n),
        });
      }),
    );
  const inForce = { build: ids, final: ids };
  return {
    records,
    scores,
    rules: { alpha: inForce, beta: inForce },
    findings: [],
  };
}
