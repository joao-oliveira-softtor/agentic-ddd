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

export function campaign(spec: Spec): Campaign {
  const rules = ids(100);
  const runs: Run[] = [];
  for (const team of ['F', 'P', 'S', 'H'] as const)
    for (const project of [0, 1] as const)
      for (let run = 1; run <= 5; run++) {
        const points = spec[team]?.[project] ?? 50;
        const right = Array.isArray(points) ? points[run - 1]! : points;
        const incomplete = run <= (spec.incompleteBuilds?.[team] ?? 0);
        const usd = spec.costUsd?.[team] ?? (team === 'F' ? 0.7 : 1);
        runs.push({
          project,
          team,
          run,
          build: incomplete ? rules.slice(1) : rules,
          end: rules.slice(0, right),
          sessions: {
            build: {
              usd,
              inPart: !!spec.cut?.includes(team) && project === 0 && run === 1,
            },
            change: { usd: 0, inPart: false },
          },
          finding: false,
        });
      }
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
