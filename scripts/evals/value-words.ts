import { match } from 'ts-pattern';
import {
  duelsOf,
  SWAPS_IN_ALL,
  VALUE_READING,
  type Comparison,
  type First,
  type Note,
  type Pair,
} from './value-rule';

/** The words and the numbers of the answers, as the table `rule.md` writes them (#381). */
const { marginPoints, ceilingPoints } = VALUE_READING;

/**
 * An exact fraction with two decimals, or with as many as it takes to stay on its side of each limit: 9.996 is
 * not printed as 10.00 next to "less than 10 points".
 */
export function decimal(
  above: number,
  below: number,
  limits: readonly number[] = [],
): string {
  const sides = limits.map((limit) => Math.sign(above - limit * below));
  for (let digits = 2; ; digits++) {
    const scale = 10 ** digits;
    // A half goes away from zero.
    const size = Math.round((Math.abs(above) * scale) / below) / scale;
    const shown = Math.sign(above) * size;
    if (
      digits === 12 ||
      limits.every((limit, i) => Math.sign(shown - limit) === sides[i])
    )
      return shown.toFixed(digits);
  }
}

export const inconclusiveWords = (
  detail: Exclude<First['detail'], null>,
  other: 'P' | 'S',
) =>
  `inconclusive: ${match(detail)
    .with('missing-run', () => 'some runs are missing')
    .with(
      'few-runs',
      () =>
        `a few runs carry the gain, and in most duels F is at most ${marginPoints} points ahead`,
    )
    .with(
      'projects-disagree',
      () =>
        `the projects disagree, because F averages less than ${other} in one of them`,
    )
    .with(
      'not-enough-for-the-gain',
      () =>
        `a gain of ${marginPoints} points or more was seen, but there is not enough evidence for it`,
    )
    .with(
      'not-enough-evidence',
      () =>
        `not enough evidence that the gain is ${marginPoints} points or more, or that it is less`,
    )
    .with(
      'no-room',
      () =>
        `P averages more than ${ceilingPoints}% in a project, which leaves little room for a gain of ${marginPoints} points`,
    )
    .exhaustive()}`;
export const firstWords = (first: First) =>
  match(first)
    .with({ outcome: 'inconclusive' }, ({ detail }) =>
      inconclusiveWords(detail, 'P'),
    )
    .with({ outcome: 'helps' }, () => 'helps')
    .with({ outcome: 'harms' }, () => 'harms')
    .with(
      { outcome: 'small-gain' },
      () => `a small gain, of less than ${marginPoints} points on average`,
    )
    .with(
      { outcome: 'no-gain' },
      () => `no gain of ${marginPoints} points or more on average`,
    )
    .exhaustive();

export const noteWords = (note: Note) =>
  note
    ? `; a ${note} of ${marginPoints} points or more was seen, but there is not enough evidence for it`
    : '';

const sum = (values: readonly number[]) => values.reduce((a, b) => a + b, 0);
/** With n - 1, in units. */
const deviation = (runs: readonly number[]) => {
  const mean = sum(runs) / runs.length;
  return Math.sqrt(sum(runs.map((x) => (x - mean) ** 2)) / (runs.length - 1));
};
const signed = (text: string) => (/^-|^0\.0*$/.test(text) ? text : `+${text}`);

export interface NamedPair extends Pair {
  project: string;
}
/** The numbers that go with a comparison: for the text, and as data. `point` is as in `compare`. */
export function numbersOf(
  pairs: readonly NamedPair[],
  point: number,
  { swaps }: Comparison,
) {
  const team = (runs: readonly number[]) => ({
    average: sum(runs) / (runs.length * point),
    worst: Math.min(...runs) / point,
    spread: deviation(runs) / point,
  });
  const averages = (some: readonly Pair[]) => {
    const [f, other] = [
      some.flatMap((pair) => pair.f),
      some.flatMap((pair) => pair.other),
    ];
    const whole = f.length * point;
    const limits = [0, marginPoints, -marginPoints];
    return {
      F: decimal(sum(f), whole, [0, 100]),
      other: decimal(sum(other), whole, [0, ceilingPoints, 100]),
      gain: signed(decimal(sum(f) - sum(other), whole, limits)),
    };
  };
  const projects = pairs.map((pair) => ({
    project: pair.project,
    F: team(pair.f),
    other: team(pair.other),
    gain: (sum(pair.f) - sum(pair.other)) / (pair.f.length * point),
    duels: duelsOf(pair),
    shown: averages([pair]),
  }));
  const all = (result: 'won' | 'tied' | 'lost') =>
    sum(projects.map((p) => p.duels[result]));
  // One division, of whole numbers: a gain of exactly 10 points is 10 in the data too.
  const whole = pairs.length * VALUE_READING.runsPerArm * point;
  const total = (side: 'f' | 'other') =>
    sum(pairs.flatMap((pair) => pair[side]));
  return {
    averages: { F: total('f') / whole, other: total('other') / whole },
    gain: (total('f') - total('other')) / whole,
    duels: { won: all('won'), tied: all('tied'), lost: all('lost') },
    swaps: { ...swaps, of: SWAPS_IN_ALL },
    projects,
    shown: averages(pairs),
  };
}
export type Numbers = ReturnType<typeof numbersOf>;

const thousands = (n: number) => n.toLocaleString('en-US');
/** The averages always come with the count of the swaps. */
export function numbersText(numbers: Numbers, other: 'P' | 'S') {
  const averages = ({ F, other: its, gain }: Numbers['shown']) =>
    `F averages ${F}% and ${other} ${its}%, ${gain} points`;
  const { duels, swaps, projects, shown } = numbers;
  return [
    `In these two projects together, ${averages(shown)}`,
    `(${projects.map((p) => `${p.project}: ${averages(p.shown)}`).join('; ')}).`,
    `F won ${duels.won}, tied ${duels.tied} and lost ${duels.lost} of ${duels.won + duels.tied + duels.lost} duels.`,
    `Ways to swap the two teams inside the blocks that give F as many duels or more, with a tie as half a duel: ${thousands(swaps.F)} of ${thousands(swaps.of)}; for ${other}, ${thousands(swaps.other)}; for ${other} with ${marginPoints} points added to each of its real runs before the swaps, ${thousands(swaps.otherWithHeadStart)}.`,
  ].join(' ');
}

/** What luck alone does, when one of the teams wins. */
export function chanceText(numbers: Numbers, winner: 'F' | 'P' | 'S' | null) {
  if (!winner) return '';
  const { swaps } = numbers;
  const count = winner === 'F' ? swaps.F : swaps.other;
  const never = winner === 'F' ? 'better' : 'worse';
  return `If the order of the runs was drawn, and the framework never made a run ${never}, a result this good for ${winner} would come up with a chance of at most ${thousands(count)} in ${thousands(swaps.of)}.`;
}
