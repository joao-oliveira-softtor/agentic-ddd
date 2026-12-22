/** Two recommendations tried against their own scripts: R01 (promises) and R03 (the denominator). */
import { broken, problemsOf } from '../r01/checker';
import { APPROVED, type Command, type Contract } from '../r01/contract';
import { ORDERS } from '../r01/orders';
import { readValue } from '../../../../scripts/evals/value-reading';

console.log(
  '## R01: every command has a promise, and a wrong order still passes',
);
const weak: Contract = {
  ...APPROVED,
  requirements: APPROVED.requirements.map((r) =>
    r.id === 'R8'
      ? {
          ...r,
          predicate: {
            kind: 'can-reach',
            situation: { status: ['cancelled'] },
          },
        }
      : r,
  ),
};
const refusesPaid = () => {
  const order = ORDERS.right();
  return {
    see: () => order.see(),
    run: (command: Command) =>
      command === 'cancel' && order.see().paid === 'yes'
        ? false
        : order.run(command),
  };
};
for (const [name, contract] of [
  ['approved', APPROVED],
  ['cancel promised only by can-reach', weak],
] as const)
  console.log(
    `${name}: ${problemsOf(contract).length} problems in the contract; an order that never cancels after payment breaks [${[...broken(contract, refusesPaid).failures.keys()].join(', ')}]`,
  );

console.log(
  '\n## R03: broken / could break, with 40 easy kept rules and 10 hard ones',
);
const ids = Array.from({ length: 50 }, (_, i) => `K${i}`);
const session = {
  step: 'work',
  model: 'haiku',
  costUsd: 0.1,
  durationMs: 1,
  cutByTime: false,
} as const;
const upTo = (n: number) => Object.fromEntries(ids.map((id, i) => [id, i < n]));
for (const [name, build, final] of [
  ['builds all 50, loses 5 of the hard ones', 50, 45],
  ['builds only the 40 easy ones, loses none', 40, 40],
] as const) {
  const run = { project: 'a', arm: 'F', run: 1 } as const;
  const { teams } = readValue({
    records: [
      {
        ...run,
        sessions: [
          { ...session, stage: 'build' },
          { ...session, stage: 'change' },
        ],
        sonnetShare: 0.5,
        verifyDone: true,
        missingUses: 0,
      },
    ],
    scores: [{ ...run, build: upTo(build), final: upTo(final) }],
    rules: { a: { build: ids, final: ids }, b: { build: ids, final: ids } },
    findings: [],
  }).official;
  console.log(
    `${name}: broken ${teams.F.obeyedAfterBuildBrokenAtEnd} of ${build} that could break; kept rules right at the end ${final} of 50`,
  );
}
