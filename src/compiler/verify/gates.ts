import { proposalHashMatches, type Proposal } from '../changes/proposal';
import { deltaProblems } from '../changes/reconcile';
import type { DiffItem } from '../diff';
import type { Coded, ErrorCode } from '../ir';
import type { DomainLock } from '../lock';
import { commandCode, commandMessage } from './run-command';
import type { MutantOutcome } from './exercise';
import type { TestCaseResult, TestRun } from './test-run';

export type GateId =
  | 'G1'
  | 'G2'
  | 'G3'
  | 'G4'
  | 'G5'
  | 'G6'
  | 'G7'
  | 'I1'
  | 'I2'
  | 'I3'
  | 'I4'
  | 'I5'
  | 'T';
export type GateStatus = 'passed' | 'failed' | 'pending';

export interface Finding {
  readonly code: ErrorCode;
  readonly message: string;
  readonly fix: string | null;
  readonly source: string | null;
}

export interface GateResult {
  readonly id: GateId;
  readonly name: string;
  readonly status: GateStatus;
  readonly findings: Finding[];
  readonly warnings: Finding[];
}

export type VerifyStatus = 'done' | 'needs-human' | 'failed';

export interface VerifyReport {
  readonly change: string;
  readonly title: string;
  readonly status: VerifyStatus;
  readonly gates: GateResult[];
}

export interface CommandResult {
  readonly name: string;
  readonly command: readonly string[];
  readonly exitCode: number;
  readonly outputTail?: string;
  readonly timedOut?: boolean;
}

export interface GateInput {
  readonly workItemFindings?: readonly Finding[];
  readonly proposal: Proposal;
  readonly lock: DomainLock | null;
  readonly diff: readonly DiffItem[];
  readonly checkOk: boolean;
  readonly checkProblems: readonly Coded[];
  readonly tests: TestRun;
  readonly commands: readonly CommandResult[];
  readonly knownIds: ReadonlySet<string>;
  readonly exercise?: ReadonlyMap<string, MutantOutcome>;
  /** One line of the error that stopped the exercise check; says why the `error` outcomes happened. */
  readonly exerciseError?: string;
}

const RULE_PREFIXES = [
  'invariant:',
  'method:',
  'usecase:',
  'operator:',
  'valueobject:',
];
/** The rules G4 checks: added or modified ids with a rule prefix. */
export const ruleIds = (proposal: Proposal): string[] =>
  [...new Set([...proposal.delta.added, ...proposal.delta.modified])]
    .filter((id) => RULE_PREFIXES.some((prefix) => id.startsWith(prefix)))
    .sort();
const MAX_FAILING_NAMED = 3;
const at = (testCase: TestCaseResult): string =>
  `${testCase.file}:${testCase.line}`;
const failure = (testCase: TestCaseResult): Finding => ({
  code:
    testCase.status === 'skipped'
      ? 'verify.test-skipped'
      : 'verify.test-failed',
  message: `test ${testCase.status === 'skipped' ? 'skipped' : 'failed'}: ${testCase.name}`,
  fix: 'fix the code or the test until it passes',
  source: at(testCase),
});
const gate = (
  id: GateId,
  name: string,
  findings: Finding[],
  warnings: Finding[] = [],
): GateResult => ({
  id,
  name,
  status: findings.length > 0 ? 'failed' : 'passed',
  findings,
  warnings,
});

const failingTestsSuffix = (failing: TestCaseResult[]): string => {
  const named = failing
    .slice(0, MAX_FAILING_NAMED)
    .map((c) => `${at(c)} ${c.name.replace(/\s+/g, ' ').trim()}`);
  const more = failing.length - named.length;
  return named.length
    ? `; failing: ${named.join('; ')}${more > 0 ? `; and ${more} more` : ''}`
    : '';
};

type ExerciseWarning = {
  readonly code: Finding['code'];
  readonly message: (id: string, detail: string) => string;
  readonly fix: string;
};

const NOT_CHECKED = 'verify.rule-not-checked';
const UNSUPPORTED = 'verify.rule-exercise-unsupported';
const notChecked = (what: string) => (id: string) =>
  `${id}: not checked: ${what}`;

// One entry per outcome that is not `killed`, always a warning: the check never changes the status of `verify`. The Record keeps it exhaustive: a new outcome without an entry breaks typecheck.
const EXERCISE_WARNINGS: Record<
  Exclude<MutantOutcome, 'killed' | 'out-of-reach'>,
  ExerciseWarning
