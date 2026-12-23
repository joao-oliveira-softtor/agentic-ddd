import { match } from 'ts-pattern';
import { z } from 'zod';
import { sha256 } from './isolation';
import {
  countsOf,
  countsOfRun,
  rulesRight as obeyed,
  type CountedRun,
} from './value-counts';
import { runRecord, score, type RunRecord, type Score } from './value-record';
import { compare, firstAnswer, firstNote, VALUE_READING } from './value-rule';
import {
  chanceText,
  firstWords,
  noteWords,
  numbersOf,
  numbersText,
  type Numbers,
} from './value-words';

export { VALUE_READING };

/**
 * The reading of the value measurement: pure, with no effect. The rule is the table `rule.md` (#381); the second
 * sentence still follows section 4 of the #359 design, until #384. Every comparison is between whole numbers.
 */

type Arm = RunRecord['arm'];
export interface RunId {
  project: string;
  arm: Arm;
  run: number;
}
/** An attempt that the harness lost and started again, or gave up (section 6); what was measured of its cost. */
const lostAttempt = z.strictObject({
  project: z.string(),
  arm: z.enum(['F', 'P', 'S', 'H']),
  run: z.int().positive(),
  costUsd: z.number().nonnegative(),
});
export type LostAttempt = z.infer<typeof lostAttempt>;
export interface ValueInput {
  /** Each with the block where the order of the campaign put it. */
  records: readonly (RunRecord & { block: number })[];
  /** The judge's answers for the system after the build and at the end. */
  scores: readonly (RunId & { build: Score; final: Score })[];
  /** Ids of the rules in force at each stage, by project; the first project is the one of the odd blocks. */
  rules: Readonly<
    Record<string, { build: readonly string[]; final: readonly string[] }>
  >;
  /** Findings of the readers that a second reader confirmed (section 6). */
  findings: readonly RunId[];
  lost: readonly LostAttempt[];
}

interface Run extends CountedRun {
  record: RunRecord;
}

const key = ({ project, arm, run }: RunId) => `${project} ${arm} ${run}`;
const sum = (values: readonly number[]) => values.reduce((a, b) => a + b, 0);
/** Whole billionths, so that sums of costs and shares are exact. */
const billionths = (value: number) => Math.round(value * 1e9);

function checkRules(rules: ValueInput['rules']) {
  const projects = Object.keys(rules);
  if (projects.length !== VALUE_READING.projects)
    throw Error(`value reading: expected ${VALUE_READING.projects} projects`);
  // JavaScript lists such names by their value, so which project is the first would be lost.
  const number = projects.find((project) => /^\d+$/.test(project));
  if (number)
    throw Error(`value reading: a project cannot be called ${number}`);
  for (const project of projects)
    for (const ids of [rules[project]!.build, rules[project]!.final]) {
      if (!ids.length)
        throw Error(`value reading: ${project} has no rule in force`);
      if (new Set(ids).size !== ids.length)
        throw Error(`value reading: ${project} lists a rule twice`);
    }
}

/** A score answers exactly the rules in force: nothing is filled in or left out. */
function checkScore(score: Score, ids: readonly string[], what: string) {
  const missing = ids.filter((id) => !Object.hasOwn(score, id));
  const known = new Set(ids);
  const extra = Object.keys(score).filter((id) => !known.has(id));
  if (missing.length)
    throw Error(`value reading: ${what}: missing ${missing.join(', ')}`);
  if (extra.length)
    throw Error(`value reading: ${what}: not in force ${extra.join(', ')}`);
}

function byKey<T>(
  entries: readonly T[],
  id: (entry: T) => RunId,
  what: string,
) {
  const map = new Map<string, T>();
  for (const entry of entries) {
    const name = key(id(entry));
    if (map.has(name)) throw Error(`value reading: two ${what} for ${name}`);
    map.set(name, entry);
  }
  return map;
}

const isDead = (final: Score) =>
  100 * obeyed(final) <= VALUE_READING.deadPercent * Object.keys(final).length;

function checkLost(lost: readonly LostAttempt[], rules: ValueInput['rules']) {
  for (const attempt of lost) {
    const { project, run } = lostAttempt.parse(attempt);
    if (!Object.hasOwn(rules, project) || run > VALUE_READING.runsPerArm)
      throw Error(
        `value reading: a lost attempt of a run not planned: ${key(attempt)}`,
      );
  }
}

