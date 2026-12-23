// Reads one campaign with the oracle and with readValue, and lists where the two
// differ. The oracle decides by integers; decimals here only compare what the
// reader prints with the exact number.
import { readValue } from '../../scripts/evals/value-reading';
import { toInput } from './value-input';
import {
  TEAMS,
  readOracle,
  type Campaign,
  type Comparison,
  type Frac,
  type Money,
  type Team,
} from './value-oracle';

type Read = ReturnType<typeof readOracle>;
type Differ = (what: string, code: unknown, oracle: unknown) => void;

const num = (f: Frac) => Number(f.n) / Number(f.d);
const usd = (f: Frac | null) => (f ? num(f) / 1e9 : null);
const close = (a: unknown, b: number | null) =>
  typeof a === 'number' && b !== null
    ? Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b))
    : a === b;
const thousands = (n: number) => n.toLocaleString('en-US');

/** after "at least" a number goes down, after "at most" up, else to the nearest */
type Bound = 'at least' | 'at most' | null;

/** A printed number is rounded as its bound asks, on the same side of each limit. */
function shownRight(
  shown: string,
  exact: number,
  limits: number[],
  bound: Bound = null,
): boolean {
  const printed = Number(shown.replace(/[+,%]/g, '').replace('−', '-'));
  const over = printed - exact;
  const rounded =
    bound === null
      ? Math.abs(over) <= 0.005 + 1e-9
      : (bound === 'at least' ? -over : over) > -1e-9 && Math.abs(over) < 0.01;
  return (
    rounded &&
    limits.every(
      (l) =>
        Math.sign(printed - l) ===
        (Math.abs(exact - l) < 1e-9 ? 0 : Math.sign(exact - l)),
    )
  );
}

const nameOf = (r: {
  outcome: string;
  detail: string | null;
  reasons?: any;
}) =>
  r.detail
    ? `${r.outcome === 'no-claim' ? 'no-claim' : 'inconclusive'}/${r.detail}`
    : r.reasons?.length
      ? `no-claim: ${r.reasons.join(', ')}`
      : r.outcome;

function exact(differ: Differ) {
  return (what: string, code: unknown, oracle: unknown) => {
    if (JSON.stringify(code) !== JSON.stringify(oracle))
      differ(what, code, oracle);
  };
}

function near(differ: Differ) {
  return (what: string, code: unknown, oracle: number | null) => {
    if (!close(code, oracle)) differ(what, code, oracle);
  };
}

function comparison(
  at: string,
  code: any,
  want: Comparison,
  c: Campaign,
  differ: Differ,
) {
  const same = exact(differ);
  const about = near(differ);
  const other = at.endsWith('first') ? 'P' : 'S';
  same(`${at}.answer`, nameOf(code), want.answer);
  same(`${at}.note`, code.note, want.note);
  if (!code.text.includes(`: ${want.words}.`))
    differ(`${at}.words`, code.text, want.words);
  if (/\bprove[dn]?\b/i.test(code.text)) differ(`${at}.proved`, code.text, '');
  const n = want.numbers;
  if (!n) {
    same(`${at}.numbers`, code.numbers, null);
    if (/%|duels|1,024/.test(code.text))
      differ(`${at}.missing-text`, code.text, 'only how many runs');
    return;
  }
  const got = code.numbers;
  about(`${at}.F`, got.averages.F, num(n.averages.F[0]));
  about(`${at}.other`, got.averages.other, num(n.averages.other[0]));
  about(`${at}.gain`, got.gain, num(n.gain[0]));
  same(`${at}.duels`, got.duels, n.duels[0]);
  same(`${at}.swaps`, got.swaps, {
    F: n.swaps.F,
    other: n.swaps.other,
    otherWithHeadStart: n.swaps.otherHeadStart,
    of: 1024,
  });
  const shown = (
    where: string,
    text: string,
    value: Frac,
    limits: number[],
  ) => {
    if (!shownRight(text, num(value), limits) || !code.text.includes(text))
      differ(`${at}.${where}`, text, num(value));
  };
  const ceiling = other === 'P' ? [85] : [];
  shown('shown.F', got.shown.F, n.averages.F[0], []);
  shown('shown.other', got.shown.other, n.averages.other[0], []);
  shown('shown.gain', got.shown.gain, n.gain[0], [-10, 0, 10]);
  for (const p of [0, 1] as const) {
    const g = got.projects[p];
    same(`${at}.project`, g.project, c.projects[p]!.name);
    same(`${at}.duels.${p}`, g.duels, n.duels[p + 1]);
    about(`${at}.gain.${p}`, g.gain, num(n.gain[p + 1]!));
    shown(`shown.F.${p}`, g.shown.F, n.averages.F[p + 1]!, []);
    shown(`shown.other.${p}`, g.shown.other, n.averages.other[p + 1]!, ceiling);
    shown(`shown.gain.${p}`, g.shown.gain, n.gain[p + 1]!, [-10, 0, 10]);
    for (const [side, key] of [
      ['F', 'F'],
      ['other', 'other'],
    ] as const) {
      const spread = n.spread[key][p];
      about(
        `${at}.average.${side}.${p}`,
        g[side].average,
        num(n.averages[key][p + 1]!),
      );
      about(`${at}.worst.${side}.${p}`, g[side].worst, num(spread.worst));
      about(
        `${at}.spread.${side}.${p}`,
        g[side].spread,
        Math.sqrt(num(spread.variance)),
      );
    }
  }
  const dead = `F ${n.dead.F}, ${other} ${n.dead.other}.`;
  if (!code.text.includes(dead)) differ(`${at}.dead`, code.text, dead);
}