> = {
  survived: {
    code: 'verify.rule-not-exercised',
    message: (id) =>
      `${id}: every covering test still passes with its body removed`,
    fix: 'make a test that covers it fail when the rule is not applied',
  },
  'not-applied': {
    code: 'verify.rule-mutant-not-applied',
    message: notChecked('no covering test loaded its code in the test process'),
    fix: 'make a test that covers it import and call its code in the test process; a test that runs it only in a subprocess cannot be checked',
  },
  'not-found': {
    code: 'verify.rule-body-not-found',
    message: notChecked('the body was not found'),
    fix: 'declare it as a method with a plain name on its decorated class, then run agentic compile',
  },
  unsupported: {
    code: UNSUPPORTED,
    message: notChecked('verify.test is not a direct bun test'),
    fix: 'set verify.test to a direct `bun test` command',
  },
  'not-narrowed': {
    code: UNSUPPORTED,
    message: notChecked(
      'its covering tests cannot be run alone, by file and by name, with this verify.test',
    ),
    fix: 'so the covering tests can be run alone: write the paths of verify.test as `./path` and its flag values as `--flag=value`, drop any `-t`, `--config`, `-c` and `--cwd` from it (the check filters by name itself), keep `coverage = true` out of the bunfig, do not keep a `.snap` that is a broken link next to a covering test file, and keep the tests that cover a rule at the top level of their file or in `describe`s that each hold a test covering it (other `describe`s go in another file)',
  },
  timeout: {
    code: NOT_CHECKED,
    message: notChecked('the run with its body removed did not finish in time'),
    fix: 'check that no test of the suite hangs when the code of the rule changes',
  },
  crashed: {
    code: NOT_CHECKED,
    message: notChecked('the run with its body removed crashed'),
    fix: 'check that the suite runs when the code of the rule changes',
  },
  inconclusive: {
    code: NOT_CHECKED,
    message: notChecked(
      'its covering tests did not run to a result, or do not pass when run alone',
    ),
    fix: 'check that its covering tests are not skipped when the code of the rule changes, and that they pass when their files run alone',
  },
  budget: {
    code: NOT_CHECKED,
    message: notChecked('the time budget of the check ran out'),
    fix: 'speed up the covering tests or check fewer rules at once',
  },
  'base-failed': {
    code: NOT_CHECKED,
    message: notChecked('its covering tests did not all pass in the base run'),
    fix: 'fix the covering tests first',
  },
  error: {
    code: NOT_CHECKED,
    message: (id, detail) =>
      notChecked(`the check itself failed (${detail})`)(id),
    fix: 'report it: the check should not fail',
  },
};

/** G4 warning for the mutant of a rule that has covering tests: silent only when `killed`. With an exercise map, a rule that has no entry is a warning too, so silence always comes from a positive `killed`. */
export function exerciseWarning(
  id: string,
  exercise: ReadonlyMap<string, MutantOutcome> | undefined,
  firstCase: TestCaseResult | undefined,
  detail = 'no result for this rule',
): Finding | null {
  if (exercise === undefined) return null;
  const outcome = exercise.get(id) ?? 'error';
  if (outcome === 'killed' || outcome === 'out-of-reach') return null;
  const { code, message, fix } = EXERCISE_WARNINGS[outcome];
  return {
    code,
    message: message(id, detail),
    fix,
    source: firstCase ? at(firstCase) : null,
  };
}

/** At most one warning per run for the rules this check cannot reach (a warning the author cannot resolve, repeated per rule, only teaches people to ignore warnings). */
const outOfReachWarning = (
  ids: readonly string[],
  exercise: ReadonlyMap<string, MutantOutcome> | undefined,
): Finding[] => {
  const out = ids.filter((id) => exercise?.get(id) === 'out-of-reach');
  return out.length === 0
    ? []
    : [
        {
          code: UNSUPPORTED,
          message: `not checked: this check does not reach rules of these kinds (operators, value objects): ${out.join(', ')}`,
          fix: 'nothing to do',
          source: null,
        },
      ];
};

/** G4 warnings of one rule that has covering `cases`: what its mutant says, and a review note when the rule was modified. */
function ruleWarnings(
  id: string,
  cases: readonly TestCaseResult[],
  input: GateInput,
): Finding[] {
  const exercised =
    cases.length > 0
      ? exerciseWarning(id, input.exercise, cases[0], input.exerciseError)
      : null;
  const review = input.proposal.delta.modified.includes(id)
    ? cases.map(
        (c): Finding => ({
          code: 'verify.rule-modified-review',
          message: `review: ${c.name} covers ${id}, which was modified`,
          fix: null,
          source: at(c),
        }),
      )
    : [];
  return exercised ? [exercised, ...review] : review;
}

