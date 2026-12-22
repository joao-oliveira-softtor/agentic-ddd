import type { ValueInput } from '../../scripts/evals/value-reading';
import type { RunRecord, Score } from '../../scripts/evals/value-record';
import data from '../../docs/superpowers/validation/2026-12-22-value-measurement/rule-cases.json';

/** The cases of the table of the reading rule (#381), and the campaign that each one describes. */
export type Arm = RunRecord['arm'];
/** One project: the five runs, or one number for all of them. In percent of the rules at the end. */
type Runs = number | number[];
export interface Case {
  id: string;
  F: Runs[];
  P?: Runs[];
  S?: Runs[];
  /** The last run of the second project of this team has no record. */
  missing?: string;
  /** Of each run; US$ 0.70 for F and 1.00 for S if nothing is said. */
  costUsd?: { F: number; S: number };
  /** Teams with a session cut by time. */
  cut?: string[];
  /** How many runs of each project had one rule wrong after the build; the others had none. */
  incompleteBuilds?: { F: number };
  first?: string;
  quality?: string;
  money?: string;
}
export type Question = 'first' | 'quality' | 'money';
export interface Answer {
  answer: string;
  words: string;
  mustGet: string;
  mustNot: string;
}
export const QUESTIONS = ['first', 'quality', 'money'] as const;
export const RULE: {
  cases: Case[];
  answers: Record<Question, Answer[]>;
  before: Record<string, string>;
} = data;

export const five = (runs: Runs) =>
  typeof runs === 'number' ? Array.from({ length: 5 }, () => runs) : runs;
export const PROJECTS = ['alpha', 'beta'] as const;
const RULES = Array.from({ length: 100 }, (_, i) => `R${i}`);
const scoreOf = (right: number): Score =>
  Object.fromEntries(RULES.map((id, i) => [id, i < right]));

function recordOf(c: Case, arm: Arm, project: string, run: number): RunRecord {
  const usd = { F: 0.7, S: 1, ...c.costUsd, P: 1, H: 1 }[arm];
  const session = {
    step: 'work',
    model: 'sonnet',
    costUsd: usd / 2,
    durationMs: 1,
  } as const;
  const base = {
    project,
    run,
    sessions: [
      { ...session, stage: 'build' as const, cutByTime: false },
      {
        ...session,
        stage: 'change' as const,
        cutByTime: c.cut?.includes(arm) ?? false,
      },
    ],
  };
  if (arm === 'F')
    return { ...base, arm, sonnetShare: 0.5, verifyDone: true, missingUses: 0 };
  return arm === 'P' ? { ...base, arm, sonnetShare: 0.5 } : { ...base, arm };
}

function runsOf(c: Case, arm: Arm, p: number) {
  const project = PROJECTS[p]!;
  const team = arm === 'H' ? undefined : c[arm]?.[p];
  const incomplete = arm === 'F' ? (c.incompleteBuilds?.F ?? 0) : 0;
  return five(team ?? 50).map((right, i) => ({
    record: recordOf(c, arm, project, i + 1),
    score: {
      project,
      arm,
      run: i + 1,
      build: scoreOf(i < incomplete ? 99 : 100),
      final: scoreOf(right),
    },
  }));
}
/** The teams that a case does not name are valid and all at 50%. */
export function inputOf(c: Case): ValueInput {
  const runs = (['F', 'P', 'S', 'H'] as const)
    .flatMap((arm) => [...runsOf(c, arm, 0), ...runsOf(c, arm, 1)])
    .filter(
      ({ score: { project, arm, run } }) =>
        !(arm === c.missing && project === 'beta' && run === 5),
    );
  return {
    records: runs.map((r) => r.record),
    scores: runs.map((r) => r.score),
    rules: Object.fromEntries(
      PROJECTS.map((project) => [project, { build: RULES, final: RULES }]),
    ),
    findings: [],
  };
}

/** The lines of the tables of `rule.md` that come from the cases. */
const runsText = (team: Runs[]) =>
  team
    .map((runs) => (typeof runs === 'number' ? `${runs}` : runs.join(' ')))
    .join(' / ');
function extrasText({ missing, costUsd, cut, incompleteBuilds }: Case) {
  const usd = (n: number) =>
    `US$ ${n.toFixed(n * 100 === Math.round(n * 100) ? 2 : 4)}`;
  return [
    missing && `one run of ${missing} is missing`,
    costUsd &&
      `a run costs ${usd(costUsd.F)} with F and ${usd(costUsd.S)} with S`,
    ...(cut ?? []).map((arm) => `a session of ${arm} was cut by time`),
    incompleteBuilds &&
      `in ${incompleteBuilds.F} run of F in each project, one rule wrong after the build`,
  ]
    .filter(Boolean)
    .join('; ');
}
export const caseLine = (c: Case) =>
  [
    '',
    `\`${c.id}\``,
    runsText(c.F),
    runsText(c.P ?? c.S!),
    extrasText(c),
    ...[c.first, c.quality, c.money].flatMap((a) => (a ? [`\`${a}\``] : [])),
    '',
  ]
    .join(' | ')
    .trim();
export const beforeLine = ([id, words]: [string, string]) => {
  const c = RULE.cases.find((other) => other.id === id)!;
  const now = [c.first, c.quality, c.money].flatMap((a) =>
    a ? [`\`${a}\``] : [],
  );
  return `| \`${id}\` | ${words} | ${now.join(', ')} |`;
};
/** What `rule.md` has in place of each mark. */
export const tables = () => ({
  first: RULE.cases.filter((c) => c.P).map(caseLine),
  second: RULE.cases.filter((c) => c.S).map(caseLine),
  before: Object.entries(RULE.before).map(beforeLine),
});
