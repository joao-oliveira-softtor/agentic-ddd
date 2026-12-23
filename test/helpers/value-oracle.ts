// An independent oracle of the reading rule (#385). Written from
// docs/superpowers/validation/2026-12-22-value-measurement/rule.md only, before
// its author saw the code or the types of the reader. Integers and exact
// fractions only: no decimal decides anything.

export const TEAMS = ['F', 'P', 'S', 'H'] as const;
export type Team = (typeof TEAMS)[number];

export interface Session {
  usd: number;
  inPart: boolean;
}
export interface Run {
  project: 0 | 1;
  team: Team;
  run: number;
  /** ids of the rules that the judge found right, at each stage */
  build: string[];
  end: string[];
  sessions: { build: Session; change: Session };
  finding: boolean;
  /** share of the code that came from Sonnet, from 0 to 1 */
  sonnetShare?: number;
}
export interface Campaign {
  projects: { name: string; build: string[]; end: string[] }[];
  runs: Run[];
  lost: { project: 0 | 1; team: Team; run: number; usd: number }[];
}

export interface Frac {
  n: bigint;
  d: bigint;
}
function gcd(a: bigint, b: bigint): bigint {
  return b === 0n ? (a < 0n ? -a : a) : gcd(b, a % b);
}
export function frac(n: bigint | number, d: bigint | number = 1n): Frac {
  const [a, b] = [BigInt(n), BigInt(d)];
  const g = gcd(a, b) * (b < 0n ? -1n : 1n);
  return { n: a / g, d: b / g };
}
const add = (a: Frac, b: Frac) => frac(a.n * b.d + b.n * a.d, a.d * b.d);
const sub = (a: Frac, b: Frac) => add(a, { n: -b.n, d: b.d });
const half = (a: Frac) => frac(a.n, a.d * 2n);
/** negative, zero or positive, as a − k */
const cmp = (a: Frac, k: number) => Number(a.n - BigInt(k) * a.d);

/** Both projects together, then each. */
export type Three<T> = [T, T, T];

/** Billionths of a dollar, a half goes up. Reads the number as it is written. */
export function billionths(usd: number): bigint {
  const [mantissa, exp = '0'] = String(usd).split('e');
  const [int, dec = ''] = mantissa!.split('.');
  const digits = BigInt(int + dec);
  const shift = 9 + Number(exp) - dec.length;
  if (shift >= 0) return digits * 10n ** BigInt(shift);
  const unit = 10n ** BigInt(-shift);
  return (digits * 2n + unit) / (unit * 2n);
}

const WORDS = {
  missing: 'inconclusive: some runs are missing',
  'inconclusive/few-runs':
    'inconclusive: a few runs carry the gain, and in most duels F is at most 10 points ahead',
  helps: 'helps',
  harms: 'harms',
  'first:inconclusive/projects-disagree':
    'inconclusive: the projects disagree, because F averages less than P in one of them',
  'quality:inconclusive/projects-disagree':
    'inconclusive: the projects disagree, because F averages less than S in one of them',
  'inconclusive/not-enough-for-the-gain':
    'inconclusive: a gain of 10 points or more was seen, but there is not enough evidence for it',
  'inconclusive/not-enough-evidence':
    'inconclusive: not enough evidence that the gain is 10 points or more, or that it is less',
  'inconclusive/no-room':
    'inconclusive: P averages more than 85% in a project, which leaves little room for a gain of 10 points',
  'small-gain': 'a small gain, of less than 10 points on average',
  'no-gain': 'no gain of 10 points or more on average',
  better: 'better, by 10 points or more on average',
  'slightly-better': 'better, by less than 10 points on average',
  worse: 'worse',
  'no-difference-shown':
    'no difference shown: not enough evidence that F is better or worse',
  'no-claim/missing-run': 'no claim: some runs are missing',
  'no-claim/cost-not-measured':
    'no claim: a total cost of zero means that it was not measured',
  'no-saving':
    'no saving: F costs the same as S or more, and finished no more systems',
  'nothing-finished': 'nothing finished to compare',
  'only-F-finished': 'only F finished systems',
  'only-S-finished': 'only S finished systems',
  'no-claim/cost-in-part':
    'no claim: the cost of a session of F was measured only in part, so F may have cost more',
  cheaper: 'cheaper per finished system',
  'cost-above':
    'the measured cost of F is more than 80% of the measured cost of S',
  'fewer-finished': 'F finished fewer systems than S',
  'below-floor': 'F finished fewer than 4 of 5 systems in a project',
  'far-below': 'F averages 10 points or more below S in a project',
  loss: '; a loss of 10 points or more was seen, but there is not enough evidence for it',
  gain: '; a gain of 10 points or more was seen, but there is not enough evidence for it',
};

