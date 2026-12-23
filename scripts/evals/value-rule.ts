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
  marginPoints: 10,
  /** P averaging above this in a project leaves little room for the margin. */
  ceilingPoints: 85,
  /** Of the cost of S: F costs at most this to be cheaper. */
  costCeilingPercent: 80,
  /** Systems that F finishes in each project, at least, to be cheaper. */
  finishedInProject: 4,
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
    farBelowInOne: gains.some((g) => g <= -marginPoints * inProject),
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

export type Quality =
  | {
      outcome: 'better' | 'slightly-better' | 'worse' | 'no-difference-shown';
      detail: null;
    }
  | {
      outcome: 'inconclusive';
      detail: 'missing-run' | 'few-runs' | 'projects-disagree';
    };
/** The table of the question about quality, F against S. */
export function qualityAnswer(c: Comparison | null): Quality {
  if (!c) return inconclusive('missing-run');
  if (isBetter(c))
    return c.otherWinsAhead ? inconclusive('few-runs') : answer('better');
  if (c.fWins && c.largeGain) return inconclusive('projects-disagree');
  if (c.fWins && c.gain > 0) return answer('slightly-better');
  return answer(isWorse(c) ? 'worse' : 'no-difference-shown');
}
/** Every other answer comes with a gain, says a loss, or has a run missing. */
export function qualityNote(quality: Quality, c: Comparison | null): Note {
  if (!c || quality.outcome !== 'no-difference-shown') return null;
  if (c.largeLoss) return 'loss';
  return c.largeGain ? 'gain' : null;
}

/** What a team spent and finished. */
export interface Bill {
  /** Of the ten runs, in whole billionths of a dollar. */
  total: number;
  /** The real cost is `total` or more. */
  inPart: boolean;
  /** Finished systems, by project. */
  finished: readonly number[];
}
/** The conditions that stop "cheaper", in the order of the table. */
export type Reason =
  'cost-above' | 'fewer-finished' | 'below-floor' | 'far-below';
export type Money =
  | {
      outcome:
        | 'cheaper'
        | 'no-saving'
        | 'nothing-finished'
        | 'only-F-finished'
        | 'only-S-finished';
      detail: null;
      reasons: readonly [];
    }
  | {
      outcome: 'no-claim';
      detail: 'missing-run' | 'cost-not-measured' | 'cost-in-part';
      reasons: readonly [];
    }
  | { outcome: 'no-claim'; detail: null; reasons: readonly Reason[] };

const noClaim = (
  detail: 'missing-run' | 'cost-not-measured' | 'cost-in-part',
): Money => ({ outcome: 'no-claim', detail, reasons: [] });
const about = (outcome: Exclude<Money['outcome'], 'no-claim'>): Money => ({
  outcome,
  detail: null,
  reasons: [],
});

/** One of the teams, or both, finished nothing. */
function unfinished(byF: number, byS: number): Money | null {
  if (!byF && !byS) return about('nothing-finished');
  if (!byS) return about('only-F-finished');
  return byF ? null : about('only-S-finished');
}
/** A cost of S known only in part may be more than the one of F. */
const savesNothing = (f: Bill, s: Bill) =>
  !s.inPart && f.total >= s.total && sum(f.finished) <= sum(s.finished);
function reasonsAgainst(f: Bill, s: Bill, c: Comparison): Reason[] {
  const { costCeilingPercent, finishedInProject } = VALUE_READING;
  const all: [Reason, boolean][] = [
    ['cost-above', 100 * f.total > costCeilingPercent * s.total],
    ['fewer-finished', sum(f.finished) < sum(s.finished)],
    ['below-floor', f.finished.some((n) => n < finishedInProject)],
    ['far-below', c.farBelowInOne],
  ];
  return all.filter(([, holds]) => holds).map(([reason]) => reason);
}
/** The table of the question about money: arithmetic on what these runs did. */
export function moneyAnswer(f: Bill, s: Bill, c: Comparison | null): Money {
  if (!c) return noClaim('missing-run');
  if (!f.total || !s.total) return noClaim('cost-not-measured');
  if (savesNothing(f, s)) return about('no-saving');
  const none = unfinished(sum(f.finished), sum(s.finished));
  if (none) return none;
  if (f.inPart) return noClaim('cost-in-part');
  const reasons = reasonsAgainst(f, s, c);
  return reasons.length
    ? { outcome: 'no-claim', detail: null, reasons }
    : about('cheaper');
}
