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
  /** Teams with a session whose cost was measured only in part. */
  cut?: string[];
  /** How many runs of each project had one rule wrong after the build; the others had none. */
  incompleteBuilds?: { F: number };
  first?: string;
  quality?: string;
  money?: string;
  /** The note that follows the words of `first` or of `quality`. */
  note?: string;
}
export type Question = 'first' | 'quality' | 'money';
export interface Answer {
  answer: string;
  words: string;
  mustGet: string;
  mustNot: string;
  condition: string;
  /** The reasons of a *no claim* were not counted apart. */
  howOften?: string;
}
/** Words added after the ones of an answer, when a size was seen and the answer does not say it. */
export interface Note {
  question: string;
  note: string;
  words: string;
  condition: string;
  mustGet: string;
  mustNot: string;
}
export interface Limit {
  /** Its name in `VALUE_READING`. */
  name: string;
  value: number;
  what: string;
  text: string;
  where: string;
  origin: string;
}
export const QUESTIONS = ['first', 'quality', 'money'] as const;
export const RULE: {
  numbers: Limit[];
  cases: Case[];
  answers: Record<Question, Answer[]>;
  notes: Note[];
  before: Record<string, string>;
} = data;

export const five = (runs: Runs) =>
  typeof runs === 'number' ? Array.from({ length: 5 }, () => runs) : runs;
export const PROJECTS = ['alpha', 'beta'] as const;
const RULES = Array.from({ length: 100 }, (_, i) => `R${i}`);
const scoreOf = (right: number): Score =>
  Object.fromEntries(RULES.map((id, i) => [id, i < right]));

function recordOf(
  c: Case,
  arm: Arm,
  project: string,
  run: number,
): ValueInput['records'][number] {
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
    block: 2 * run - (project === 'alpha' ? 1 : 0),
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
    lost: [],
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
    ...(cut ?? []).map(
      (arm) => `the cost of a session of ${arm} was measured only in part`,
    ),
    incompleteBuilds &&
      `in ${incompleteBuilds.F} run of F in each project, one rule wrong after the build`,
  ]
    .filter(Boolean)
    .join('; ');
}
const caseLine = (c: Case) =>
  [
    '',
    `\`${c.id}\``,
    runsText(c.F),
    runsText(c.P ?? c.S!),
    extrasText(c),
    ...[c.first ?? c.quality].map(
      (a) => `\`${a}\`${c.note ? `, and the note on a ${c.note}` : ''}`,
    ),
    ...(c.money ? [`\`${c.money}\``] : []),
    '',
  ]
    .join(' | ')
    .trim();
const beforeLine = ([id, words]: [string, string]) => {
  const c = RULE.cases.find((other) => other.id === id)!;
  const now = [c.first, c.quality, c.money].flatMap((a) =>
    a ? [`\`${a}\``] : [],
  );
  return `| \`${id}\` | ${words} | ${now.join(', ')} |`;
};
const row = (cells: readonly string[]) => `| ${cells.join(' | ')} |`;
const code = (text: string) => `\`${text}\``;
const REASON = 'no-claim: ';
const answerLine = (a: Answer, i: number) =>
  row([
    `${i + 1}`,
    code(a.answer),
    a.words,
    a.condition,
    code(a.mustGet),
    code(a.mustNot),
    a.howOften!,
  ]);
const reasonLine = (a: Answer) =>
  row([
    code(a.answer.slice(REASON.length)),
    a.words.slice(REASON.length),
    a.condition,
    code(a.mustGet),
    code(a.mustNot),
  ]);
const WITH_REASONS =
  '| 9 | `no-claim:` and the conditions | no claim: and the words of each condition that is true, in this order, with `; ` between them | at least one of the four conditions below is true | see below | see below | 0 to 88% |';
const table = (head: string, lines: readonly string[]) => [
  row(head.split(', ')),
  row(head.split(', ').map(() => '---')),
  ...lines,
];
/** The tables of `rule.md`, whole, as the data gives them. */
export function tablesOf({
  numbers,
  answers,
  notes,
  cases,
  before,
}: typeof RULE) {
  const head = 'Order, Answer, Words, Condition, Must get, Must not, How often';
  const reasons = answers.money.filter((a) => a.answer.startsWith(REASON));
  const paid = answers.money.filter((a) => !reasons.includes(a));
  return {
    numbers: table(
      'Number, Value, Where it is used, Origin',
      numbers.map((n) => row([n.what, n.text, n.where, n.origin])),
    ),
    'answers:first': table(head, answers.first.map(answerLine)),
    'answers:quality': table(head, answers.quality.map(answerLine)),
    'answers:money': table(head, [...paid.map(answerLine), WITH_REASONS]),
    reasons: table(
      'Condition, Words, Is true when, Must get, Must not',
      reasons.map(reasonLine),
    ),
    notes: table(
      'Question, Note, Words, Is added when, Must get, Must not',
      notes.map((n) =>
        row([
          n.question,
          `on a ${n.note}`,
          n.words,
          n.condition,
          code(n.mustGet),
          code(n.mustNot),
        ]),
      ),
    ),
    'cases:first': table(
      'Case, F, P, Also, first',
      cases.filter((c) => c.P).map(caseLine),
    ),
    'cases:second': table(
      'Case, F, S, Also, quality, money',
      cases.filter((c) => c.S).map(caseLine),
    ),
    before: table('Case, Before, Now', Object.entries(before).map(beforeLine)),
  };
}