interface Scored extends Run {
  /** rules right in this reading, of those in force at the end */
  right: number;
  completeBuild: boolean;
  completeEnd: boolean;
  builtRight: Set<string>;
  endRight: Set<string>;
}

function score(c: Campaign, official: boolean): Scored[] {
  return c.runs.map((r) => {
    const voided = official && r.finding;
    const builtRight = new Set(voided ? [] : r.build);
    const endRight = new Set(voided ? [] : r.end);
    const p = c.projects[r.project]!;
    return {
      ...r,
      builtRight,
      endRight,
      right: p.end.filter((id) => endRight.has(id)).length,
      completeBuild: p.build.every((id) => builtRight.has(id)),
      completeEnd: p.end.every((id) => endRight.has(id)),
    };
  });
}

const of = (runs: Scored[], team: Team, project?: number) =>
  runs.filter(
    (r) => r.team === team && (project === undefined || r.project === project),
  );

const isDead = (c: Campaign, r: Run) => {
  const rules = c.projects[r.project]!.end;
  return 10 * rules.filter((id) => r.end.includes(id)).length <= rules.length;
};

function averages(c: Campaign, runs: Scored[], team: Team): Three<Frac> {
  const each = [0, 1].map((p) => {
    const mine = of(runs, team, p);
    const right = mine.reduce((s, r) => s + r.right, 0);
    return frac(100 * right, c.projects[p]!.end.length * mine.length);
  }) as [Frac, Frac];
  return [half(add(each[0], each[1])), ...each];
}

/** Half duels of x in one project: a win is 2, a tie 1. */
function halfDuels(x: number[], y: number[]): number {
  let total = 0;
  for (const a of x) for (const b of y) total += a > b ? 2 : a === b ? 1 : 0;
  return total;
}

/**
 * How many of the 1,024 swaps give x as many half duels as the real result, or
 * more. A score is kept in units of 1/rules of a point, so 10 points of head
 * start are 10 × rules. A swap of the ten blocks is one of the 32 of the first
 * project with one of the 32 of the second.
 */
export function swaps(
  c: Campaign,
  runs: Scored[],
  x: Team,
  y: Team,
  headStart: boolean,
): number {
  const byProject = [0, 1].map((p) => {
    const head = headStart ? 10 * c.projects[p]!.end.length : 0;
    const scores = (team: Team) =>
      of(runs, team, p)
        .sort((a, b) => a.run - b.run)
        .map((r) => 100 * r.right);
    const mine = scores(x).map((v) => v + head);
    const theirs = scores(y);
    return Array.from({ length: 32 }, (_, mask) => {
      const swapped = (i: number) => (mask >> i) & 1;
      return halfDuels(
        mine.map((v, i) => (swapped(i) ? theirs[i]! : v)),
        theirs.map((v, i) => (swapped(i) ? mine[i]! : v)),
      );
    });
  });
  const real = byProject[0]![0]! + byProject[1]![0]!;
  let n = 0;
  for (const a of byProject[0]!)
    for (const b of byProject[1]!) if (a + b >= real) n++;
  return n;
}
const wins = (n: number) => n <= 51;

