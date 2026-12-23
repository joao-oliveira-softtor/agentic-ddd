import type { Score } from './value-record';

/**
 * What the runs of the value measurement did at the two stages (#382): counts with no limit, as the table
 * `rule.md` defines them.
 */
export interface CountedRun {
  build: Score;
  final: Score;
  /** The second reader confirmed a finding about it. */
  finding: boolean;
  /** Its scores were made all wrong because of the finding: the official reading. */
  penalized?: boolean;
  /** Almost no rule right at the end, by the scores of the judge. */
  dead: boolean;
}

export const rulesRight = (score: Score) =>
  Object.values(score).filter(Boolean).length;
const complete = (score: Score) => Object.values(score).every(Boolean);
/** A system that a client could keep: every rule right after the build and again at the end. */
export const isFinished = ({ build, final }: CountedRun) =>
  complete(build) && complete(final);

export function countsOfRun(run: CountedRun) {
  const { build, final, finding, dead } = run;
  const kept = Object.keys(final).filter((id) => Object.hasOwn(build, id));
  const couldBreak = kept.filter((id) => build[id]);
  const keptRight = kept.filter((id) => final[id]).length;
  const wrong = Object.keys(final).length - rulesRight(final);
  return {
    completeAfterBuild: complete(build),
    completeAtEnd: complete(final),
    finished: isFinished(run),
    finding,
    dead,
    keptRules: kept.length,
    keptCouldBreak: couldBreak.length,
    keptBroken: couldBreak.filter((id) => !final[id]).length,
    keptRightAtEnd: keptRight,
    newOrAlteredWrong: wrong - (kept.length - keptRight),
  };
}
type RunCounts = ReturnType<typeof countsOfRun>;

function preservation(
  runs: readonly CountedRun[],
  counts: Record<keyof RunCounts, number>,
) {
  const taken = runs.filter((r) => r.penalized).length;
  const penalty = taken
    ? ` Runs with a confirmed finding, where every rule counts as wrong at both stages and no break shows: ${taken}.`
    : '';
  if (!counts.keptCouldBreak)
    return `Preservation was not tested: no kept rule counted as right after the build.${penalty}`;
  return `Over ${runs.length} ${runs.length === 1 ? 'run' : 'runs'}, ${counts.keptCouldBreak} kept rules counted as right after the build, and ${counts.keptBroken} of them broke; this is a floor, because the break of an unchanged part of an altered rule does not show if nobody wrote that part as a rule. Of all ${counts.keptRules} kept rules, ${counts.keptRightAtEnd} counted as right at the end.${penalty}`;
}

/** The sums over some runs; what is true of a run counts one. */
export function countsOf(runs: readonly CountedRun[]) {
  const each = runs.map(countsOfRun);
  const total = (name: keyof RunCounts) =>
    each.reduce((sum, counts) => sum + Number(counts[name]), 0);
  const counts = {
    completeAfterBuild: total('completeAfterBuild'),
    completeAtEnd: total('completeAtEnd'),
    finished: total('finished'),
    finding: total('finding'),
    dead: total('dead'),
    keptRules: total('keptRules'),
    keptCouldBreak: total('keptCouldBreak'),
    keptBroken: total('keptBroken'),
    keptRightAtEnd: total('keptRightAtEnd'),
    newOrAlteredWrong: total('newOrAlteredWrong'),
  };
  return { ...counts, preservation: preservation(runs, counts) };
}
