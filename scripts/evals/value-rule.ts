/**
 * The reading rule of the value measurement, as the table `rule.md` writes it (#381): pure, over whole numbers,
 * so a result exactly at a limit is read as at the limit.
 */

/** Every number is "(proposed)": the owner has not signed any of them. This is the only place that has them. */
export const VALUE_READING = {
  signed: false,
  projects: 2,
  runsPerArm: 5,
  /** Of the 1,024 swaps: at most this many may give a team as many duels as it has. */
  swapsToWin: 51,
  /** Of the 50 duels: only for the second sentence, until #384. */
  duelsNeeded: 37,
  costCeilingPercent: 80,
  marginPoints: 10,
  /** P averaging above this in a project leaves little room for the margin. */
  ceilingPoints: 85,
  sonnetShareGapPoints: 15,
  /** At most this at the end: a dead run. It is what the design accepts for an empty system. */
  deadPercent: 10,
  /** A larger difference of lost attempts between F and P may break the limit of 5%. */
  lostAttemptsGap: 1,
} as const;
const SWAPS = 1 << VALUE_READING.runsPerArm;
export const SWAPS_IN_ALL = SWAPS ** VALUE_READING.projects;

const sum = (values: readonly number[]) => values.reduce((a, b) => a + b, 0);

/** The five runs of the two teams in one project, in the order of the blocks, in any whole unit. */
export interface Pair {
  f: readonly number[];
  other: readonly number[];
}
const turned = ({ f, other }: Pair): Pair => ({ f: other, other: f });

export function duelsOf({ f, other }: Pair) {
  const all = f.flatMap((x) => other.map((y) => Math.sign(x - y)));
  const count = (result: number) => all.filter((d) => d === result).length;
  return { won: count(1), tied: count(0), lost: count(-1) };
}
const halves = (pair: Pair) => {
  const { won, tied } = duelsOf(pair);
  return 2 * won + tied;
};
/** The half duels of F after each way to swap the two teams inside the blocks; the first swaps nothing. */
const swapped = ({ f, other }: Pair) =>
  Array.from({ length: SWAPS }, (_, ways) => {
    const swap = (own: readonly number[], its: readonly number[]) =>
      own.map((x, block) => ((ways >> block) & 1 ? its[block]! : x));
    return halves({ f: swap(f, other), other: swap(other, f) });
  });
/** How many of the 1,024 swaps give F as many duels as it has, or more. */
export function swapsAsGood(pairs: readonly Pair[]) {
  const [one, two] = pairs.map(swapped) as [number[], number[]];
  const real = one[0]! + two[0]!;
  return sum(one.map((x) => two.filter((y) => x + y >= real).length));
}

/** What the answers need to know of F and another team. `point` is how many units one point of a run has. */
export function compare(pairs: readonly Pair[], point: number) {
  const { runsPerArm, marginPoints, ceilingPoints, swapsToWin } = VALUE_READING;
  /** Units of a point in the sum of the runs of a project. */
  const inProject = point * runsPerArm;
  const gains = pairs.map(({ f, other }) => sum(f) - sum(other));
  const ahead = pairs.map(({ f, other }) => ({
    f: other.map((x) => x + marginPoints * point),
    other: f,
  }));
  const swaps = {
    F: swapsAsGood(pairs),
    other: swapsAsGood(pairs.map(turned)),
    otherWithHeadStart: swapsAsGood(ahead),
  };
  const gain = sum(gains);
  return {
    swaps,
    fWins: swaps.F <= swapsToWin,
    otherWins: swaps.other <= swapsToWin,
    otherWinsAhead: swaps.otherWithHeadStart <= swapsToWin,
    gain: Math.sign(gain),
    largeGain: gain >= marginPoints * inProject * pairs.length,
    largeLoss: gain <= -marginPoints * inProject * pairs.length,
    belowInOne: gains.some((g) => g < 0),
    otherAboveCeiling: pairs.some(
      ({ other }) => sum(other) > ceilingPoints * inProject,
    ),
  };
}
export type Comparison = ReturnType<typeof compare>;

export type First =
  | { outcome: 'helps' | 'harms' | 'small-gain' | 'no-gain'; detail: null }
  | {
      outcome: 'inconclusive';
      detail:
        | 'missing-run'
        | 'few-runs'
        | 'projects-disagree'
        | 'not-enough-for-the-gain'
        | 'not-enough-evidence'
        | 'no-room';
    };
const inconclusive = <D extends string>(detail: D) => ({
  outcome: 'inconclusive' as const,
  detail,
});
const answer = <O extends string>(outcome: O) => ({ outcome, detail: null });

/** F wins, by the margin or more, and is below in no project. */
const isBetter = (c: Comparison) => c.fWins && c.largeGain && !c.belowInOne;
const isWorse = (c: Comparison) => c.otherWins && c.gain < 0;

/** The table of the first question, from its first line to its last. */
export function firstAnswer(c: Comparison | null): First {
  if (!c) return inconclusive('missing-run');
  if (isBetter(c))
    return c.otherWinsAhead ? inconclusive('few-runs') : answer('helps');
  if (isWorse(c)) return answer('harms');
  if (c.largeGain)
    return inconclusive(
      c.belowInOne ? 'projects-disagree' : 'not-enough-for-the-gain',
    );
  return underTheMargin(c);
}
function underTheMargin(c: Comparison): First {
  if (!c.otherWinsAhead) return inconclusive('not-enough-evidence');
  if (c.otherAboveCeiling) return inconclusive('no-room');
  return answer(c.fWins && c.gain > 0 ? 'small-gain' : 'no-gain');
}

/** A size that the averages show and that an answer about evidence does not say: its words get a note. */
export type Note = 'gain' | 'loss' | null;
/** A gain not shown has its own answers here, and `harms` says the loss. */
export const firstNote = (first: First, c: Comparison | null): Note =>
  c?.largeLoss && first.outcome !== 'harms' ? 'loss' : null;