function duels(runs: Scored[], other: Team, p: number) {
  const count = { won: 0, tied: 0, lost: 0 };
  for (const a of of(runs, 'F', p))
    for (const b of of(runs, other, p))
      count[
        a.right > b.right ? 'won' : a.right === b.right ? 'tied' : 'lost'
      ]++;
  return count;
}

function spread(c: Campaign, runs: Scored[], team: Team, p: number) {
  const rules = c.projects[p]!.end.length;
  const rights = of(runs, team, p).map((r) => r.right);
  const k = rights.length;
  const sum = rights.reduce((s, v) => s + v, 0);
  const squares = rights.reduce((s, v) => s + v * v, 0);
  return {
    worst: frac(100 * Math.min(...rights), rules),
    // variance with n − 1, in points squared
    variance: frac(
      10_000 * (k * squares - sum * sum),
      k * (k - 1) * rules ** 2,
    ),
  };
}

export interface Comparison {
  answer: string;
  words: string;
  note: 'loss' | 'gain' | null;
  runs: { F: number; other: number };
  numbers: null | {
    averages: { F: Three<Frac>; other: Three<Frac> };
    gain: Three<Frac>;
    duels: Three<{ won: number; tied: number; lost: number }>;
    swaps: { F: number; other: number; otherHeadStart: number };
    spread: Record<
      'F' | 'other',
      [ReturnType<typeof spread>, ReturnType<typeof spread>]
    >;
    dead: { F: number; other: number };
  };
}

function compare(
  c: Campaign,
  runs: Scored[],
  question: 'first' | 'quality',
): Comparison {
  const other: Team = question === 'first' ? 'P' : 'S';
  const have = { F: of(runs, 'F').length, other: of(runs, other).length };
  if (have.F < 10 || have.other < 10)
    return {
      answer: 'inconclusive/missing-run',
      words: WORDS.missing,
      note: null,
      runs: have,
      numbers: null,
    };

  const F = averages(c, runs, 'F');
  const O = averages(c, runs, other);
  const gain = F.map((v, i) => sub(v, O[i]!)) as Three<Frac>;
  const n = {
    F: swaps(c, runs, 'F', other, false),
    other: swaps(c, runs, other, 'F', false),
    otherHeadStart: swaps(c, runs, other, 'F', true),
  };
  const big = cmp(gain[0], 10) >= 0;
  const none = cmp(gain[1], 0) >= 0 && cmp(gain[2], 0) >= 0;
  const fWins = wins(n.F);
  const answer = ((): string => {
    if (fWins && big && none && wins(n.otherHeadStart))
      return 'inconclusive/few-runs';
    if (question === 'first') {
      if (fWins && big && none) return 'helps';
      if (wins(n.other) && cmp(gain[0], 0) < 0) return 'harms';
      if (big && !none) return 'inconclusive/projects-disagree';
      if (big) return 'inconclusive/not-enough-for-the-gain';
      if (!wins(n.otherHeadStart)) return 'inconclusive/not-enough-evidence';
      if (cmp(O[1], 85) > 0 || cmp(O[2], 85) > 0) return 'inconclusive/no-room';
      if (fWins && cmp(gain[0], 0) > 0) return 'small-gain';
      return 'no-gain';
    }
    if (fWins && big && none) return 'better';
    if (fWins && big) return 'inconclusive/projects-disagree';
    if (fWins && cmp(gain[0], 0) > 0) return 'slightly-better';
    if (wins(n.other) && cmp(gain[0], 0) < 0) return 'worse';
    return 'no-difference-shown';
  })();

  const loss = cmp(gain[0], -10) <= 0;
  const noted =
    question === 'first'
      ? answer !== 'harms' && loss
        ? 'loss'
        : null
      : answer !== 'no-difference-shown'
        ? null
        : loss
          ? 'loss'
          : big
            ? 'gain'
            : null;
  const words = (WORDS as Record<string, string>)[
    answer === 'inconclusive/projects-disagree'
      ? `${question}:${answer}`
      : answer
  ]!;
  const [d1, d2] = [duels(runs, other, 0), duels(runs, other, 1)];
  const dead = (team: Team) =>
    of(runs, team).filter((r) => isDead(c, r)).length;
  return {
    answer,
    words: words + (noted ? WORDS[noted] : ''),
    note: noted,
    runs: have,
    numbers: {
      averages: { F, other: O },
      gain,
      duels: [
        {
          won: d1.won + d2.won,
          tied: d1.tied + d2.tied,
          lost: d1.lost + d2.lost,
        },
        d1,
        d2,
      ],
      swaps: n,
      spread: {
        F: [spread(c, runs, 'F', 0), spread(c, runs, 'F', 1)],
        other: [spread(c, runs, other, 0), spread(c, runs, other, 1)],
      },
      dead: { F: dead('F'), other: dead(other) },
    },
  };
}

