/**
 * R05 (#379): what the client buys for each delivery. Offline, no model.
 * `bun run docs/research/2026-12-22-value-proof/r05/experiment.ts`
 */
import { strict as assert } from 'node:assert';
import {
  arm,
  candidate,
  claimsToday,
  cost,
  delivered,
  finished,
  guarded,
  loose,
  minimalClose,
  swapped,
  minimal,
  runs,
  today,
  withFloor,
  type Arm,
} from './rules';

const usd = (nano: number) => (nano / 1e9).toFixed(2);
const per = (nano: number, n: number) =>
  n ? (nano / 1e9 / n).toFixed(3) : '-';
const row = (name: string, value: unknown) =>
  console.log(`${name}: ${JSON.stringify(value)}`);

const PERFECT = arm([100, 100, 100, 100, 100], 1);
const perfect = (usdPerRun: number) =>
  arm([100, 100, 100, 100, 100], usdPerRun);

console.log('## 1. The cases of #385, through readValue (F $0.70, S $1 a run)');
const cases: [string, Arm, Arm][] = [
  ['T01', arm([0, 70, 70, 70, 70], 0.7), arm([70, 70, 70, 70, 70], 1)],
  ['T02', arm([92, 92, 100, 100, 100], 0.7), PERFECT],
  ['T03', arm([0, 0, 0, 0, 0], 0.7), arm([0, 0, 0, 0, 0], 1)],
  ['T07 both free', perfect(0), perfect(0)],
  ['T07 S free', perfect(0.7), perfect(0)],
];
for (const [name, f, s] of cases) {
  const { outcome, wins } = today(f, s);
  row(name, {
    today: outcome,
    wins,
    deliveries: `F ${delivered(f.flat())} S ${delivered(s.flat())}`,
    total: `F ${usd(cost(f.flat()))} S ${usd(cost(s.flat()))}`,
    perDelivery: `F ${per(cost(f.flat()), delivered(f.flat()))} S ${per(cost(s.flat()), delivered(s.flat()))}`,
  });
}
assert.equal(today(cases[0]![1], cases[0]![2]).outcome, 'worth-it');
assert.equal(today(cases[2]![1], cases[2]![2]).outcome, 'worth-it');

console.log('## 1b. A cost measured in part (today)');
const cutShort = (side: Arm): Arm => [
  side[0].map((r) => ({ ...r, cut: true })),
  side[1],
];
for (const [name, f, s] of [
  ['F partial', cutShort(perfect(0.7)), PERFECT],
  ['S partial', perfect(0.7), cutShort(PERFECT)],
] as const)
  row(name, today(f, s).outcome);

console.log('## 2. Per attempt, per final completion, per delivery');
// Two F runs are complete at the end but were not after the build (#385, T12).
const late: Arm = [
  runs([100, 100, 100, 100, 100], 0.7, [false, false]),
  runs([100, 100, 100, 100, 100], 0.7),
];
for (const [name, list] of [
  ['F', late.flat()],
  ['S', PERFECT.flat()],
] as const)
  row(name, {
    perAttempt: per(cost(list), list.length),
    perFinal: per(cost(list), finished(list)),
    perDelivery: per(cost(list), delivered(list)),
  });

console.log('## 3. The aggregate hides a project');
const masking: Arm = [perfect(0.2)[0], perfect(1.2)[1]];
for (const p of [0, 1])
  row(p ? 'beta' : 'alpha', {
    perDelivery: `F ${per(cost(masking[p]!), 5)} S ${per(cost(PERFECT[p]!), 5)}`,
  });
row('both', {
  perDelivery: `F ${per(cost(masking.flat()), 10)} S ${per(cost(PERFECT.flat()), 10)}`,
  today: today(masking, PERFECT).outcome,
  M: minimal(masking, PERFECT),
  C: candidate(masking, PERFECT),
  C4: withFloor(masking, PERFECT),
});

console.log('## 4. Where the rules part (true = a positive money claim)');
const three = runs([92, 92, 100, 100, 100], 0.7);
const five = runs([100, 100, 100, 100, 100], 0.7);
const parted: [string, Arm, Arm][] = [
  ...cases.map(([n, f, s]): [string, Arm, Arm] => [n, f, s]),
  [
    'T11: 3/5 and 5/5 in both arms',
    [three, five],
    [runs([92, 92, 100, 100, 100], 1), runs([100, 100, 100, 100, 100], 1)],
  ],
  [
    'one delivery fewer, 30% cheaper',
    arm([92, 100, 100, 100, 100], 0.7),
    [PERFECT[0], runs([92, 100, 100, 100, 100], 1)],
  ],
  [
    'F trades a near miss for a total collapse',
    arm([0, 100, 100, 100, 100], 0.7),
    arm([92, 100, 100, 100, 100], 1),
  ],
  [
    'F delivers 9/10, S 5/10, F at 90% of the cost',
    [runs([92, 100, 100, 100, 100], 0.9), runs([100, 100, 100, 100, 100], 0.9)],
    [runs([92, 92, 100, 100, 100], 1), runs([92, 92, 92, 100, 100], 1)],
  ],
  [
    'both unreliable: F 1/10, S 2/10, F at 30% of the cost',
    [runs([70, 70, 70, 70, 100], 0.3), runs([70, 70, 70, 70, 70], 0.3)],
    arm([70, 70, 70, 70, 100], 1),
  ],
  [
    'both unreliable, same deliveries: F 2/10, S 2/10, F at 30% of the cost',
    arm([70, 70, 70, 70, 100], 0.3),
    arm([70, 70, 70, 70, 100], 1),
  ],
  [
    'F 40 points worse in one project, deliveries 8 and 8',
    [five, runs([0, 0, 100, 100, 100], 0.7)],
    [runs([92, 92, 100, 100, 100], 1), runs([100, 100, 100, 100, 100], 1)],
  ],
  ['F delivers 10, S 0', perfect(0.7), arm([92, 92, 92, 92, 92], 1)],
  [
    'F delivers 2, S 10, F at 10% of the cost',
    arm([92, 92, 92, 92, 100], 0.1),
    PERFECT,
  ],
  [
    'S cut by time',
    perfect(0.7),
    [PERFECT[0].map((r) => ({ ...r, cut: true })), PERFECT[1]],
  ],
  [
    'F collapses twice, S never',
    arm([0, 100, 100, 100, 100], 0.7),
    arm([70, 70, 92, 100, 100], 1),
  ],
  ['T02 with F at 40% of the cost', arm([92, 92, 100, 100, 100], 0.4), PERFECT],
];
for (const [name, f, s] of parted)
  row(name, {
    deliveries: `F ${delivered(f.flat())} S ${delivered(s.flat())}`,
    today: claimsToday(f, s),
    M: minimal(f, s),
    ML: minimalClose(f, s),
    N: loose(f, s),
    D: swapped(f, s),
    G: guarded(f, s),
    C: candidate(f, s),
    C4: withFloor(f, s),
  });

