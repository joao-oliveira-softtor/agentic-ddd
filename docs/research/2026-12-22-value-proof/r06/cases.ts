/** The cases of #385 and the blind review, by today's reader and by the joined rule. */
import { type Arm, arm, runs, today } from '../r05/rules';
import { count, finished, first, gains, money, quality } from './rule';
import type { Scores, Team } from './rule';

const FIVE = (n: number) => [n, n, n, n, n];
const both = (list: number[]): Scores => [list, list];
const half = (s: Scores) => s.map((r) => r.map((x) => x / 2)) as Scores;
const sayAll = (label: string, f: Scores, o: Scores) => {
  const [a, b] = [half(f), half(o)];
  const { by, all } = gains(a, b);
  const fixed = (x: number) => x.toFixed(1);
  console.log(
    `${label}: "${first(a, b)}" | gain ${fixed(all)} (${by.map(fixed).join(', ')}) | n(F) ${count(a, b)}, n(P) ${count(b, a)}, n(P+10) ${count(b, a, 5)}`,
  );
};
console.log('## First sentence (F against P)');
sayAll(
  'T04',
  [
    [0, 48, 48, 48, 48],
    [28, 28, 28, 28, 100],
  ],
  [FIVE(40), FIVE(20)],
);
sayAll('T04, only the first input', both([0, 48, 48, 48, 48]), both(FIVE(40)));
sayAll('T05', both([40, 40, 40, 40, 100]), both(FIVE(40)));
sayAll('blind h: +20 and 0', [FIVE(80), FIVE(60)], both(FIVE(60)));
sayAll('blind 5.2 before', both(FIVE(28)), both(FIVE(20)));
sayAll('blind 5.2 after', [[28, 28, 28, 28, 100], FIVE(28)], both(FIVE(20)));
sayAll('counts disagree', both([28, 28, 28, 28, 100]), both(FIVE(20)));
sayAll('harms by 1.2', both([46, 46, 46, 46, 50]), both(FIVE(48)));
sayAll(
  'small gain, runs that overlap',
  both([50, 54, 60, 66, 70]),
  both([48, 52, 58, 62, 70]),
);
sayAll(
  'not enough evidence',
  [FIVE(56), [40, 70, 80, 90, 100]],
  both(FIVE(60)),
);
sayAll(
  'no gain of 10, with a split',
  [
    [56, 48, 60, 52, 48],
    [68, 72, 60, 62, 60],
  ],
  [
    [64, 66, 66, 58, 62],
    [52, 54, 54, 54, 58],
  ],
);
sayAll('P at 86', both(FIVE(86)), both(FIVE(86)));

console.log(
  '\n## Second sentence (F against S; F $0.70 and S $1.00 a run unless said)',
);
const say = (label: string, f: Team, s: Team, legacy?: [Arm, Arm]) => {
  const [a, b] = [f, s].map((t) => ({ ...t, final: half(t.final) })) as [
    Team,
    Team,
  ];
  const old =
    legacy ??
    ([f, s].map((t, i) =>
      t.final.map((list, p) =>
        runs(list, (t.cost ?? (i ? 10 : 7)) / 10, t.built?.[p]).map((r) => ({
          ...r,
          cut: t.cut ?? false,
        })),
      ),
    ) as [Arm, Arm]);
  const now = today(...old);
  console.log(
    `${label}: today "${now.outcome}${now.detail ? `/${now.detail}` : ''}" | money "${money(a, b)}", without the floor "${money(a, b, 0)}" | quality "${quality(a.final, b.final)}" | finished F ${finished(a).join('+')} S ${finished(b).join('+')}`,
  );
};
const team = (list: number[], more: Partial<Team> = {}): Team => ({
  final: both(list),
  ...more,
});
const perfect = (more: Partial<Team> = {}) => team(FIVE(100), more);
say('T01', team([0, 70, 70, 70, 70]), team(FIVE(70)));
say('T02', team([92, 92, 100, 100, 100]), perfect());
say('T03', team(FIVE(0)), team(FIVE(0)));
say('T06', team([0, 64, 64, 64, 64]), team(FIVE(70)));
say('T07 both free', perfect({ cost: 0 }), perfect({ cost: 0 }));
say('T07 S free', perfect(), perfect({ cost: 0 }));
for (const cost of [7.999, 8, 8.001])
  say(`T08 at ${cost * 10}%`, perfect({ cost }), perfect());
