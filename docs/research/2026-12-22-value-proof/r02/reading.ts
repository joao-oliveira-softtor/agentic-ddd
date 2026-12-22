/**
 * Property (c) by enumeration: "if the second sentence is `worth-it`, F does not average 10 points or
 * more below S". Every score is a multiple of 10 points: 3,003 sets of five runs per team and project.
 */
import { readValue } from '../../../../scripts/evals/value-reading';
import {
  averageGap,
  corrected,
  halves,
  input,
  secondSentence,
  type Five,
  type Scores,
} from './reading-model';

const RULES = 10;
function runs(size: number, from = 0): Five[] {
  if (size === 0) return [[]];
  return Array.from({ length: RULES - from + 1 }, (_, i) => from + i).flatMap(
    (x) => runs(size - 1, x).map((rest) => [x, ...rest]),
  );
}
const sets = runs(5);
const sum = (f: Five) => f.reduce((a, b) => a + b, 0);

// A project enters the rules only through three numbers, so equal ones are kept once: F's halves with
// the head start, S's halves without it, and the difference of the sums (the widest is enough here).
type Side = { ahead: number; other: number; gap: number; F: Five; S: Five };
const widest = new Map<string, Side>();
for (const F of sets)
  for (const S of sets) {
    const ahead = halves(F, S, 10, RULES);
    const other = halves(S, F, 0, RULES);
    const gap = sum(S) - sum(F);
    const key = `${ahead} ${other}`;
    if (gap > (widest.get(key)?.gap ?? -Infinity))
      widest.set(key, { ahead, other, gap, F, S });
  }
let worst: { gap: number; F: Scores; S: Scores } | undefined;
for (const a of widest.values())
  for (const b of widest.values())
    if (
      a.ahead + b.ahead >= 74 &&
      a.other + b.other < 74 &&
      a.gap + b.gap > (worst?.gap ?? -Infinity)
    )
      worst = { gap: a.gap + b.gap, F: [a.F, b.F], S: [a.S, b.S] };
console.log(
  `enumerated ${sets.length ** 2} pairs of teams per project, every combination of two projects`,
);
const wide = { F: worst!.F, S: worst!.S, rules: RULES, costF: 7, costS: 10 };
console.log(
  `(c) is FALSE: widest gap on this grid is ${averageGap(wide)} points`,
);
const show = (gapAtLeast: number, c: typeof wide) =>
  console.log(
    `REPLAY ${JSON.stringify({ kind: 'reading', ...c, says: secondSentence(c), gapAtLeast })}`,
  );
show(10, wide);
const zero: Five = [0, 0, 0, 0, 0];
show(0, { ...wide, F: [zero, zero], S: [zero, zero] });

// The model against the code of the repository, and the corrected rule over the code's answers. Steps
// of 5 points, because "less than 10 points worse" cannot happen in steps of 10.
const FINE = 20;
let seed = 376;
const random = (n: number) => {
  seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff;
  return Math.floor((seed / 0x80000000) * n);
};
const five = (score: () => number): Five => Array.from({ length: 5 }, score);
const TRIES = 4000;
const seen = new Map<string, number>();
let differ = 0;
let changed = 0;
let broken = 0;
for (let i = 0; i < TRIES; i++) {
  // Three shapes: free; everyone near one level; near one level, with one run of F per project at zero.
  const level = random(FINE - 2);
  const near = () => level + random(3);
  const any = () => random(FINE + 1);
  const [F, S] = [0, 1].map((team) => {
    const score =
      i % 3 === 0 ? any : () => near() - (team === 0 && level ? 1 : 0);
    const project = () => five(score);
    return [project(), project()] as const;
  }) as [Scores, Scores];
  const c = {
    F: (i % 3 === 2
      ? F.map((f) => [0, ...f.slice(1)])
      : F) as unknown as Scores,
    S,
    rules: FINE,
    costF: 5 + random(7),
    costS: 10,
  };
  const { outcome, detail } = readValue(input(c)).official.second;
  const said = detail ? `${outcome}/${detail}` : outcome;
  seen.set(said, (seen.get(said) ?? 0) + 1);
  if (said !== secondSentence(c)) differ++;
  const fixed = corrected(c, said);
  if (fixed !== said) changed++;
  if (fixed === 'worth-it' && averageGap(c) >= 10) broken++;
}
console.log(
  `model against readValue: ${differ} differences in ${TRIES} seeded cases (${[...seen].map(([k, n]) => `${k} ${n}`).join(', ')})`,
);
console.log(
  `corrected rule over readValue, same cases: ${changed} answers change, ${broken} break (c)`,
);
process.exit(differ || broken ? 1 : 0);