/** The sentence about the winner and the chance that goes with its count. */
function chance(at: string, text: string, want: Comparison, differ: Differ) {
  const winner = ['helps', 'small-gain'].includes(want.answer)
    ? want.numbers!.swaps.F
    : want.answer === 'harms'
      ? want.numbers!.swaps.other
      : null;
  if (winner === null) return;
  for (const part of [
    'in these two projects together',
    `at most ${thousands(winner)} in 1,024`,
  ])
    if (!text.toLowerCase().includes(part)) differ(`${at}.chance`, text, part);
}

function money(
  at: string,
  code: any,
  want: Money,
  c: Campaign,
  lost: Read['official']['teams'],
  differ: Differ,
) {
  const same = exact(differ);
  const about = near(differ);
  same(`${at}.answer`, nameOf(code), want.answer);
  if (!code.text.includes(`: ${want.words}.`))
    differ(`${at}.words`, code.text, want.words);
  if (/\bprove[dn]?\b/i.test(code.text)) differ(`${at}.proved`, code.text, '');
  if (!want.cost) return same(`${at}.costs`, code.costs, null);
  for (const part of ['equivalent API price, not what a subscription', 'error'])
    if (!code.text.includes(part)) differ(`${at}.text`, code.text, part);
  for (const team of ['F', 'S'] as const) {
    const got = code.costs[team];
    const rows = [
      [got, want.cost[team][0], 'both'],
      [got.projects[c.projects[0]!.name], want.cost[team][1], '0'],
      [got.projects[c.projects[1]!.name], want.cost[team][2], '1'],
    ] as const;
    for (const [g, w, where] of rows) {
      const here = `${at}.${team}.${where}`;
      same(`${here}.finished`, g.finished, w.finished);
      same(
        `${here}.inPart`,
        g.inPart && !w.notMeasured,
        w.inPart && !w.notMeasured,
      );
      about(
        `${here}.perRun`,
        g.perRunUsd,
        w.notMeasured ? null : usd(w.perRun),
      );
      about(
        `${here}.perFinished`,
        g.perFinishedUsd,
        w.notMeasured ? null : usd(w.perFinished),
      );
    }
    same(
      `${at}.${team}.lostAttempts`,
      got.lostAttempts,
      lost[team].lost[0] + lost[team].lost[1],
    );
    about(
      `${at}.${team}.lostUsd`,
      got.lostUsd,
      Number(lost[team].lostCost) / 1e9,
    );
  }
}

/**
 * The cost of F next to that of S, printed in quality and in money. There is
 * none when a cost is zero, or when both were measured only in part.
 */
function ratio(at: string, text: string, want: Money, differ: Differ) {
  const shown = /F cost (?:(at least|at most) )?([\d.,]+)% of S/.exec(text);
  const [f, s] = [want.cost?.F[0], want.cost?.S[0]];
  if (!f || !s || !f.total || !s.total || (f.inPart && s.inPart)) {
    if (shown) differ(`${at}.ratio`, shown[0], 'none');
    return;
  }
  const bound = f.inPart ? 'at least' : s.inPart ? 'at most' : null;
  const exactly = (100 * Number(f.total)) / Number(s.total);
  if (
    !shown ||
    (shown[1] ?? null) !== bound ||
    !shownRight(shown[2]!, exactly, [80, 100], bound)
  )
    differ(`${at}.ratio`, shown?.[0], `${bound} ${f.total}/${s.total}`);
}

