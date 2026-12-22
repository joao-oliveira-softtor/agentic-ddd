/**
 * Small claims about the framework, each decided on the real functions of `src/compiler`: a full
 * enumeration of small cases, or one counterexample. Nothing here changes the framework.
 */
import {
  parseProposal,
  type Proposal,
} from '../../../../src/compiler/changes/proposal';
import { EMPTY_IR } from '../../../../src/compiler/diff';
import { evaluateStatus, waves } from '../../../../src/compiler/state';
import {
  evaluateGates,
  exerciseWarning,
} from '../../../../src/compiler/verify/gates';
import type { MutantOutcome } from '../../../../src/compiler/verify/exercise';
import type { TestCaseResult } from '../../../../src/compiler/verify/test-run';
import type { IR, IREntity } from '../../../../src/contracts/ir';

let failures = 0;
const claim = (name: string, ok: boolean, text: string) => {
  if (!ok) failures++;
  console.log(`${ok ? 'as expected' : 'UNEXPECTED'}: ${name}: ${text}`);
};

const entity = (
  name: string,
  contains: string[] = [],
  text?: string,
): IREntity => ({
  id: `entity:${name}`,
  name,
  module: 'demo',
  description: name,
  states: [],
  methods: [],
  invariants:
    text === undefined
      ? []
      : [{ id: `invariant:${name}/limit`, text, on: null, source: 'a.ts:1' }],
  ...(contains.length ? { contains } : {}),
  source: 'a.ts:1',
});
const irOf = (...entities: IREntity[]): IR => ({
  ...EMPTY_IR,
  modules: [{ name: 'demo', path: 'demo' }],
  entities,
});
const passing = (...covers: string[]): TestCaseResult => ({
  name: 'a test',
  file: 'a.test.ts',
  line: 1,
  covers,
  status: 'passed',
});
const statusOf = (
  ir: IR,
  done: readonly string[],
  cases: TestCaseResult[],
  proposals: Proposal[] = [],
) =>
  evaluateStatus({
    ir,
    implemented: new Map(ir.entities.map((e) => [e.id, done.includes(e.id)])),
    proposals,
    evidence: { cases, exitCode: 0 },
    mode: 'dynamic',
  });

// S1. An item is done only with everything below it done; the waves list each pending item once, after
// what it depends on. Every graph of 4 items with no cycle (`contains` between entities), with every set of
// finished items.
const NAMES = ['A', 'B', 'C', 'D'];
const EDGES = NAMES.flatMap((_, i) =>
  NAMES.flatMap((_, j) => (i === j ? [] : [[i, j] as const])),
);
const belowOf = (edges: number) =>
  NAMES.map((_, i) =>
    EDGES.filter(([a], e) => a === i && (edges >> e) & 1).map(([, b]) => b),
  );
/** Takes away, again and again, the items with nothing left below: a cycle never empties. */
const hasNoCycle = (below: number[][]) => {
  let left = [0, 1, 2, 3];
  for (let n = 0; n < 4; n++)
    left = left.filter((i) => below[i]!.some((b) => left.includes(b)));
  return left.length === 0;
};
const GRAPHS = Array.from({ length: 2 ** EDGES.length }, (_, e) =>
  belowOf(e),
).filter(hasNoCycle);
let graphs = 0;
let wrong = 0;
for (const below of GRAPHS)
  for (let finished = 0; finished < 16; finished++) {
    const ir = irOf(
      ...NAMES.map((n, i) =>
        entity(
          n,
          below[i]!.map((b) => `entity:${NAMES[b]}`),
        ),
      ),
    );
    const isFinished = (i: number) => ((finished >> i) & 1) === 1;
    const allDone = (i: number): boolean =>
      isFinished(i) && below[i]!.every(allDone);
    const report = statusOf(
      ir,
      NAMES.filter((_, i) => isFinished(i)).map((n) => `entity:${n}`),
      [],
    );
    const at = new Map(
      waves(report).waves.flatMap((w, n) => w.map((id) => [id, n] as const)),
    );
    const listed = waves(report).waves.flat();
    graphs++;
    const ok = NAMES.every((n, i) => {
      const done =
        report.items.find((x) => x.id === `entity:${n}`)!.state === 'done';
      return (
        done === allDone(i) &&
        listed.filter((id) => id === `entity:${n}`).length === (done ? 0 : 1) &&
        (done ||
          below[i]!.every(
            (b) =>
              allDone(b) ||
              at.get(`entity:${NAMES[b]}`)! < at.get(`entity:${n}`)!,
          ))
      );
    });
    if (!ok) wrong++;
  }
