import { match, P } from 'ts-pattern';
import {
  duelsOf,
  SWAPS_IN_ALL,
  VALUE_READING,
  type Bill,
  type Comparison,
  type First,
  type Note,
  type Money,
  type Pair,
  type Quality,
  type Reason,
} from './value-rule';

/** The words and the numbers of the answers, as the table `rule.md` writes them (#381). */
const { marginPoints, ceilingPoints, costCeilingPercent, runsPerArm } =
  VALUE_READING;

/**
 * An exact fraction with two decimals, or with as many as it takes to stay on its side of each limit: 9.996 is
 * not printed as 10.00 next to "less than 10 points".
 */
export function decimal(
  above: number,
  below: number,
  limits: readonly number[] = [],
  /** For a number that is "at least" or "at most", the direction that keeps it true. */
  round: (n: number) => number = Math.round,
): string {
  const sides = limits.map((limit) => Math.sign(above - limit * below));
  for (let digits = 2; ; digits++) {
    const scale = 10 ** digits;
    // A half goes away from zero.
    const size = round((Math.abs(above) * scale) / below) / scale;
    const shown = Math.sign(above) * size;
    if (
      digits === 12 ||
      limits.every((limit, i) => Math.sign(shown - limit) === sides[i])
    )
      return shown.toFixed(digits);
  }
}

