// Campaigns drawn near the limits of the rule, with a seed, and their reduction
// to a smaller one that still shows the same difference (#385).
import { ids } from './value-campaigns';
import { TEAMS, type Campaign, type Run, type Team } from './value-oracle';

/** mulberry32: the same seed draws the same campaigns. */
export function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function draw(random: () => number): Campaign {
  const int = (n: number) => Math.floor(random() * n);
  const pick = <T>(values: readonly T[]) => values[int(values.length)]!;
  const chance = (p: number) => random() < p;

  // 30 rules make 10 points three rules, which no float holds exactly
  const size = pick([10, 20, 20, 30]);
  const all = ids(size);
  const changed = pick([0, 0, 0, 1, 2]);
  const projects = ['alpha', 'beta'].map((name) => ({
    name,
    build: all,
    end: [...all.slice(changed), ...ids(changed).map((id) => `N${id}`)],
  }));
  const step = size / 10;
  const base = pick([0, 1, 2, 5, 8, 8.5, 9, 10]) * step;
  const gap = () => pick([-2, -1.1, -1, -0.5, 0, 0, 0.5, 1, 1, 1.1, 2, 4]);
  const noise = pick([0, 0.5, 1, 3]);
  // many pairs are exactly 0.15 apart, which no float holds exactly
  const share: Record<Team, number> = {
    F: pick([0, 0.3, 0.45, 0.6, 1]),
    P: pick([0, 0.15, 0.3, 0.45, 0.85]),
    S: 0,
    H: 0,
  };
  // S costs 1 a run, so these put F on both sides of 80% and of the same price
  const price = pick([0, 0.01, 0.5, 0.7999, 0.8, 0.8001, 0.99, 1, 1.2]);
  const oddCost = chance(0.1);
  const cutRate = pick([0, 0, 0, 0.03]);
  const findingRate = pick([0, 0, 0, 0.05]);
  const incompleteRate = pick([0, 0, 0.05, 0.3]);
  const missingRate = chance(0.15) ? 0.05 : 0;

  const spreadOfShare = pick([0, 0, 0.05, 0.1]);
  const moved = (value: number, run: number) => {
    const delta = run === 1 ? spreadOfShare : run === 2 ? -spreadOfShare : 0;
    const other = value + delta;
    return other < 0 || other > 1 ? value : Number(other.toFixed(2));
  };
  const runs: Run[] = [];
  for (const project of [0, 1] as const) {
    const shift = gap() * step;
    for (const team of TEAMS) {
      const extra = team === 'F' ? shift : team === 'H' ? -step : 0;
      for (let run = 1; run <= 5; run++) {
        if (chance(missingRate)) continue;
        const wobble = noise * step * (int(3) - 1);
        const outlier = chance(0.08) ? pick([-size, size]) : 0;
        const right = Math.max(
          0,
          Math.min(size, Math.round(base + extra + wobble + outlier)),
        );
        const end = projects[project]!.end;
        const usd = oddCost
          ? pick([0, 0.0000000004, 0.0000000006, 0.1, 0.2, 0.7, 0.8, 1])
          : team === 'F'
            ? price
            : 1;
        const second = oddCost ? pick([0, 0.1, 0.2, 0.7]) : 0;
        runs.push({
          project,
          team,
          run,
          build: chance(incompleteRate) ? all.slice(1) : all,
          end: chance(0.5)
            ? end.slice(0, right)
            : end.slice(size - right, size),
          sessions: {
            build: { usd, inPart: chance(cutRate) },
            change: { usd: second, inPart: chance(cutRate) },
          },
          finding: chance(findingRate),
          // half the draws move one run and give it back with another
          sonnetShare: moved(share[team], run),
        });
      }
    }
  }
  const lost = Array.from({ length: pick([0, 0, 0, 1, 2, 3]) }, () => ({
    project: pick([0, 1] as const),
    team: pick(TEAMS),
    run: 1 + int(5),
    usd: pick([0, 0.3, 0.1]),
  }));
  return { projects, runs, lost };
}

/** Each way to make a campaign one step simpler. */
function simpler(c: Campaign): Campaign[] {
  const run = (i: number, change: Partial<Run>): Campaign => ({
    ...c,
    runs: c.runs.map((r, j) => (i === j ? { ...r, ...change } : r)),
  });
  const usd = (team: Team) => (team === 'F' ? 0.5 : 1);
  return [
    ...c.lost.map((_, i) => ({ ...c, lost: c.lost.toSpliced(i, 1) })),
    ...c.runs.flatMap((r, i) => {
      const { build, end } = c.projects[r.project]!;
      const { sessions } = r;
      const changes: Partial<Run>[] = [];
      if (r.finding) changes.push({ finding: false });
      if (r.build.length < build.length) changes.push({ build });
      if (sessions.build.inPart || sessions.change.inPart)
        changes.push({
          sessions: {
            build: { ...sessions.build, inPart: false },
            change: { ...sessions.change, inPart: false },
          },
        });
      if (sessions.build.usd !== usd(r.team) || sessions.change.usd !== 0)
        changes.push({
          sessions: {
            build: { ...sessions.build, usd: usd(r.team) },
            change: { ...sessions.change, usd: 0 },
          },
        });
      if (r.sonnetShare) changes.push({ sonnetShare: 0 });
      // the same score as the other runs of the block, or a round one
      const half = end.slice(0, end.length / 2);
      if (r.end.join() !== half.join()) changes.push({ end: half });
      return changes.map((change) => run(i, change));
    }),
  ];
}

/** The smallest campaign found, step by step, that `still` accepts. */
export function shrink(c: Campaign, still: (c: Campaign) => boolean): Campaign {
  for (;;) {
    const next = simpler(c).find(still);
    if (!next) return c;
    c = next;
  }
}
