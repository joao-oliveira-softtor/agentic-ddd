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

function dice(random: () => number) {
  const int = (n: number) => Math.floor(random() * n);
  return {
    int,
    pick: <T>(values: readonly T[]) => values[int(values.length)]!,
    chance: (p: number) => random() < p,
  };
}
type Dice = ReturnType<typeof dice>;

/**
 * Each project has its own lists; 30 rules make 10 points three rules, which no
 * float holds exactly.
 */
function drawProject(name: string, { pick }: Dice): Campaign['projects'][0] {
  const all = ids(pick([10, 20, 20, 30]));
  const changed = pick([0, 0, 0, 1, 2]);
  // rules that are in force only after the build
  const removed = pick([0, 0, 0, 3]);
  return {
    name,
    build: [...all, ...ids(removed).map((id) => `G${id}`)],
    end: [...all.slice(changed), ...ids(changed).map((id) => `N${id}`)],
  };
}

/** What a whole campaign has in common. */
function drawPlan({ pick, chance }: Dice) {
  // in tenths of the rules of a project
  const base = pick([0, 1, 2, 5, 8, 8.5, 9, 10]);
  const noise = pick([0, 0.5, 1, 3]);
  // many pairs are exactly 0.15 apart, which no float holds exactly
  const share: Record<Team, number> = {
    F: pick([0, 0.3, 0.45, 0.6, 1]),
    P: pick([0, 0.15, 0.3, 0.45, 0.85]),
    S: 0,
    H: 0,
  };
  return {
    base,
    noise,
    share,
    // S costs 1 a run, so these put F on both sides of 80% and of the same price
    price: pick([0, 0.01, 0.5, 0.7999, 0.8, 0.8001, 0.99, 1, 1.2]),
    oddCost: chance(0.1),
    cutRate: pick([0, 0, 0, 0.03]),
    findingRate: pick([0, 0, 0, 0.05]),
    incompleteRate: pick([0, 0, 0.05, 0.3]),
    missingRate: chance(0.15) ? 0.05 : 0,
    spreadOfShare: pick([0, 0, 0.05, 0.1]),
  };
}
type Plan = ReturnType<typeof drawPlan>;

/** Half the draws move one run of a team and give it back with another. */
function moved({ share, spreadOfShare }: Plan, team: Team, run: number) {
  const delta = run === 1 ? spreadOfShare : run === 2 ? -spreadOfShare : 0;
  const other = share[team] + delta;
  return other < 0 || other > 1 ? share[team] : Number(other.toFixed(2));
}

function drawRight(
  plan: Plan,
  size: number,
  extra: number,
  { int, pick, chance }: Dice,
) {
  const step = size / 10;
  const wobble = plan.noise * step * (int(3) - 1);
  const outlier = chance(0.08) ? pick([-size, size]) : 0;
  const right = Math.round(plan.base * step + extra + wobble + outlier);
  return Math.max(0, Math.min(size, right));
}

function drawCosts(plan: Plan, team: Team, { pick }: Dice) {
  if (!plan.oddCost) return [team === 'F' ? plan.price : 1, 0] as const;
  return [
    pick([0, 0.0000000004, 0.0000000006, 0.1, 0.2, 0.7, 0.8, 1]),
    pick([0, 0.1, 0.2, 0.7]),
  ] as const;
}

function drawRun(
  plan: Plan,
  { build, end }: Campaign['projects'][0],
  who: Pick<Run, 'project' | 'team' | 'run'>,
  extra: number,
  d: Dice,
): Run {
  const size = end.length;
  const right = drawRight(plan, size, extra, d);
  const [usd, second] = drawCosts(plan, who.team, d);
  return {
    ...who,
    build: d.chance(plan.incompleteRate) ? build.slice(1) : build,
    end: d.chance(0.5) ? end.slice(0, right) : end.slice(size - right, size),
    sessions: {
      build: { usd, inPart: d.chance(plan.cutRate) },
      change: { usd: second, inPart: d.chance(plan.cutRate) },
    },
    finding: d.chance(plan.findingRate),
    sonnetShare: moved(plan, who.team, who.run),
  };
}

function drawRuns(
  plan: Plan,
  project: 0 | 1,
  lists: Campaign['projects'][0],
  d: Dice,
): Run[] {
  const step = lists.end.length / 10;
  const gap = d.pick([-2, -1.1, -1, -0.5, 0, 0, 0.5, 1, 1, 1.1, 2, 4]);
  const extra: Record<Team, number> = {
    F: gap * step,
    P: 0,
    S: 0,
    H: -step,
  };
  const runs: Run[] = [];
  for (const team of TEAMS)
    for (let run = 1; run <= 5; run++) {
      if (d.chance(plan.missingRate)) continue;
      runs.push(drawRun(plan, lists, { project, team, run }, extra[team], d));
    }
  return runs;
}

export function draw(random: () => number): Campaign {
  const d = dice(random);
  const projects = [drawProject('alpha', d), drawProject('beta', d)];
  const plan = drawPlan(d);
  const runs = [
    ...drawRuns(plan, 0, projects[0]!, d),
    ...drawRuns(plan, 1, projects[1]!, d),
  ];
  const lost = Array.from({ length: d.pick([0, 0, 0, 1, 2, 3]) }, () => ({
    project: d.pick([0, 1] as const),
    team: d.pick(TEAMS),
    run: 1 + d.int(5),
    usd: d.pick([0, 0.3, 0.1]),
  }));
  return { projects, runs, lost };
}

/** The sessions of a run without the partial mark, or at the plain price. */
function simplerSessions({ team, sessions }: Run): Run['sessions'][] {
  const { build, change } = sessions;
  const plain = team === 'F' ? 0.5 : 1;
  const whole = {
    build: { ...build, inPart: false },
    change: { ...change, inPart: false },
  };
  const priced = {
    build: { ...build, usd: plain },
    change: { ...change, usd: 0 },
  };
  return [
    ...(build.inPart || change.inPart ? [whole] : []),
    ...(build.usd !== plain || change.usd !== 0 ? [priced] : []),
  ];
}

function simplerRuns(r: Run, project: Campaign['projects'][0]): Run[] {
  // the same score as the other runs of the block, or a round one
  const half = project.end.slice(0, project.end.length / 2);
  const changes: [boolean, Partial<Run>][] = [
    [r.finding, { finding: false }],
    [r.build.length < project.build.length, { build: project.build }],
    [!!r.sonnetShare, { sonnetShare: 0 }],
    [r.end.join() !== half.join(), { end: half }],
  ];
  return [
    ...changes.flatMap(([applies, change]) =>
      applies ? [{ ...r, ...change }] : [],
    ),
    ...simplerSessions(r).map((sessions) => ({ ...r, sessions })),
  ];
}

/** Each way to make a campaign one step simpler. */
function simpler(c: Campaign): Campaign[] {
  return [
    ...c.lost.map((_, i) => ({ ...c, lost: c.lost.toSpliced(i, 1) })),
    ...c.runs.flatMap((r, i) =>
      simplerRuns(r, c.projects[r.project]!).map((run) => ({
        ...c,
        runs: c.runs.with(i, run),
      })),
    ),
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
