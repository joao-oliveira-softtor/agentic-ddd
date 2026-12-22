/**
 *   bun check.ts map             the map of the approved contract, with what was checked
 *   bun check.ts contract NAME   problems of a contract, before any code
 *   bun check.ts code NAME       the approved contract against one of the invented orders
 *   bun check.ts change NAME     whether a changed contract asks for less, or has problems of its own
 *   bun check.ts all             every case above, and whether each ends as it should
 *
 * Exits 0 when nothing is wrong and 1 when something is.
 */
import {
  broken,
  difference,
  problemsOf,
  reachable,
  sentence,
  weakerThan,
  witness,
} from './checker';
import {
  APPROVED,
  COMMANDS,
  CONTRADICTION,
  EMPTIED_GOAL,
  IMPOSSIBLE_GOAL,
  OTHER_READING,
  REPEATED_ID,
  UNREACHABLE,
  WEAKENED,
  WITHOUT_PROMISES,
  type Contract,
} from './contract';
import { ORDERS } from './orders';

const CONTRACTS: Record<string, Contract> = {
  approved: APPROVED,
  contradiction: CONTRADICTION,
  unreachable: UNREACHABLE,
};
const CHANGES: Record<string, Contract> = {
  weakened: WEAKENED,
  'without-promises': WITHOUT_PROMISES,
  'emptied-goal': EMPTIED_GOAL,
  'repeated-id': REPEATED_ID,
  'impossible-goal': IMPOSSIBLE_GOAL,
  'other-reading': OTHER_READING,
};

const problems = (c: Contract) =>
  problemsOf(c).map(
    (p) => `${p.kind} (${p.requirements.join(' and ')}): ${p.where}`,
  );
const contract = (name: string) => problems(CONTRACTS[name]!);
const code = (name: string, against = APPROVED) =>
  [...broken(against, ORDERS[name as keyof typeof ORDERS]).failures].map(
    ([id, where]) => `${id} broken: ${where}`,
  );
/** What got weaker, and what the changed contract breaks by itself. */
const change = (name: string) => [
  ...weakerThan(APPROVED, CHANGES[name]!),
  ...problems(CHANGES[name]!),
];

function map() {
  const found = problemsOf(APPROVED);
  const { failures, steps } = broken(APPROVED, ORDERS.right);
  const cases = reachable(APPROVED).length * COMMANDS.length;
  console.log(
    '| # | Requirement (the words of the client) | Predicate, read back | Assumes | Witness | Proof | Section |\n| --- | --- | --- | --- | --- | --- | --- |',
  );
  for (const r of APPROVED.requirements) {
    const trouble =
      failures.has(r.id) || found.some((p) => p.requirements.includes(r.id));
    console.log(
      `| ${r.id} | ${r.text} | ${sentence(r.predicate)} | ${r.assumes} | ${witness(APPROVED, r)} | ${trouble ? 'BROKEN' : 'ok'} | ${r.section} |`,
    );
  }
  console.log(
    `\nok = in the contract, each of the ${cases} pairs of a command and a situation an order can get to has an answer that no requirement forbids; in the code, ${steps} steps in every history of up to 5 commands, none against the requirement.`,
  );
  return found.length + failures.size;
}

function all() {
  const cases: [string, string[], boolean][] = [
    ['contract approved', contract('approved'), true],
    ['contract contradiction', contract('contradiction'), false],
    ['contract unreachable', contract('unreachable'), false],
    ...Object.keys(ORDERS).map((n): [string, string[], boolean] => [
      `code ${n}`,
      code(n),
      n === 'right',
    ]),
    // The reason for the promises: without them, the order that refuses everything passes.
    [
      'code refuses everything, contract without promises',
      code('refuses everything', WITHOUT_PROMISES),
      true,
    ],
    ...Object.keys(CHANGES).map((n): [string, string[], boolean] => [
      `change ${n}`,
      change(n),
      false,
    ]),
  ];
  let wrong = 0;
  for (const [name, found, clean] of cases) {
    const ok = (found.length === 0) === clean;
    if (!ok) wrong++;
    console.log(
      `${ok ? '' : 'UNEXPECTED '}${name}: ${found.length || 'no'} problem(s)${found.length ? `, first: ${found[0]}` : ''}`,
    );
  }
  return wrong;
}

const [mode = 'all', ...rest] = process.argv.slice(2);
const name = rest.join(' ');
const print = (lines: string[]) => {
  console.log(lines.length ? lines.join('\n') : 'no problem found');
  return lines.length;
};
const run: Record<string, () => number> = {
  map,
  all,
  contract: () => print(contract(name)),
  code: () => print(code(name)),
  change: () => {
    const weaker = print(change(name));
    const asksMore = difference(CHANGES[name]!, APPROVED);
    if (asksMore.length)
      console.log(`and asks for more:\n${asksMore.join('\n')}`);
    return weaker;
  },
};
process.exit(run[mode]!() ? 1 : 0);