/** The run a team does in a block has only one number, and the swaps of the rule need it (A.4 of R04). */
function checkBlock(id: RunId, block: number, projects: readonly string[]) {
  const place = 2 * id.run - 1 + projects.indexOf(id.project);
  if (block !== place)
    throw Error(
      `value reading: ${key(id)} says block ${block}, and its place is block ${place}`,
    );
}

function joined({ records, scores, rules, findings, lost }: ValueInput): Run[] {
  checkRules(rules);
  checkLost(lost, rules);
  const found = new Set(findings.map(key));
  const scoreOf = byKey(scores, (s) => s, 'scores');
  const recordOf = byKey(records, (r) => r, 'records');
  const unknown = findings.map(key).find((name) => !recordOf.has(name));
  if (unknown)
    throw Error(
      `value reading: finding about a run with no record: ${unknown}`,
    );
  const runs = records.map(({ block, ...written }) => {
    const record = runRecord.parse(written);
    const name = key(record);
    const inForce = Object.hasOwn(rules, record.project)
      ? rules[record.project]!
      : undefined;
    if (!inForce)
      throw Error(`value reading: unknown project: ${record.project}`);
    if (record.run > VALUE_READING.runsPerArm)
      throw Error(
        `value reading: run ${record.run} of ${record.project} ${record.arm} is beyond the ${VALUE_READING.runsPerArm} planned`,
      );
    checkBlock(record, block, Object.keys(rules));
    // A stage left out of the record would understate the cost in silence.
    for (const stage of ['build', 'change'] as const)
      if (!record.sessions.some((s) => s.stage === stage))
        throw Error(`value reading: ${name} has no ${stage} session`);
    const answered = scoreOf.get(name);
    if (!answered) throw Error(`value reading: no score for ${name}`);
    const build = score.parse(answered.build);
    const final = score.parse(answered.final);
    checkScore(build, inForce.build, `build score of ${name}`);
    checkScore(final, inForce.final, `final score of ${name}`);
    return {
      record,
      build,
      final,
      finding: found.has(name),
      dead: isDead(final),
    };
  });
  const orphan = [...scoreOf.keys()].find((name) => !recordOf.has(name));
  if (orphan) throw Error(`value reading: score with no record: ${orphan}`);
  return runs;
}

/** Duels of every score of `a` with every score of `b`, in halves: 2 for a win, 1 for a tie. */
export const duelHalves = (
  a: readonly number[],
  b: readonly number[],
  headStart = 0,
) =>
  sum(
    a.flatMap((x) =>
      b.map((y) => (x + headStart > y ? 2 : x + headStart === y ? 1 : 0)),
    ),
  );

/**
 * One scale for both projects: `points(n)` units are n points in 100, and the score of a system is a
 * whole number of units whatever the number of rules of its project.
 */
function scaleOf(rules: ValueInput['rules']) {
  const sizes = Object.values(rules).map((r) => r.final.length);
  const onePoint = sizes.reduce((a, b) => a * b, 1);
  return {
    points: (n: number) => n * onePoint,
    units: (run: Run) =>
      (obeyed(run.final) * 100 * onePoint) /
      rules[run.record.project]!.final.length,
  };
}
type Scale = ReturnType<typeof scaleOf>;

const of = (runs: readonly Run[], arm: Arm, project?: string) =>
  runs.filter(
    (r) =>
      r.record.arm === arm &&
      (project === undefined || r.record.project === project),
  );