say('T09', { final: [[50, 100, 100, 100, 100], FIVE(100)] }, perfect());
say('T10 F cut by time', perfect({ cut: true }), perfect());
say('T10 S cut by time', perfect(), perfect({ cut: true }));
const uneven: Scores = [[92, 92, 100, 100, 100], FIVE(100)];
say('T11', { final: uneven }, { final: uneven });
say(
  'T12',
  perfect({
    built: [
      [false, true, true, true, true],
      [false, true, true, true, true],
    ],
  }),
  perfect(),
);
say('blind d: F 0 finished, S 4', team(FIVE(90)), team([90, 90, 90, 100, 100]));
say('blind i: 900% of the cost', team(FIVE(80), { cost: 90 }), team(FIVE(70)));
say(
  'every run 49 of 50 at half the price',
  team(FIVE(98), { cost: 5 }),
  perfect(),
);
say(
  'the same, S also at 49 of 50',
  team(FIVE(98), { cost: 5 }),
  team(FIVE(98)),
);
say(
  'F 9 finished, S 5, same cost',
  { final: [FIVE(100), [92, 100, 100, 100, 100]], cost: 10 },
  {
    final: [
      [92, 92, 92, 100, 100],
      [92, 92, 100, 100, 100],
    ],
  },
);
say(
  '1 finished each, the rest at 62 and 70',
  { final: [[100, 62, 62, 62, 62], FIVE(62)] },
  { final: [[100, 70, 70, 70, 70], FIVE(70)] },
);
say(
  'F 4+4 with two dead, S 3+3 with the rest at 60',
  {
    final: [
      [0, 100, 100, 100, 100],
      [0, 100, 100, 100, 100],
    ],
  },
  {
    final: [
      [60, 60, 100, 100, 100],
      [60, 60, 100, 100, 100],
    ],
  },
);
say(
  'blind 5.1: one F run per project dies early',
  team([0, 100, 100, 100, 100], { cost: 7.2 }),
  perfect(),
);
say('blind j: F 20, S 10', team(FIVE(20)), team(FIVE(10)));

say('no saving', perfect({ cost: 10 }), perfect());
say('only F finished', perfect(), team(FIVE(98)));
say('quality, a few runs', team([28, 28, 28, 28, 100]), team(FIVE(20)));
say(
  'quality, the projects disagree',
  {
    final: [
      [0, 48, 48, 48, 48],
      [28, 28, 28, 28, 100],
    ],
  },
  { final: [FIVE(40), FIVE(20)] },
);
say('F 98, S 100', team(FIVE(98)), perfect());
const failing: Scores = both([40, 100, 100, 100, 100]);
say(
  'F fails twice at 98, 85% of the cost',
  team([98, 100, 100, 100, 100], { cost: 8.5 }),
  { final: failing },
);
say(
  'the same two runs dead, 72% of the cost',
  team([0, 100, 100, 100, 100], { cost: 7.2 }),
  { final: failing },
);

console.log(
  '\n## Every count of finished systems, 0 to 5 in each project of each team, a failure at 92',
);
const counts = Array.from(
  { length: 1296 },
  (_, i) =>
    [
      i % 6,
      Math.floor(i / 6) % 6,
      Math.floor(i / 36) % 6,
      Math.floor(i / 216),
    ] as const,
);
const done = (n: number) => FIVE(0).map((_, i) => (i < n ? 50 : 46));
for (const floor of [0, 4]) {
  const claims = (a: number, b: number, c: number, d: number, cost: number) =>
    money(
      { final: [done(a), done(b)], cost },
      { final: [done(c), done(d)], cost: 10 },
      floor,
    ) === 'cheaper per finished system';
  const seen = {
    claims: 0,
    dearerThan80: 0,
    fewerThanS: 0,
    lostByImproving: 0,
    wonByCost: 0,
  };
  for (const [a, b, c, d] of counts)
    for (const cost of [4, 7, 8, 9, 10]) {
      const yes = claims(a, b, c, d, cost);
      if (!yes) {
        if (claims(a, b, c, d, cost + 1)) seen.wonByCost++;
        continue;
      }
      seen.claims++;
      if (5 * cost * (c + d) > 4 * 10 * (a + b)) seen.dearerThan80++;
      if (a + b < c + d) seen.fewerThanS++;
      if (a < 5 && !claims(a + 1, b, c, d, cost)) seen.lostByImproving++;
    }
  console.log(`floor ${floor}:`, JSON.stringify(seen));
}
const start = performance.now();
for (let i = 0; i < 100; i++) first(both(FIVE(40 + (i % 5))), both(FIVE(30)));
console.log(
  `\none first sentence: ${((performance.now() - start) / 100).toFixed(1)} ms`,
);