claim(
  'S1 done and waves follow the graph',
  wrong === 0,
  `${GRAPHS.length} graphs, ${graphs} projects, ${wrong} wrong`,
);

// S2. "done has a passing test behind it" is false for an item with nothing to cover.
const bare = statusOf(irOf(entity('Bare')), ['entity:Bare'], []);
claim(
  'S2 done with no test at all',
  bare.items[0]!.state === 'done',
  `entity:Bare is "${bare.items[0]!.state}" with 0 tests`,
);

/** A change to the rule of S3 and S4, still open. */
const { proposal } = parseProposal(
  `---
id: "0001"
title: Limit
status: proposed
origin: proposal-first
delta:
  added: [invariant:Loan/limit]
acceptance:
  - id: limit
    covers: [invariant:Loan/limit]
    given: a member with 3 loans
    when: a loan is asked
    then: it is refused
---
## Motivo
Limit.
`,
  '0001-limit',
  'changes/0001-limit/proposal.md',
  false,
);

// S3. "done speaks of the current rule" is false: the text of a rule changes, the ID and the test stay.
const withRule = (text: string) =>
  statusOf(
    irOf(entity('Loan', [], text)),
    ['entity:Loan'],
    [passing('invariant:Loan/limit')],
  ).items[0]!;
const open = statusOf(
  irOf(entity('Loan', [], 'At most 5 loans.')),
  ['entity:Loan'],
  [passing('invariant:Loan/limit')],
  [proposal!],
).items[0]!;
const [three, five] = [
  withRule('At most 3 loans.'),
  withRule('At most 5 loans.'),
];
claim(
  'S3 a rewritten rule stays done',
  three.state === 'done' &&
    five.state === 'done' &&
    open.state === 'implemented' &&
    three.specHash !== five.specHash,
  `"${three.state}" before and "${five.state}" after, although the hash of the specification changed; while an open proposal covers it: "${open.state}"`,
);

// S4. "verify done means the rule is checked" is false (#274): every covering test still passes with the
// body of the rule removed (here that result is given, not measured), and the status is done, with a warning.
const report = evaluateGates({
  proposal: proposal!,
  lock: null,
  diff: [
    {
      id: 'invariant:Loan/limit',
      kind: 'added',
      classification: 'behavioral',
      module: 'demo',
    },
  ],
  checkOk: true,
  checkProblems: [],
  tests: {
    cases: [passing('invariant:Loan/limit', 'criterion:0001/limit')],
    exitCode: 0,
  },
  commands: [],
  knownIds: new Set(['invariant:Loan/limit', 'criterion:0001/limit']),
  exercise: new Map([['invariant:Loan/limit', 'survived']]),
});
claim(
  'S4 verify done with a test that checks nothing',
  report.status === 'done',
  `"${report.status}", with warnings ${report.gates.flatMap((g) => g.warnings.map((w) => w.code)).join(', ')}`,
);

// S5. A rule is silent only when removing its body made a covering test fail, or its kind is listed as out
// of reach: every outcome there is. The type makes the list complete: a missing outcome does not compile.
const OUTCOMES = Object.keys({
  killed: 0,
  survived: 0,
  'not-applied': 0,
  'not-found': 0,
  unsupported: 0,
  'not-narrowed': 0,
  'out-of-reach': 0,
  timeout: 0,
  crashed: 0,
  inconclusive: 0,
  budget: 0,
  'base-failed': 0,
  error: 0,
} satisfies Record<MutantOutcome, 0>) as MutantOutcome[];
const silent = OUTCOMES.filter(
  (o) =>
    exerciseWarning(
      'invariant:A/b',
      new Map([['invariant:A/b', o]]),
      undefined,
    ) === null,
);
claim(
  'S5 silence comes only from a failed test',
  silent.join() === 'killed,out-of-reach',
  `silent for ${silent.join(' and ')} of ${OUTCOMES.length} outcomes`,
);

// S6. "the same rule has the same hash" is false: start states in another order mean the same.
const hashOf = (from: string[]) =>
  statusOf(
    irOf({
      ...entity('Loan'),
      states: ['open', 'late', 'closed'],
      methods: [
        {
          id: 'method:Loan.close',
          name: 'close',
          static: false,
          description: 'Closes it.',
          transition: { from, to: 'closed' },
          emits: [],
          source: 'a.ts:1',
        },
      ],
    }),
    [],
    [],
  ).items.find((i) => i.id === 'method:Loan.close')!.specHash;
claim(
  'S6 the order of the start states changes the hash',
  hashOf(['open', 'late']) !== hashOf(['late', 'open']),
  'two hashes for one meaning',
);
process.exit(failures ? 1 : 0);
