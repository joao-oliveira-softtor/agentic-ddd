import { match } from 'ts-pattern';
import { z } from 'zod';
import { sha256 } from './isolation';
import {
  countsOf,
  countsOfRun,
  isFinished,
  rulesRight as obeyed,
  type CountedRun,
} from './value-counts';
import { runRecord, score, type RunRecord, type Score } from './value-record';
import {
  compare,
  firstAnswer,
  firstNote,
  moneyAnswer,
  qualityAnswer,
  qualityNote,
  VALUE_READING,
} from './value-rule';
import {
  averagesText,
  chanceText,
  costsOf,
  firstWords,
  noteWords,
  moneyText,
  moneyWords,
  numbersOf,
  numbersText,
  qualityWords,
  shareText,
  type Numbers,
  type TeamBill,
} from './value-words';

export { VALUE_READING };

/**
 * The reading of the value measurement: pure, with no effect. The rule is the table `rule.md` (#381), and every
 * comparison is between whole numbers.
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

/** What a team spent and finished; lost attempts apart. */
function billOf(
  runs: readonly Run[],
  arm: Arm,
  { rules, lost }: Pick<ValueInput, 'rules' | 'lost'>,
): TeamBill {
  const spent = (some: readonly Run[]) => {
    const sessions = some.flatMap((r) => r.record.sessions);
    return {
      total: sum(sessions.map((s) => billionths(s.costUsd))),
      inPart: sessions.some((s) => s.cutByTime),
    };
  };
  const projects = Object.keys(rules).map((project) => {
    const some = of(runs, arm, project);
    const finished = some.filter(isFinished).length;
    return { project, ...spent(some), finished };
  });
  const attempts = lost.filter((attempt) => attempt.arm === arm);
  const all = spent(of(runs, arm));
  return {
    total: all.total,
    // Five runs that cost nothing were not measured, so the total is only a part.
    inPart: all.inPart || projects.some((p) => !p.total),
    finished: projects.map((p) => p.finished),
    projects,
    lost: {
      attempts: attempts.length,
      total: sum(attempts.map((a) => billionths(a.costUsd))),
    },
  };
}

/** The two questions about F and Sonnet alone. They are separate: neither answer skips the other. */
function againstSonnet(
  runs: readonly Run[],
  input: Pick<ValueInput, 'rules' | 'lost'>,
  scale: Scale,
  findingsAre: FindingsAre,
) {
  const found = against(runs, 'S', input.rules, scale);
  const [f, s] = [billOf(runs, 'F', input), billOf(runs, 'S', input)];
  const comparison = found && found.comparison;
  const quality = qualityAnswer(comparison);
  const note = qualityNote(quality, comparison);
  const money = moneyAnswer(f, s, comparison);
  const present = [presentText(runs, 'S')];
  const trouble = troubleText(runs, 'S', findingsAre);
  return {
    quality: {
      ...quality,
      note,
      numbers: found && found.numbers,
      text: said([
        `Is F better than Sonnet alone? (F against S, with scripted coordination): ${qualityWords(quality)}${noteWords(note)}.`,
        ...(found
          ? [shareText(f, s), numbersText(found.numbers, 'S'), trouble]
          : present),
      ]),
    },
    money: {
      ...money,
      costs: found && { F: costsOf(f), S: costsOf(s) },
      text: said([
        `Is F cheaper than Sonnet alone? (F against S, with scripted coordination): ${moneyWords(money)}.`,
        ...(found
          ? [moneyText(f, s), averagesText(found.numbers), trouble]
          : present),
      ]),
    },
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
  const costIn = (project: string) =>
    sum(
      of(own, arm, project).flatMap((r) =>
        r.record.sessions.map((s) => billionths(s.costUsd)),
      ),
    );
  // A project that cost nothing was not measured, and an average with it would be too low.
  const measured = own.every((r) => costIn(r.record.project) > 0);
  const spent = (list: typeof sessions) => ({
    costUsd: measured
      ? sum(list.map((s) => billionths(s.costUsd))) / 1e9 / own.length
      : null,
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
    ...againstSonnet(runs, { rules, lost }, scale, findingsAre),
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