export interface Cost {
  /** billionths of a dollar */
  total: bigint;
  inPart: boolean;
  notMeasured: boolean;
  finished: number;
  perRun: Frac;
  perFinished: Frac | null;
}

const isFinished = (r: Scored) => r.completeBuild && r.completeEnd;

/** What a team spent: both projects together, then each. */
export function cost(runs: Scored[], team: Team): Three<Cost> {
  const one = (mine: Scored[]) => {
    const sessions = mine.flatMap((r) => [r.sessions.build, r.sessions.change]);
    const total = sessions.reduce((s, x) => s + billionths(x.usd), 0n);
    const finished = mine.filter(isFinished).length;
    return {
      total,
      inPart: sessions.some((x) => x.inPart),
      notMeasured: total === 0n,
      finished,
      perRun: frac(total, BigInt(mine.length || 1)),
      perFinished: finished ? frac(total, finished) : null,
    };
  };
  const [a, b] = [one(of(runs, team, 0)), one(of(runs, team, 1))];
  const both = one(of(runs, team));
  // a project that adds up to zero was not measured
  both.inPart ||= a.notMeasured || b.notMeasured;
  return [both, a, b];
}

export interface Money {
  answer: string;
  words: string;
  runs: { F: number; S: number };
  cost: null | { F: Three<Cost>; S: Three<Cost> };
}

function money(c: Campaign, runs: Scored[]): Money {
  const have = { F: of(runs, 'F').length, S: of(runs, 'S').length };
  const say = (answer: keyof typeof WORDS, spent: Money['cost']): Money => ({
    answer,
    words: WORDS[answer],
    runs: have,
    cost: spent,
  });
  if (have.F < 10 || have.S < 10) return say('no-claim/missing-run', null);

  const spent = { F: cost(runs, 'F'), S: cost(runs, 'S') };
  const [f, s] = [spent.F[0], spent.S[0]];
  if (f.total === 0n || s.total === 0n)
    return say('no-claim/cost-not-measured', spent);
  if (!s.inPart && f.total >= s.total && f.finished <= s.finished)
    return say('no-saving', spent);
  if (f.finished === 0 && s.finished === 0)
    return say('nothing-finished', spent);
  if (s.finished === 0) return say('only-F-finished', spent);
  if (f.finished === 0) return say('only-S-finished', spent);
  if (f.inPart) return say('no-claim/cost-in-part', spent);

  const F = averages(c, runs, 'F');
  const S = averages(c, runs, 'S');
  const reasons = (
    [
      ['cost-above', 5n * f.total > 4n * s.total],
      ['fewer-finished', f.finished < s.finished],
      ['below-floor', spent.F[1].finished < 4 || spent.F[2].finished < 4],
      ['far-below', [1, 2].some((i) => cmp(sub(F[i]!, S[i]!), -10) <= 0)],
    ] as const
  ).flatMap(([name, is]) => (is ? [name] : []));
  if (reasons.length === 0) return say('cheaper', spent);
  return {
    answer: `no-claim: ${reasons.join(', ')}`,
    words: `no claim: ${reasons.map((r) => WORDS[r]).join('; ')}`,
    runs: have,
    cost: spent,
  };
}