/** F against another team; `null` if a run of either is missing. */
function versus(
  runs: readonly Run[],
  other: Arm,
  rules: ValueInput['rules'],
  scale: Scale,
) {
  const perArm = VALUE_READING.projects * VALUE_READING.runsPerArm;
  if (of(runs, 'F').length < perArm || of(runs, other).length < perArm)
    return null;
  const sides = Object.keys(rules).map((project) => ({
    f: of(runs, 'F', project).map(scale.units),
    o: of(runs, other, project).map(scale.units),
  }));
  const head = scale.points(VALUE_READING.marginPoints);
  const needed = 2 * VALUE_READING.duelsNeeded;
  const halves = (winner: 'f' | 'o', headStart = 0) =>
    sum(
      sides.map((s) =>
        duelHalves(s[winner], s[winner === 'f' ? 'o' : 'f'], headStart),
      ),
    );
  const f = sum(sides.flatMap((s) => s.f));
  const o = sum(sides.flatMap((s) => s.o));
  return {
    wins: halves('f') / 2,
    of: VALUE_READING.projects * VALUE_READING.runsPerArm ** 2,
    total: { F: f, other: o },
    fWins: halves('f') >= needed,
    otherWins: halves('o') >= needed,
    fWinsAhead: halves('f', head) >= needed,
    otherWinsAhead: halves('o', head) >= needed,
    better:
      halves('f') >= needed &&
      f - o >= head * perArm &&
      sides.every((s) => sum(s.f) >= sum(s.o)),
    otherAveragesMore: o > f,
    otherAboveCeiling: sides.some(
      (s) =>
        sum(s.o) >
        scale.points(VALUE_READING.ceilingPoints) * VALUE_READING.runsPerArm,
    ),
  };
}
type Versus = NonNullable<ReturnType<typeof versus>>;

export type Second =
  | { outcome: 'better' | 'worth-it'; detail: null }
  | { outcome: 'not-worth-it'; detail: 'but-cheaper' | null }
  | {
      outcome: 'not-shown';
      detail: 'missing-run' | 'cost-measured-in-part' | 'no-rule-applies';
    };
/** F's cost per run next to Sonnet's: at most 80% of it, between, or the same and more. */
type CostBand = 'cheap' | 'between' | 'dear';

/** The rules of the second sentence, in the order of the text, for one cost of F. */
function secondAnswer(duels: Versus, cost: CostBand): Second {
  if (duels.better) return { outcome: 'better', detail: null };
  const cheapAndClose = cost === 'cheap' && duels.fWinsAhead;
  if (duels.otherWins)
    return {
      outcome: 'not-worth-it',
      detail: cheapAndClose ? 'but-cheaper' : null,
    };
  if (cheapAndClose) return { outcome: 'worth-it', detail: null };
  if (cost === 'dear' && !duels.fWins)
    return { outcome: 'not-worth-it', detail: null };
  return { outcome: 'not-shown', detail: 'no-rule-applies' };
}

interface Cost {
  total: number;
  /** A session was cut by time: the real cost is this or more. */
  partial: boolean;
}
const costOf = (runs: readonly Run[]): Cost => {
  const sessions = runs.flatMap((r) => r.record.sessions);
  return {
    total: sum(sessions.map((s) => billionths(s.costUsd))),
    partial: sessions.some((s) => s.cutByTime),
  };
};

/** The bands the real costs can still fall in. Both teams have the same number of runs. */
function possibleBands(f: Cost, s: Cost): CostBand[] {
  const atMost = 100 * f.total <= VALUE_READING.costCeilingPercent * s.total;
  const possible: Record<CostBand, boolean> = {
    cheap: s.partial || atMost,
    between: (f.partial || !atMost) && (s.partial || f.total < s.total),
    dear: f.partial || (!atMost && f.total >= s.total),
  };
  return (['cheap', 'between', 'dear'] as const).filter((b) => possible[b]);
}

/**
 * The missing part of a cost is used only if it cannot change the outcome; the words after "not
 * worth it" need every possible cost to support them.
 */
function secondWithCost(duels: Versus | null, f: Cost, s: Cost): Second {
  if (!duels) return { outcome: 'not-shown', detail: 'missing-run' };
  const answers = possibleBands(f, s).map((band) => secondAnswer(duels, band));
  const [one] = answers;
  if (answers.some((a) => a.outcome !== one!.outcome))
    return { outcome: 'not-shown', detail: 'cost-measured-in-part' };
  return answers.find((a) => a.detail === null) ?? one!;
}