/** The six costs of a run and the six of a finished system, in their order. */
function printedCosts(at: string, text: string, want: Money, differ: Differ) {
  if (!want.cost) return;
  const { F, S } = want.cost;
  for (const [from, to, key] of [
    ['Cost of a run:', 'Cost of a finished system:', 'perRun'],
    ['Cost of a finished system:', '). ', 'perFinished'],
  ] as const) {
    const start = text.indexOf(from);
    const sentence = text.slice(start, text.indexOf(to, start + from.length));
    const shown = [
      ...sentence.matchAll(
        /(?:(at least) )?(?:US\$ ([\d.,]*\d)|(none|not measured))/g,
      ),
    ];
    const wanted = [F[0], S[0], F[1], S[1], F[2], S[2]];
    if (shown.length !== wanted.length)
      return differ(`${at}.${key}.text`, sentence, 'six costs');
    for (const [i, w] of wanted.entries()) {
      const [all, bound, number, word] = shown[i]!;
      const value = w[key];
      // a project with no cost and no finished system may say either word
      const right =
        value === null || w.notMeasured
          ? word !== undefined &&
            (word === 'none' ? value === null : w.notMeasured)
          : number !== undefined &&
            (bound !== undefined) === w.inPart &&
            shownRight(
              number,
              num(value) / 1e9,
              [],
              w.inPart ? 'at least' : null,
            );
      if (!right)
        differ(`${at}.${key}.text.${i}`, all, `${value?.n}/${value?.d}`);
    }
  }
}

type Counts = Read['official']['teams'][Team];

function counts(at: string, got: any, want: Counts, differ: Differ) {
  const same = exact(differ);
  for (const [key, value] of [
    ['completeAfterBuild', want.completeBuild],
    ['completeAtEnd', want.completeEnd],
    ['finished', want.finished],
    ['finding', want.findings],
    ['dead', want.dead],
    ['keptCouldBreak', want.kept.couldBreak],
    ['keptBroken', want.kept.broke],
    ['keptRightAtEnd', want.kept.rightAtEnd],
    ['newOrAlteredWrong', want.newWrong],
  ] as const)
    same(`${at}.${key}`, got[key], value);
  if (want.kept.couldBreak === 0 && !/not tested/.test(got.preservation))
    differ(`${at}.preservation`, got.preservation, 'not tested');
}

function teams(
  at: string,
  code: any,
  want: Read['official']['teams'],
  c: Campaign,
  eachProject: Read['official']['teams'][],
  differ: Differ,
) {
  const same = exact(differ);
  const about = near(differ);
  for (const team of TEAMS) {
    const got = code[team];
    const w = want[team];
    const here = `${at}.${team}`;
    counts(here, got, w, differ);
    same(`${here}.missing`, got.missing, w.missing[0] + w.missing[1]);
    same(`${here}.lost`, got.lostAttempts, w.lost[0] + w.lost[1]);
    for (const p of [0, 1] as const) {
      const project = got.projects[c.projects[p]!.name];
      counts(`${here}.${p}`, project, eachProject[p]![team], differ);
      same(`${here}.${p}.missing`, project.missing, w.missing[p]);
      same(`${here}.${p}.lost`, project.lostAttempts, w.lost[p]);
      about(
        `${here}.${p}.final`,
        project.final,
        w.averages ? num(w.averages[p + 1]!) : null,
      );
    }
  }
}

/** Every difference between the two, as one line each; none is an empty list. */
export function confront(c: Campaign): string[] {
  const found: string[] = [];
  const differ: Differ = (what, code, oracle) =>
    found.push(
      `${what}: code ${JSON.stringify(code)} / oracle ${JSON.stringify(oracle)}`,
    );
  const code = readValue(toInput(c)) as any;
  const want = readOracle(c);
  // the counts of one project are the counts of a campaign with only its runs
  const projects = [0, 1].map((p) =>
    readOracle({ ...c, runs: c.runs.filter((r) => r.project === p) }),
  );
  for (const reading of ['official', 'withoutFindings'] as const) {
    const [got, w] = [code[reading], want[reading]];
    const at = reading;
    comparison(`${at}.first`, got.first, w.first, c, differ);
    comparison(`${at}.quality`, got.quality, w.quality, c, differ);
    chance(`${at}.first`, got.first.text, w.first, differ);
    money(`${at}.money`, got.money, w.money, c, w.teams, differ);
    ratio(`${at}.quality`, got.quality.text, w.money, differ);
    ratio(`${at}.money`, got.money.text, w.money, differ);
    printedCosts(`${at}.money`, got.money.text, w.money, differ);
    exact(differ)(
      `${at}.moreSonnet`,
      got.first.moreSonnet ?? null,
      w.first.sonnet,
    );
    exact(differ)(
      `${at}.lostWarning`,
      got.first.text.includes('more than 5%'),
      w.first.lostWarning,
    );
    const eachProject = projects.map((r) => r[reading].teams);
    teams(`${at}.teams`, got.teams, w.teams, c, eachProject, differ);
  }
  return found;
}