function counts(c: Campaign, runs: Scored[], team: Team) {
  const mine = of(runs, team);
  const byProject = (f: (p: 0 | 1) => number): [number, number] => [f(0), f(1)];
  const missing = byProject((p) => 5 - of(runs, team, p).length);
  const lost = c.lost.filter((x) => x.team === team);
  const kept = { couldBreak: 0, broke: 0, rightAtEnd: 0 };
  let newWrong = 0;
  for (const r of mine) {
    const p = c.projects[r.project]!;
    for (const id of p.end) {
      if (!p.build.includes(id)) {
        newWrong += r.endRight.has(id) ? 0 : 1;
        continue;
      }
      if (r.endRight.has(id)) kept.rightAtEnd++;
      if (r.builtRight.has(id)) {
        kept.couldBreak++;
        if (!r.endRight.has(id)) kept.broke++;
      }
    }
  }
  return {
    completeBuild: mine.filter((r) => r.completeBuild).length,
    completeEnd: mine.filter((r) => r.completeEnd).length,
    finished: mine.filter(isFinished).length,
    findings: mine.filter((r) => r.finding).length,
    dead: mine.filter((r) => isDead(c, r)).length,
    missing,
    lost: byProject((p) => lost.filter((x) => x.project === p).length),
    lostCost: lost.reduce((s, x) => s + billionths(x.usd), 0n),
    kept,
    newWrong,
    averages: missing[0] + missing[1] ? null : averages(c, runs, team),
  };
}

/** The number as it is written, as an exact fraction. */
function written(x: number): Frac {
  const [mantissa, exp = '0'] = String(x).split('e');
  const [int, dec = ''] = mantissa!.split('.');
  const shift = Number(exp) - dec.length;
  const digits = BigInt(int + dec);
  return shift >= 0
    ? frac(digits * 10n ** BigInt(shift))
    : frac(digits, 10n ** BigInt(-shift));
}

/**
 * Which of F and P had more code from Sonnet, if the plain means of their ten
 * runs differ by more than 0.15.
 */
function sonnetNote(c: Campaign): 'F' | 'P' | null {
  const mean = (team: Team) => {
    const mine = c.runs.filter((r) => r.team === team);
    const sum = mine.reduce(
      (s, r) => add(s, written(r.sonnetShare ?? 0)),
      frac(0),
    );
    return frac(sum.n, sum.d * BigInt(mine.length));
  };
  const d = sub(mean('F'), mean('P'));
  const over = (a: Frac) => cmp(sub(a, frac(15, 100)), 0) > 0;
  return over(d) ? 'F' : over(frac(-d.n, d.d)) ? 'P' : null;
}

/** True when F and P lost a different number of attempts, by more than 1. */
function lostNote(c: Campaign): boolean {
  const n = (team: Team) => c.lost.filter((x) => x.team === team).length;
  return Math.abs(n('F') - n('P')) > 1;
}

function reading(c: Campaign, official: boolean) {
  const runs = score(c, official);
  const first = compare(c, runs, 'first');
  // with a missing run there is no comparison, and no note about it
  const compared = first.numbers !== null;
  return {
    first: {
      ...first,
      sonnet: compared ? sonnetNote(c) : null,
      lostWarning: compared && lostNote(c),
    },
    quality: {
      ...compare(c, runs, 'quality'),
      cost: money(c, runs).cost,
    },
    money: money(c, runs),
    teams: Object.fromEntries(
      TEAMS.map((t) => [t, counts(c, runs, t)]),
    ) as Record<Team, ReturnType<typeof counts>>,
  };
}

export function readOracle(c: Campaign) {
  return { official: reading(c, true), withoutFindings: reading(c, false) };
}
