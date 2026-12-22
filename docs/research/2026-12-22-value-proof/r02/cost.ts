/**
 * Property (a) by enumeration: `5*C_F*N_S <= 4*C_S*N_F` says "F costs at most 80% of S per run".
 * Costs are whole billionths of a dollar and counts are whole, as in `value-reading.ts`.
 */
import { readValue } from '../../../../scripts/evals/value-reading';
import { input, type Scores } from './reading-model';

const COST = 60;
const RUNS = 9;
const range = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => from + i);

/** Compares a/b with c/d digit by digit (continued fractions), with no multiplication and no rounding. */
function compare(a: number, b: number, c: number, d: number): number {
  const whole = Math.floor(a / b) - Math.floor(c / d);
  if (whole !== 0) return Math.sign(whole);
  const [left, right] = [a % b, c % d];
  if (left === 0 || right === 0) return Math.sign(left) - Math.sign(right);
  return compare(d, right, b, left);
}

// With these scores each cost band has its own answer.
const F: Scores = [Array(5).fill(1), Array(5).fill(1)];
const answerOf = (f: number, s: number, cutF: boolean, cutS: boolean) => {
  const c = { F, S: F, rules: 1, costF: f / 1e9, costS: s / 1e9 };
  const { outcome, detail } = readValue(input(c, cutF, cutS)).official.second;
  return detail ? `${outcome}/${detail}` : outcome;
};

// 1. Counts and the cost of S above zero: the multiplied bound is the ratio.
let checked = 0;
let wrong = 0;
const float: string[] = [];
for (const cF of range(0, COST))
  for (const cS of range(1, COST))
    for (const nF of range(1, RUNS))
      for (const nS of range(1, RUNS)) {
        checked++;
        const bound = 5 * cF * nS <= 4 * cS * nF;
        const ratio = compare(cF * nS, nF * cS, 4, 5) <= 0;
        if (bound !== ratio) wrong++;
        const divided = cF / nF / (cS / nS);
        if (divided <= 0.8 !== ratio)
          float.push(`(${cF}/${nF})/(${cS}/${nS}) = ${divided}`);
      }
console.log(
  `positive inputs: ${checked} checked, ${wrong} where the bound is not the ratio`,
);
console.log(
  `the ratio written with divisions in TypeScript: ${float.length} wrong answers, first ${float[0]} (exactly 0.8)`,
);
const cents = 0.01 + 0.23;
console.log(
  `dollars added as TypeScript numbers: 0.01 + 0.23 <= 0.8 * 0.30 is ${cents <= 0.8 * 0.3} (24 cents is exactly 80%); readValue, in billionths, says "${answerOf(cents * 1e9, 0.3 * 1e9, false, false)}"`,
);

// 2. Without each condition, the first input where the bound holds and the ratio does not exist.
const zero = { cF: 7, nF: 1, cS: 1, nS: 1 };
for (const [dropped, values] of [
  ['N_S > 0', { ...zero, nS: 0 }],
  ['N_F > 0', { ...zero, nF: 0 }],
  ['C_S > 0', { ...zero, cS: 0 }],
] as const) {
  const cF = range(0, COST)
    .reverse()
    .find((c) => 5 * c * values.nS <= 4 * values.cS * values.nF);
  console.log(`without ${dropped}: the bound still says "cheap"`);
  console.log(`REPLAY ${JSON.stringify({ kind: 'cost', ...values, cF })}`);
}

// 3. Costs measured in part, on `readValue` itself: the outcome (not the words after it) must be the one
// every completed cost would give. Three patterns of scores, out of 50 rules: equal, S a little above, F above.
let unsound = 0;
const TOP = 60;
const flat = (n: number): Scores => [Array(5).fill(n), Array(5).fill(n)];
for (const [name, F, S] of [
  ['equal scores', flat(25), flat(25)],
  ['S 2 points above', flat(25), flat(26)],
  ['F 20 points above', flat(35), flat(25)],
] as const) {
  const read = (f: number, s: number, cutF: boolean, cutS: boolean) =>
    readValue(
      input({ F, S, rules: 50, costF: f / 1e9, costS: s / 1e9 }, cutF, cutS),
    ).official.second;
  const full = range(0, TOP).map((f) =>
    range(0, TOP).map((s) => read(f, s, false, false)),
  );
  let cases = 0;
  let words = 0;
  for (const cutF of [false, true])
    for (const cutS of [false, true])
      for (const f of range(0, 8))
        for (const s of range(0, 8)) {
          const possible = range(f, cutF ? TOP : f).flatMap((x) =>
            range(s, cutS ? TOP : s).map((y) => full[x]![y]!),
          );
          const said = read(f, s, cutF, cutS);
          cases++;
          if (said.detail === 'cost-measured-in-part') continue;
          if (possible.some((p) => p.outcome !== said.outcome)) unsound++;
          if (possible.some((p) => p.detail !== said.detail)) words++;
        }
  console.log(
    `partial costs, ${name}: ${cases} checked, ${unsound} outcomes that a missing cost could change, ${words} where it could change the words after the outcome`,
  );
}
console.log(
  `both costs zero: readValue says "${answerOf(0, 0, false, false)}"`,
);

// 4. Where whole billionths stop being exact: 100 * total above 2^53.
const edge = (cost: number) => 100 * cost <= Number.MAX_SAFE_INTEGER;
const top = Math.floor(Number.MAX_SAFE_INTEGER / 100);
console.log(
  `exact up to US$ ${(top / 1e9).toFixed(2)} per team (${edge(top)}, one more ${edge(top + 1)})`,
);
process.exit(wrong || unsound ? 1 : 0);