/** "at X% of its cost", with what is known of X. */
function costShare(f: Cost, s: Cost) {
  const x = (100 * f.total) / s.total;
  return match([f.partial, s.partial || s.total === 0] as const)
    .with([false, false], () => `at ${Math.round(x)}% of its cost`)
    .with([true, false], () => `at at least ${Math.floor(x)}% of its cost`)
    .with([false, true], () =>
      s.total === 0
        ? 'at a cost not fully measured'
        : `at at most ${Math.ceil(x)}% of its cost`,
    )
    .with([true, true], () => 'at a cost not fully measured')
    .exhaustive();
}

const secondWords = (second: Second, f: Cost, s: Cost) =>
  match(second)
    .with(
      { outcome: 'better' },
      () => `better than Sonnet alone, ${costShare(f, s)}`,
    )
    .with({ outcome: 'worth-it' }, () => 'worth it')
    .with(
      { outcome: 'not-worth-it', detail: 'but-cheaper' },
      () => 'not worth it, but cheaper, and less than 10 points worse',
    )
    .with({ outcome: 'not-worth-it' }, () => 'not worth it')
    .with({ outcome: 'not-shown' }, () => 'not shown')
    .exhaustive();

const counted = (duels: Versus | null, other: Arm, scale: Scale) => {
  if (!duels) return 'Some runs are missing.';
  const whole =
    scale.points(1) * VALUE_READING.projects * VALUE_READING.runsPerArm;
  // Hundredths of a point, from whole numbers: a half is rounded up.
  const percent = (units: number) =>
    (Math.round((100 * units) / whole) / 100).toFixed(2);
  return `F averages ${percent(duels.total.F)}% and ${other} ${percent(duels.total.other)}%; F won ${duels.wins} of ${duels.of} duels.`;
};

/** The shares of Sonnet of one team's runs; S and H publish none. */
const sharesOf = (runs: readonly Run[], arm: Arm) =>
  of(runs, arm).flatMap(({ record }) =>
    match(record)
      .with({ arm: 'F' }, { arm: 'P' }, (r) => [r.sonnetShare])
      .with({ arm: 'S' }, { arm: 'H' }, () => [])
      .exhaustive(),
  );

/** Which team had more of its code from Sonnet, if by more than the gap. */
function moreSonnet(runs: readonly Run[]): 'F' | 'P' | null {
  // Rounded once, after the sums: rounding run by run can add up to a gap.
  const gap = billionths(sum(sharesOf(runs, 'F')) - sum(sharesOf(runs, 'P')));
  const limit = billionths(
    (VALUE_READING.sonnetShareGapPoints / 100) *
      VALUE_READING.projects *
      VALUE_READING.runsPerArm,
  );
  if (Math.abs(gap) <= limit) return null;
  return gap > 0 ? 'F' : 'P';
}

/** F against another team, by the rule of the table; `null` if a run of either is missing. */
function against(
  runs: readonly Run[],
  other: Arm,
  rules: ValueInput['rules'],
  scale: Scale,
) {
  const perArm = VALUE_READING.projects * VALUE_READING.runsPerArm;
  if (of(runs, 'F').length < perArm || of(runs, other).length < perArm)
    return null;
  const inOrder = (arm: Arm, project: string) =>
    of(runs, arm, project)
      .sort((a, b) => a.record.run - b.record.run)
      .map(scale.units);
  const pairs = Object.keys(rules).map((project) => ({
    project,
    f: inOrder('F', project),
    other: inOrder(other, project),
  }));
  const comparison = compare(pairs, scale.points(1));
  return {
    comparison,
    numbers: numbersOf(pairs, scale.points(1), comparison),
  };
}

/** How the two readings take a run with a confirmed finding. */
type FindingsAre =
  'counted here with every rule wrong' | 'counted here as if there were none';
const said = (sentences: readonly string[]) =>
  sentences.filter(Boolean).join(' ');