const inconclusiveWords = (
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
  const whole = pairs.length * runsPerArm * point;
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
export function chanceText(numbers: Numbers, winner: 'F' | 'P' | null) {
  if (!winner) return '';
  const { swaps } = numbers;
  const count = winner === 'F' ? swaps.F : swaps.other;
  const never = winner === 'F' ? 'better' : 'worse';
  return `If the order of the runs was drawn, and the framework never made a run ${never}, a result this good for ${winner} would come up with a chance of at most ${thousands(count)} in ${thousands(swaps.of)}.`;
}

const QUALITY_WORDS = {
  better: `better, by ${marginPoints} points or more on average`,
  'slightly-better': `better, by less than ${marginPoints} points on average`,
  worse: 'worse',
  'no-difference-shown':
    'no difference shown: not enough evidence that F is better or worse',
} satisfies Record<Exclude<Quality['outcome'], 'inconclusive'>, string>;
export const qualityWords = (quality: Quality) =>
  match(quality)
    .with({ outcome: 'inconclusive' }, ({ detail }) =>
      inconclusiveWords(detail, 'S'),
    )
    .with(
      { outcome: P.not('inconclusive') },
      ({ outcome }) => QUALITY_WORDS[outcome],
    )
    .exhaustive();

const REASON_WORDS = {
  'cost-above': `the measured cost of F is more than ${costCeilingPercent}% of the measured cost of S`,
  'fewer-finished': 'F finished fewer systems than S',
  'below-floor': `F finished fewer than ${VALUE_READING.finishedInProject} of ${runsPerArm} systems in a project`,
  'far-below': `F averages ${marginPoints} points or more below S in a project`,
} satisfies Record<Reason, string>;
export const moneyWords = (money: Money) =>
  match(money)
    .with({ detail: 'missing-run' }, () => 'no claim: some runs are missing')
    .with(
      { detail: 'cost-not-measured' },
      () => 'no claim: a total cost of zero means that it was not measured',
    )
    .with(
      { detail: 'cost-in-part' },
      () =>
        'no claim: the cost of a session of F was measured only in part, so F may have cost more',
    )
    .with(
      { outcome: 'no-claim' },
      ({ reasons }) =>
        `no claim: ${reasons.map((reason) => REASON_WORDS[reason]).join('; ')}`,
    )
    .with({ outcome: 'cheaper' }, () => 'cheaper per finished system')
    .with(
      { outcome: 'no-saving' },
      () =>
        'no saving: F costs the same as S or more, and finished no more systems',
    )
    .with({ outcome: 'nothing-finished' }, () => 'nothing finished to compare')
    .with({ outcome: 'only-F-finished' }, () => 'only F finished systems')
    .with({ outcome: 'only-S-finished' }, () => 'only S finished systems')
    .exhaustive();

type Spent = Pick<Bill, 'total' | 'inPart'>;
/** US$ for each of some runs or systems; a total of zero was not measured. */
function usd({ total, inPart }: Spent, count: number) {
  if (!count) return 'none';
  if (!total) return 'not measured';
  const [prefix, round] = inPart ? ['at least ', Math.floor] : ['', Math.round];
  return `${prefix}US$ ${decimal(total, count * 1e9, [0], round)}`;
}
/** The cost of F next to the one of S, with what is known of it. */
export function shareText(f: Spent, s: Spent) {
  if (!f.total || !s.total) return 'The costs cannot be compared.';
  const share = (round?: (n: number) => number) =>
    decimal(100 * f.total, s.total, [0, costCeilingPercent, 100], round);
  return match([f.inPart, s.inPart] as const)
    .with([false, false], () => `F cost ${share()}% of S.`)
    .with([true, false], () => `F cost at least ${share(Math.floor)}% of S.`)
    .with([false, true], () => `F cost at most ${share(Math.ceil)}% of S.`)
    .with(
      [true, true],
      () =>
        'Both costs were measured only in part, so they cannot be compared.',
    )
    .exhaustive();
}

/** What one team spent and finished in one project. */
export interface ProjectBill extends Spent {
  project: string;
  finished: number;
}
export interface TeamBill extends Bill {
  projects: readonly ProjectBill[];
  /** Lost attempts, which are not in the total. */
  lost: { attempts: number; total: number };
}
/** The costs in dollars, as data. */
export const costsOf = (bill: TeamBill) => {
  const each = ({ total, inPart }: Spent, runs: number, finished: number) => ({
    finished,
    inPart,
    // `null` is "not measured" or, for a finished system, also "none".
    perRunUsd: total ? total / runs / 1e9 : null,
    perFinishedUsd: total && finished ? total / finished / 1e9 : null,
  });
  const finished = sum(bill.finished);
  return {
    ...each(bill, runsPerArm * bill.projects.length, finished),
    projects: Object.fromEntries(
      bill.projects.map((p) => [p.project, each(p, runsPerArm, p.finished)]),
    ),
    lostAttempts: bill.lost.attempts,
    lostUsd: bill.lost.total / 1e9,
  };
};
export function moneyText(f: TeamBill, s: TeamBill) {
  const runs = runsPerArm * f.projects.length;
  const lines = (
    what: string,
    show: (bill: Spent, finished: number, runs: number) => string,
  ) =>
    `${what}: ${show(f, sum(f.finished), runs)} with F and ${show(s, sum(s.finished), runs)} with S (${f.projects
      .map((p, i) => {
        const other = s.projects[i]!;
        return `${p.project}: ${show(p, p.finished, runsPerArm)} and ${show(other, other.finished, runsPerArm)}`;
      })
      .join('; ')}).`;
  const lost = ({ lost: { attempts, total } }: TeamBill) => {
    if (!attempts) return 'none';
    return `${attempts} (measured cost: ${total ? `US$ ${decimal(total, 1e9, [0])}` : 'none'})`;
  };
  return [
    lines('Finished systems', (_, finished, of) => `${finished} of ${of}`),
    lines('Cost of a run', (bill, _, of) => usd(bill, of)),
    lines('Cost of a finished system', (bill, finished) => usd(bill, finished)),
    shareText(f, s),
    `Lost attempts, not in these costs: ${lost(f)} with F and ${lost(s)} with S.`,
    'This is the equivalent API price, not what a subscription charges, and arithmetic about these runs: no error rate is promised.',
  ].join(' ');
}
export const averagesText = ({ shown }: Numbers) =>
  `F averages ${shown.F}% of the rules and S ${shown.other}%.`;