export function evaluateGates(input: GateInput): VerifyReport {
  const { proposal } = input;
  const sortedCases = [...input.tests.cases].sort((a, b) => {
    if (a.file < b.file) return -1;
    if (a.file > b.file) return 1;
    if (a.line < b.line) return -1;
    if (a.line > b.line) return 1;
    if (a.name < b.name) return -1;
    if (a.name > b.name) return 1;
    return 0;
  });
  const covering = (id: string): TestCaseResult[] =>
    sortedCases.filter((c) => c.covers.includes(id));

  const g1: Finding[] = [];
  if (proposal.archived) {
    const recorded = input.lock?.changes.find(
      (change) => change.id === proposal.id,
    );
    if (!recorded) {
      g1.push({
        code: 'proposal.archived-not-in-lock',
        message: `the proposal ${proposal.id} is in archive but not in the lock`,
        fix: 'restore the lock from the commit that applied this proposal (compile writes the lock before archiving)',
        source: proposal.path,
      });
    } else if (!proposalHashMatches(proposal.raw, recorded.hash)) {
      g1.push({
        code: 'proposal.applied-edited',
        message: `the proposal ${proposal.id} was edited after being applied`,
        fix: 'restore it from git; archived proposals are immutable',
        source: proposal.path,
      });
    }
    for (const item of input.diff.filter((i) => i.classification !== 'docs')) {
      g1.push({
        code: 'verify.domain-changed-after-proposal',
        message: `the code has a domain change after the proposal: ${item.kind} ${item.id}`,
        fix: 'open a new proposal for this change',
        source: null,
      });
    }
  } else {
    for (const problem of deltaProblems(proposal, input.diff)) {
      g1.push({
        code: 'proposal.delta-mismatch',
        message: problem,
        fix: 'adjust the proposal delta or the code so they match',
        source: proposal.path,
      });
    }
  }

  const g2: Finding[] = input.checkOk
    ? []
    : (input.checkProblems.length > 0
        ? input.checkProblems
        : [
            {
              code: 'verify.docs-outdated' as const,
              message: 'compile --check failed',
            },
          ]
      ).map(({ code, message }) => ({
        code,
        message,
        fix: 'run `bun run agentic compile` and commit the generated files',
        source: null,
      }));

  const g3: Finding[] = [];
  for (const criterion of proposal.acceptance.filter((c) => !c.manual)) {
    const id = `criterion:${proposal.id}/${criterion.id}`;
    const cases = covering(id);
    if (cases.length === 0) {
      g3.push({
        code: 'verify.criterion-untested',
        message: `criterion ${id} has no test`,
        fix: `create a test with covers(['${id}'], ${JSON.stringify(criterion.then)})`,
        source: proposal.path,
      });
    }
    g3.push(...cases.filter((c) => c.status !== 'passed').map(failure));
  }

  const g4: Finding[] = [];
  const g4Warnings: Finding[] = [];
  for (const id of ruleIds(proposal)) {
    const cases = covering(id);
    if (cases.length === 0)
      g4.push({
        code: 'verify.rule-untested',
        message: `${id} has no test with covers`,
        fix: `create a test with covers(['${id}'], '…')`,
        source: null,
      });
    g4.push(...cases.filter((c) => c.status !== 'passed').map(failure));
    g4Warnings.push(...ruleWarnings(id, cases, input));
  }
  g4Warnings.push(
    ...outOfReachWarning(
      ruleIds(proposal).filter((id) => covering(id).length > 0),
      input.exercise,
    ),
  );
  for (const c of sortedCases) {
    for (const id of c.covers) {
      if (!input.knownIds.has(id))
        g4.push({
          code: 'verify.covers-unknown',
          message: `covers cites ${id}, which does not exist`,
          fix: "fix the ID in the test's covers",
          source: at(c),
        });
    }
  }

  const g5: Finding[] = input.commands
    .filter((c) => c.exitCode !== 0)
    .map((c) => ({
      code: commandCode(c, 'verify.command-failed'),
      message: commandMessage(c.name, c),
      fix: `run ${c.command.join(' ')} and fix it`,
      source: null,
    }));
  if (input.tests.collectionError) {
    g5.push({
      code: 'verify.collection-error',
      message: input.tests.collectionError,
      fix: "restore the suite's JUnit collection",
      source: null,
    });
  }
  if (input.tests.exitCode !== 0) {
    const failing = sortedCases.filter((c) => c.status === 'failed');
    g5.push({
      code: 'verify.suite-failed',
      message: `the test suite exited with ${input.tests.exitCode}${failingTestsSuffix(failing)}`,
      fix: 'run bun test and fix the failures',
      source: null,
    });
  }

  const g6: Finding[] = proposal.acceptance
    .filter((c) => c.manual)
    .map((c) => ({
      code: 'verify.criterion-manual-pending' as const,
      message: `manual criterion pending: criterion:${proposal.id}/${c.id} — ${c.then}`,
      fix: 'ask a person to validate it',
      source: proposal.path,
    }));

  const gates: GateResult[] = [
    gate('G1', 'Delta', g1),
    gate('G2', 'Docs', g2),
    gate('G3', 'Criteria', g3),
    gate('G4', 'Rules', g4, g4Warnings),
    gate('G5', 'Quality', g5),
    {
      id: 'G6',
      name: 'Manual',
      status: g6.length > 0 ? 'pending' : 'passed',
      findings: g6,
      warnings: [],
    },
    gate('G7', 'Work items', [...(input.workItemFindings ?? [])]),
  ];
  const status: VerifyStatus = gates.some((g) => g.status === 'failed')
    ? 'failed'
    : g6.length > 0
      ? 'needs-human'
      : 'done';
  return { change: proposal.id, title: proposal.title, status, gates };
}