/** What the averages do not show about the runs of the two teams. */
function troubleText(
  runs: readonly Run[],
  other: Arm,
  findingsAre: FindingsAre,
) {
  const count = (arm: Arm, what: 'dead' | 'finding') =>
    of(runs, arm).filter((r) => r[what]).length;
  const findings = [count('F', 'finding'), count(other, 'finding')] as const;
  return said([
    `Dead runs, with ${VALUE_READING.deadPercent}% of the rules or less at the end: F ${count('F', 'dead')}, ${other} ${count(other, 'dead')}.`,
    findings.some((n) => n > 0)
      ? `Runs with a confirmed finding, ${findingsAre}: F ${findings[0]}, ${other} ${findings[1]}.`
      : '',
  ]);
}
const presentText = (runs: readonly Run[], other: Arm) => {
  const planned = VALUE_READING.projects * VALUE_READING.runsPerArm;
  return `F has ${of(runs, 'F').length} of ${planned} runs and ${other} ${of(runs, other).length} of ${planned}.`;
};
function lostNote(lost: readonly LostAttempt[]) {
  const [f, p] = (['F', 'P'] as const).map(
    (arm) => lost.filter((attempt) => attempt.arm === arm).length,
  ) as [number, number];
  return Math.abs(f - p) > VALUE_READING.lostAttemptsGap
    ? `F lost ${f} attempts and P ${p}, so the chance of a wrong answer may be more than 5%.`
    : '';
}

/** The first question: does the framework help? */
function firstReading(
  runs: readonly Run[],
  { rules, lost }: Pick<ValueInput, 'rules' | 'lost'>,
  scale: Scale,
  findingsAre: FindingsAre,
) {
  const plan = against(runs, 'P', rules, scale);
  const first = firstAnswer(plan && plan.comparison);
  const note = firstNote(first, plan && plan.comparison);
  const share = plan && moreSonnet(runs);
  const winner = match(first.outcome)
    .with('helps', 'small-gain', () => 'F' as const)
    .with('harms', () => 'P' as const)
    .with('no-gain', 'inconclusive', () => null)
    .exhaustive();
  const details = (numbers: Numbers) => [
    numbersText(numbers, 'P'),
    chanceText(numbers, winner),
    troubleText(runs, 'P', findingsAre),
    share
      ? `More of the code came from Sonnet in ${share}, by more than ${VALUE_READING.sonnetShareGapPoints} points, and part of any difference may come from that.`
      : '',
    lostNote(lost),
  ];
  return {
    ...first,
    note,
    numbers: plan && plan.numbers,
    moreSonnet: share,
    text: said([
      `Does the framework help? (F against P, in this repository's layout, not the npm install): ${firstWords(first)}${noteWords(note)}.`,
      ...(plan ? details(plan.numbers) : [presentText(runs, 'P')]),
    ]),
  };
}

/** The second sentence, still by the rule of the design. */
function secondReading(
  runs: readonly Run[],
  rules: ValueInput['rules'],
  scale: Scale,
) {
  const duels = versus(runs, 'S', rules, scale);
  const f = costOf(of(runs, 'F'));
  const s = costOf(of(runs, 'S'));
  const second = secondWithCost(duels, f, s);
  return {
    ...second,
    wins: duels?.wins ?? null,
    text: `Is it worth it? (F against S, with scripted coordination): ${secondWords(second, f, s)}. ${counted(duels, 'S', scale)}`,
  };
}

const mean = (values: readonly number[]) =>
  values.length ? sum(values) / values.length : null;
const share = (score: Score) =>
  (100 * obeyed(score)) / Object.keys(score).length;

/** What a team, or a team in one project, did and did not do. The kinds of trouble are never added together. */
const outcomes = (
  runs: readonly Run[],
  planned: number,
  lost: readonly LostAttempt[],
) => ({
  runs: runs.length,
  missing: planned - runs.length,
  lostAttempts: lost.length,
  ...countsOf(runs),
});

/** With a run missing, no average of the team is given: the other runs do not stand for it. */
const isWhole = (own: readonly Run[]) =>
  own.length === VALUE_READING.projects * VALUE_READING.runsPerArm;
function averagesOf(own: readonly Run[], arm: Arm) {
  if (!isWhole(own))
    return { sonnetShare: null, costPerRunUsd: null, msPerRun: null };
  const sessions = own.flatMap((r) => r.record.sessions);
  const spent = (list: typeof sessions) => ({
    costUsd: sum(list.map((s) => billionths(s.costUsd))) / 1e9 / own.length,
    ms: sum(list.map((s) => s.durationMs)) / own.length,
  });
  const all = spent(sessions);
  return {
    sonnetShare: mean(sharesOf(own, arm)),
    costPerRunUsd: all.costUsd,
    msPerRun: all.ms,
    /** Per run, by step and model. */
    sessions: Object.fromEntries(
      [...new Set(sessions.map((s) => `${s.step}:${s.model}`))].map((name) => [
        name,
        spent(sessions.filter((s) => `${s.step}:${s.model}` === name)),
      ]),
    ),
  };
}

