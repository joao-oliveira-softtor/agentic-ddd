/**
 * How often each answer about F and S comes out (#381). Invented noise, as in R04 and R06: normal, in steps of
 * one rule in 50, kept between 0 and 100%. Both stages are drawn alike and apart.
 *   bun docs/superpowers/validation/2026-12-22-value-measurement/how-often.ts [campaigns]
 */
import {
  money,
  quality,
  type Scores,
} from '../../../research/2026-12-22-value-proof/r06/rule';

const CAMPAIGNS = Number(process.argv[2] ?? 5_000);
let seed = 381;
const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const normal = () =>
  Math.sqrt(-2 * Math.log(random())) * Math.cos(2 * Math.PI * random());
const five = (mean: number, swing: number) =>
  Array.from({ length: 5 }, () =>
    Math.min(50, Math.max(0, Math.round((mean + swing * normal()) / 2))),
  );
const stage = (mean: number, swing: number): Scores => [
  five(mean, swing),
  five(mean, swing),
];
const team = (mean: number, swing: number, cost: number) => {
  const [one, two] = stage(mean, swing);
  const built: [boolean[], boolean[]] = [
    one.map((x) => x === 50),
    two.map((x) => x === 50),
  ];
  return { final: stage(mean, swing), built, cost };
};
for (const [f, s, swing, share] of [
  [60, 60, 12, 70],
  [60, 80, 12, 70],
  [70, 60, 12, 70],
  [80, 80, 12, 70],
  [90, 90, 12, 70],
  [95, 95, 6, 70],
  [99, 99, 3, 70],
  [99, 99, 3, 100],
] as const) {
  const seen: Record<string, number> = {};
  for (let i = 0; i < CAMPAIGNS; i++) {
    const [own, other] = [team(f, swing, share), team(s, swing, 100)];
    for (const answer of [
      quality(own.final, other.final),
      money(own, other),
    ] as string[])
      seen[answer] = (seen[answer] ?? 0) + 1;
  }
  const said = Object.entries(seen)
    .sort(([, a], [, b]) => b - a)
    .map(([a, n]) => `${a} ${((100 * n) / CAMPAIGNS).toFixed(1)}`);
  console.log(
    `F ${f}, S ${s}, swing ${swing}, F at ${share}%: ${said.join('; ')}`,
  );
}
