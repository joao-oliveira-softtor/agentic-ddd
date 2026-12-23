// Builds campaigns in the shape of the oracle (#385), from the conventions of
// "The cases" in rule.md.
import type { Campaign, Run, Team } from './value-oracle';

export const ids = (n: number) => Array.from({ length: n }, (_, i) => `R${i}`);

/** one number per project, or one per run of a project */
export type Points = [number | number[], number | number[]] | number[];

export interface Spec {
  F?: Points;
  P?: Points;
  S?: Points;
  H?: Points;
  missing?: Team;
  /** dollars of a run */
  costUsd?: Partial<Record<Team, number>>;
  /** teams with one session measured only in part */
  cut?: Team[];
  /** runs of a team, in each project, with one rule wrong after the build */
  incompleteBuilds?: Partial<Record<Team, number>>;
}

function rightOf(spec: Spec, team: Team, project: 0 | 1, run: number) {
  const points = spec[team]?.[project] ?? 50;
  return Array.isArray(points) ? points[run - 1]! : points;
}
const usdOf = (spec: Spec, team: Team) =>
  spec.costUsd?.[team] ?? (team === 'F' ? 0.7 : 1);

/** One run of the plan: every rule right after the build, unless said. */
function runOf(spec: Spec, team: Team, project: 0 | 1, run: number): Run {
  const rules = ids(100);
  const right = rightOf(spec, team, project, run);
  const incomplete = run <= (spec.incompleteBuilds?.[team] ?? 0);
  const usd = usdOf(spec, team);
  const inPart = !!spec.cut?.includes(team) && project === 0 && run === 1;
  return {
    project,
    team,
    run,
    build: incomplete ? rules.slice(1) : rules,
    end: rules.slice(0, right),
    sessions: {
      build: { usd, inPart },
      change: { usd: 0, inPart: false },
    },
    finding: false,
  };
}

export function campaign(spec: Spec): Campaign {
  const rules = ids(100);
  const runs = (['F', 'P', 'S', 'H'] as const).flatMap((team) =>
    ([0, 1] as const).flatMap((project) =>
      [1, 2, 3, 4, 5].map((run) => runOf(spec, team, project, run)),
    ),
  );
  const gone = runs.findIndex((r) => r.team === spec.missing);
  if (gone >= 0) runs.splice(gone, 1);
  return {
    projects: ['alpha', 'beta'].map((name) => ({
      name,
      build: rules,
      end: rules,
    })),
    runs,
    lost: [],
  };
}
