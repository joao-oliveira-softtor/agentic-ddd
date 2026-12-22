/**
 * R06 (#380): the five notes joined into one rule, over plain runs. An experiment: nothing here is
 * part of the harness. Scores are rules obeyed out of 50, so 5 rules are 10 points.
 * Run k of a team in a project is the one of the project's block k, as R04 (A.4) asks.
 */
export type Scores = [number[], number[]];
export interface Team {
  final: Scores;
  /** Whether each run obeyed every rule after the build; by default, yes. */
  built?: [boolean[], boolean[]];
  /** US$ of the ten runs together. */
  cost?: number;
  /** A session was cut by time: the real cost is `cost` or more. */
  cut?: boolean;
}
const RULES = 50;
const MARGIN = 5;
const sum = (list: readonly number[]) => list.reduce((a, b) => a + b, 0);
const duel = (a: number, b: number) => (a > b ? 2 : a === b ? 1 : 0);
const halves = (a: readonly number[], b: readonly number[]) =>
  sum(a.flatMap((x) => b.map((y) => duel(x, y))));

/** Halves of one project for each of its 32 swaps; entry 0 swaps nothing. */
const swaps = (a: readonly number[], b: readonly number[]) =>
  Array.from({ length: 32 }, (_, mask) => {
    const own = a.map((x, i) => ((mask >> i) & 1 ? b[i]! : x));
    const other = b.map((y, i) => ((mask >> i) & 1 ? a[i]! : y));
    return halves(own, other);
  });
/** R04: how many of the 1,024 swaps give `a` as many duels as it has. The head start goes in first. */
export function count(a: Scores, b: Scores, head = 0): number {
  const [one, two] = a.map((runs, p) =>
    swaps(
      runs.map((x) => x + head),
      b[p]!,
    ),
  ) as [number[], number[]];
  const real = one[0]! + two[0]!;
  return sum(one.map((x) => two.filter((y) => x + y >= real).length));
}
export const wins = (a: Scores, b: Scores, head = 0) => count(a, b, head) <= 51;

/** Points of F above the other team, by project and in the two together. */
export const gains = (f: Scores, o: Scores) => {
  const by = f.map((runs, p) => ((sum(runs) - sum(o[p]!)) * 100) / RULES / 5);
  return { by, all: sum(by) / 2 };
};
const better = (f: Scores, o: Scores) => {
  const { by, all } = gains(f, o);
  return wins(f, o) && all >= 10 && by.every((g) => g >= 0);
};

export type First =
  | 'helps'
  | 'harms'
  | 'small gain'
  | 'no gain of 10'
  | 'inconclusive: a few runs carry it'
  | 'inconclusive: no room'
  | 'inconclusive: the projects disagree'
  | 'inconclusive: gain seen, not enough evidence'
  | 'inconclusive: not enough evidence';
/** F against P. Every sentence about a size also needs the observed average to agree with it. */
export function first(f: Scores, p: Scores): First {
  const { by, all } = gains(f, p);
  const below = wins(p, f, MARGIN);
  if (better(f, p))
    return below ? 'inconclusive: a few runs carry it' : 'helps';
  if (wins(p, f) && all < 0) return 'harms';
  if (all >= 10)
    return by.some((g) => g < 0)
      ? 'inconclusive: the projects disagree'
      : 'inconclusive: gain seen, not enough evidence';
  if (!below) return 'inconclusive: not enough evidence';
  if (p.some((runs) => sum(runs) > 5 * RULES * 0.85))
    return 'inconclusive: no room';
  return wins(f, p) && all > 0 ? 'small gain' : 'no gain of 10';
}

/** Finished: every rule right after the build and at the end. */
export const finished = ({ final, built }: Team) =>
  final.map(
    (runs, p) =>
      runs.filter((x, i) => x === RULES && (built?.[p]![i] ?? true)).length,
  );
export type Money =
  | 'cheaper per finished system'
  | 'no saving'
  | 'nothing finished to compare'
  | 'only F finished systems'
  | 'only S finished systems'
  | 'no claim: cost not measured'
  | 'no claim';
/**
 * F against S, the money: only arithmetic on what these runs did, with no error rate promised.
 * `floor`: finished systems F needs in each project (R05 asks for none: 0).
 */
export function money(f: Team, s: Team, floor = 4): Money {
  const [nF, nS] = [finished(f), finished(s)];
  const [allF, allS] = [sum(nF), sum(nS)];
  const [cF, cS] = [f.cost ?? 7, s.cost ?? 10];
  if (cF <= 0 || cS <= 0) return 'no claim: cost not measured';
  if (!s.cut && cF >= cS && allF <= allS) return 'no saving';
  if (!allF && !allS) return 'nothing finished to compare';
  if (!allS) return 'only F finished systems';
  if (!allF) return 'only S finished systems';
  if (f.cut) return 'no claim: cost not measured';
  const close = gains(f.final, s.final).by.every((g) => g > -10);
  const enough = allF >= allS && nF.every((n) => n >= floor);
  return 5 * cF <= 4 * cS && enough && close
    ? 'cheaper per finished system'
    : 'no claim';
}

export type Quality =
  | 'better'
  | 'better, by less than 10 points'
  | 'worse'
  | 'inconclusive: a few runs carry it'
  | 'inconclusive: the projects disagree'
  | 'no difference shown';
/** F against S, the quality: the same tests as F against P. */
export function quality(f: Scores, s: Scores): Quality {
  const { all } = gains(f, s);
  if (better(f, s))
    return wins(s, f, MARGIN) ? 'inconclusive: a few runs carry it' : 'better';
  if (wins(f, s) && all >= 10) return 'inconclusive: the projects disagree';
  if (wins(f, s) && all > 0) return 'better, by less than 10 points';
  return wins(s, f) && all < 0 ? 'worse' : 'no difference shown';
}