console.log('## 4b. Raising only the cost of F, from zero');
for (const usdF of [0, 0.7])
  row(`F at $${usdF}, both perfect, S at $1`, {
    M: minimal(perfect(usdF), PERFECT),
    C: candidate(perfect(usdF), PERFECT),
    C4: withFloor(perfect(usdF), PERFECT),
  });

console.log('## 5. Every pair of five-run results from {0, 70, 92, 100}');
const LEVELS = [0, 70, 92, 100];
const multisets = (size: number, from = 0): number[][] =>
  size
    ? LEVELS.slice(from).flatMap((level, i) =>
        multisets(size - 1, from + i).map((rest) => [level, ...rest]),
      )
    : [[]];
const rules = {
  today: claimsToday,
  M: minimal,
  ML: minimalClose,
  N: loose,
  D: swapped,
  G: guarded,
  C: candidate,
  C4: withFloor,
};
const tally = Object.fromEntries(
  Object.keys(rules).map((name) => [
    name,
    {
      claims: 0,
      fDeliversNothing: 0,
      fDeliversFewer: 0,
      fDeliversUnderHalf: 0,
    },
  ]),
);
let pairs = 0;
const apart = { MnotC: 0, CnotM: 0, CnotC4: 0 };
// Both projects get the same five results; F costs 70% of S per run.
for (const fs of multisets(5))
  for (const ss of multisets(5)) {
    const f = arm(fs, 0.7);
    const s = arm(ss, 1);
    pairs++;
    const [m, c, c4] = [minimal(f, s), candidate(f, s), withFloor(f, s)];
    if (m && !c) apart.MnotC++;
    if (c && !m) apart.CnotM++;
    if (c && !c4) apart.CnotC4++;
    for (const [name, rule] of Object.entries(rules)) {
      if (!rule(f, s)) continue;
      const t = tally[name]!;
      t.claims++;
      const [nf, ns] = [delivered(f.flat()), delivered(s.flat())];
      if (nf === 0) t.fDeliversNothing++;
      if (nf < ns) t.fDeliversFewer++;
      if (nf < 5) t.fDeliversUnderHalf++;
    }
  }
row('pairs', pairs);
row('disagreements', apart);
for (const [name, t] of Object.entries(tally)) row(name, t);
assert.equal(tally.M!.fDeliversFewer, 0);
assert.equal(tally.C4!.fDeliversUnderHalf, 0);

console.log('## 6. When cost per delivery is the cost of retrying');
/** Expected spend and chance of success with at most `limit` independent attempts. */
function retry(
  p: number,
  costSuccess: number,
  costFailure: number,
  limit: number,
) {
  let spend = 0;
  let reached = 1;
  for (let k = 0; k < limit; k++) {
    spend += reached * (p * costSuccess + (1 - p) * costFailure);
    reached *= 1 - p;
  }
  const success = 1 - reached;
  return {
    success: +success.toFixed(3),
    spendPerDelivery: +(spend / success).toFixed(3),
  };
}
// Failures cost three times a success: cost and outcome are not independent.
const ratio = (0.6 * 1 + 0.4 * 3) / 0.6;
row('ratio C/N, p=0.6, success $1, failure $3', +ratio.toFixed(3));
for (const limit of [1, 3, 100])
  row(`independent, at most ${limit}`, retry(0.6, 1, 3, limit));
// The same 60%, but 4 tasks in 10 never succeed: the attempts of one task are not independent.
for (const limit of [1, 3, 100]) {
  const success = 0.6;
  const spend = 0.6 * 1 + 0.4 * 3 * limit;
  row(`dependent (same task always fails), at most ${limit}`, {
    success,
    spendPerDelivery: +(spend / success).toFixed(3),
  });
}

console.log('## 7. Chance of a complete system if rules failed independently');
for (const p of [0.9, 0.95, 0.98, 0.99])
  row(`each of 50 rules right with ${p}`, +(p ** 50).toFixed(3));
