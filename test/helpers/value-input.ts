// A campaign of the oracle as the input of readValue, built from its types only.
import type { ValueInput } from '../../scripts/evals/value-reading';
import type { Campaign } from './value-oracle';

/** run k of a team is in block 2k − 1 in the first project and 2k in the second */
export function toInput(c: Campaign): ValueInput {
  const name = (project: 0 | 1) => c.projects[project]!.name;
  const marks = (rules: string[], right: string[]) => {
    const found = new Set(right);
    return Object.fromEntries(rules.map((id) => [id, found.has(id)]));
  };
  return {
    records: c.runs.map((r) => ({
      project: name(r.project),
      arm: r.team,
      run: r.run,
      block: 2 * r.run - 1 + r.project,
      sessions: (['build', 'change'] as const).map((stage) => ({
        stage,
        step: 'work' as const,
        model: r.team === 'H' ? ('haiku' as const) : ('sonnet' as const),
        costUsd: r.sessions[stage].usd,
        durationMs: 1,
        cutByTime: r.sessions[stage].inPart,
      })),
      ...((r.team === 'F' || r.team === 'P') && {
        sonnetShare: r.sonnetShare ?? 0,
      }),
      ...(r.team === 'F' && { verifyDone: false, missingUses: 0 }),
    })) as ValueInput['records'],
    scores: c.runs.map((r) => ({
      project: name(r.project),
      arm: r.team,
      run: r.run,
      build: marks(c.projects[r.project]!.build, r.build),
      final: marks(c.projects[r.project]!.end, r.end),
    })),
    rules: Object.fromEntries(
      c.projects.map((p) => [p.name, { build: p.build, final: p.end }]),
    ),
    findings: c.runs.flatMap((r) =>
      r.finding ? [{ project: name(r.project), arm: r.team, run: r.run }] : [],
    ),
    lost: c.lost.map((x) => ({
      project: name(x.project),
      arm: x.team,
      run: x.run,
      costUsd: x.usd,
    })),
  };
}
