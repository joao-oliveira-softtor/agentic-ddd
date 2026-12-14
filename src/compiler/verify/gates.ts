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

type ExerciseProblem = {
  readonly fails: boolean;
  readonly code: Finding['code'];
  readonly message: (id: string) => string;
  readonly fix: string;
};

// One entry per outcome that is not `killed`; the Record keeps it exhaustive: a new outcome without an entry breaks typecheck.
const EXERCISE_PROBLEMS: Record<
  Exclude<MutantOutcome, 'killed'>,
  ExerciseProblem
> = {
  survived: {
    fails: true,
    code: 'verify.rule-not-exercised',
    message: (id) =>
      `${id}: every covering test still passes with its body removed`,
    fix: 'make a test that covers it fail when the rule is not applied',
  },
  'not-applied': {
    fails: true,
    code: 'verify.rule-mutant-not-applied',
    message: (id) =>
      `${id}: no test that covers it loaded its code in the test process, so the check could not run`,
    fix: 'make a test that covers it import and call its code in the test process; a test that runs it only in a subprocess cannot be checked',
  },
  'not-found': {
    fails: true,
    code: 'verify.rule-body-not-found',
    message: (id) =>
      `${id}: the body that implements it was not found in its source, so it could not be checked that a test exercises it`,
    fix: 'declare it as a method with a plain name on its decorated class, then run agentic compile',
  },
  unsupported: {
    fails: false,
    code: 'verify.rule-exercise-unsupported',
    message: (id) =>
      `${id}: verify.test is not a direct \`bun test\`, so it was not checked that a test exercises it`,
    fix: 'set verify.test to a direct `bun test` command',
  },
};

/** G4 result of the mutant of a rule: `survived`, `not-applied` and `not-found` fail, since the author can fix them; only `unsupported` (a verify.test that is not a direct `bun test`) warns, since the fix is project configuration. */
export function exerciseFindings(
  id: string,
  exercise: ReadonlyMap<string, MutantOutcome> | undefined,
  firstCase: TestCaseResult | undefined,
): { findings: Finding[]; warnings: Finding[] } {
  const outcome = exercise?.get(id);
  if (outcome === undefined || outcome === 'killed')
    return { findings: [], warnings: [] };
  const { fails, code, message, fix } = EXERCISE_PROBLEMS[outcome];
  const finding = {
    code,
    message: message(id),
    fix,
    source: firstCase ? at(firstCase) : null,
  };
  return fails
    ? { findings: [finding], warnings: [] }
    : { findings: [], warnings: [finding] };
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
    const exercised = exerciseFindings(id, input.exercise, cases[0]);
    g4.push(...exercised.findings);
    g4Warnings.push(...exercised.warnings);
    if (proposal.delta.modified.includes(id)) {
      for (const c of cases)
        g4Warnings.push({
          code: 'verify.rule-modified-review',
          message: `review: ${c.name} covers ${id}, which was modified`,
          fix: null,
          source: at(c),
        });
    }
  }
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