/** The secondary numbers of one team: no threshold. */
function team(
  runs: readonly Run[],
  projects: readonly string[],
  lost: readonly LostAttempt[],
  arm: Arm,
) {
  const own = of(runs, arm);
  const lostBy = lost.filter((attempt) => attempt.arm === arm);
  const inProject = (project: string) => {
    const some = of(own, arm, project);
    const average = (score: (run: Run) => Score) =>
      isWhole(own) ? mean(some.map((r) => share(score(r)))) : null;
    return {
      ...outcomes(
        some,
        VALUE_READING.runsPerArm,
        lostBy.filter((attempt) => attempt.project === project),
      ),
      build: average((r) => r.build),
      final: average((r) => r.final),
    };
  };
  return {
    ...outcomes(own, projects.length * VALUE_READING.runsPerArm, lostBy),
    ...averagesOf(own, arm),
    cutByTime: own.some((r) => r.record.sessions.some((s) => s.cutByTime)),
    projects: Object.fromEntries(projects.map((p) => [p, inProject(p)])),
    eachRun: own.map((r) => ({
      project: r.record.project,
      run: r.record.run,
      ...countsOfRun(r),
    })),
  };
}

function reading(
  runs: readonly Run[],
  { rules, lost }: Pick<ValueInput, 'rules' | 'lost'>,
  findingsAre: FindingsAre,
) {
  const scale = scaleOf(rules);
  const projects = Object.keys(rules);
  const verified = runs.filter(
    (r) => r.record.arm === 'F' && r.record.verifyDone,
  );
  return {
    first: firstReading(runs, { rules, lost }, scale, findingsAre),
    second: secondReading(runs, rules, scale),
    teams: {
      F: team(runs, projects, lost, 'F'),
      P: team(runs, projects, lost, 'P'),
      S: team(runs, projects, lost, 'S'),
      H: team(runs, projects, lost, 'H'),
    },
    /** Only numbers: this comparison has no answer. */
    againstHaiku: against(runs, 'H', rules, scale)?.numbers ?? null,
    /** F runs where `verify` said `done`, and the rules they got wrong all the same. */
    verifyDone: {
      runs: verified.length,
      wrongRules: sum(
        verified.map((r) => Object.keys(r.final).length - obeyed(r.final)),
      ),
    },
    missingUses: sum(
      runs.map((r) => (r.record.arm === 'F' ? r.record.missingUses : 0)),
    ),
  };
}

const nothing = (score: Score): Score =>
  Object.fromEntries(Object.keys(score).map((id) => [id, false]));

/**
 * The official result, where a run with a confirmed finding obeys no rule, and the same count
 * without the findings. Throws on anything that would be counted in silence.
 */
export function readValue(input: ValueInput) {
  const runs = joined(input);
  return {
    thresholds: VALUE_READING,
    official: reading(
      runs.map((run) =>
        run.finding
          ? {
              ...run,
              penalized: true,
              build: nothing(run.build),
              final: nothing(run.final),
            }
          : run,
      ),
      input,
      'counted here with every rule wrong',
    ),
    withoutFindings: reading(runs, input, 'counted here as if there were none'),
  };
}

/** The sealed files against the SHA-256 written in the pre-registration, by path with `/`. */
export function checkFingerprints(
  signed: Readonly<Record<string, string>>,
  files: Readonly<Record<string, string | Uint8Array>>,
) {
  const has = (object: object, path: string) => Object.hasOwn(object, path);
  const paths = Object.keys(signed);
  const missing = paths.filter((p) => !has(files, p));
  const changed = paths.filter(
    (p) => has(files, p) && sha256(files[p]!) !== signed[p],
  );
  const unsigned = Object.keys(files).filter((p) => !has(signed, p));
  return {
    ok:
      paths.length > 0 &&
      !missing.length &&
      !changed.length &&
      !unsigned.length,
    missing,
    changed,
    unsigned,
  };
}
