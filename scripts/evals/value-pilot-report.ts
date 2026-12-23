import { EXPECTED_USD } from './value-campaign';
import type { Dataset, ScoredRun } from './value-closed';
import { VALUE_READING } from './value-reading';
import type { Score } from './value-record';
import { BLOCKS, SAMPLE_PROJECT } from './value-schedule';

/** What the pilot says (#398, section 5 of the design), for the owner to decide. It recommends nothing. */
const TARGET = { from: 40, to: 70 };
const SWING_LIMIT = 12;
const sum = (values: readonly number[]) => values.reduce((a, b) => a + b, 0);
const mean = (values: readonly number[]) => sum(values) / values.length;
/** With n - 1: these runs stand for the ones of the campaign. */
const deviation = (values: readonly number[]) =>
  values.length < 2
    ? null
    : Math.sqrt(
        sum(values.map((v) => (v - mean(values)) ** 2)) / (values.length - 1),
      );
const obeys = (score: Score) => Object.values(score);
const percent = (score: Score) =>
  (100 * obeys(score).filter(Boolean).length) / obeys(score).length;
const complete = ({ build, final }: ScoredRun) =>
  [...obeys(build), ...obeys(final)].every(Boolean);
const hoursOf = ({ record }: ScoredRun) =>
  sum(record.sessions.map((s) => s.durationMs)) / 3_600_000;

const cutIn = (runs: readonly ScoredRun[], stage: 'build' | 'change') =>
  runs
    .flatMap((r) => r.record.sessions)
    .filter((s) => s.stage === stage && s.cutByTime).length;
/** A session that finds no time left does not start and leaves nothing, so what is missing has to be counted. */
const noSecondLook = (runs: readonly ScoredRun[], stage: 'build' | 'change') =>
  runs.filter(
    ({ record }) =>
      !record.sessions.some(
        (s) => s.stage === stage && s.step === 'second-look',
      ),
  ).length;
/** Of all the runs of a team, the practice too. */
const timeOf = (runs: readonly ScoredRun[]) => ({
  runs: runs.length,
  cut: { build: cutIn(runs, 'build'), change: cutIn(runs, 'change') },
  noSecondLook: {
    build: noSecondLook(runs, 'build'),
    change: noSecondLook(runs, 'change'),
  },
});
function teamOf(runs: readonly ScoredRun[]) {
  const final = runs.map((r) => percent(r.final));
  return {
    runs: runs.length,
    build: runs.map((r) => percent(r.build)),
    final,
    average: runs.length ? mean(final) : null,
    swing: deviation(final),
    complete: runs.filter(complete).length,
    completeAfterBuild: runs.filter((r) => obeys(r.build).every(Boolean))
      .length,
    dead: final.filter((n) => n <= VALUE_READING.deadPercent).length,
  };
}
/** The campaign at the prices of the pilot. A team that did not run keeps its distance to P in section 7. */
function projectionOf(runs: readonly ScoredRun[]) {
  const of = (arm: string) =>
    runs.filter((r) => r.record.arm === arm).map((r) => r.measuredUsd);
  const [p, h, s] = [of('P'), of('H'), of('S')];
  if (!p.length || !h.length) return null;
  const at = (pick: (values: readonly number[]) => number) => {
    const f = (pick(p) * EXPECTED_USD.F) / EXPECTED_USD.P;
    return BLOCKS * (pick(p) + f + (s.length ? pick(s) : f) + pick(h));
  };
  return {
    sonnetAloneMeasured: s.length > 0,
    usd: at(mean),
    fromUsd: at((values) => Math.min(...values)),
    toUsd: at((values) => Math.max(...values)),
  };
}

export function pilotReport({
  runs,
  rules,
  missing,
  lost,
  lossesByTeam,
}: Dataset) {
  const measured = runs.filter((r) => r.record.project !== SAMPLE_PROJECT);
  const planned = new Set(
    [...runs.map((r) => r.record), ...missing.map((m) => m.slot)].map(
      (r) => r.arm,
    ),
  );
  const projects = Object.keys(rules).filter((p) => p !== SAMPLE_PROJECT);
  const steps = runs.flatMap(({ record }) =>
    record.sessions.map((s) => ({
      ...s,
      name: `${record.arm} ${s.stage} ${s.step} (${s.model})`,
    })),
  );
  return {
    projects: Object.fromEntries(
      projects.map((project) => {
        const own = measured.filter((r) => r.record.project === project);
        const arm = (name: string) =>
          teamOf(own.filter((r) => r.record.arm === name));
        const { final } = rules[project]!;
        return [
          project,
          {
            rules: final.length,
            P: arm('P'),
            H: arm('H'),
            /** Only if the owner asked for it. */
            S: planned.has('S') ? arm('S') : null,
            /** Listed, never edited. */
            missedByEveryRun: own.length
              ? final.filter((id) => own.every((r) => !r.final[id]))
              : [],
          },
        ];
      }),
    ),
    runs: runs.map((r) => ({
      number: r.number,
      name: `${r.record.project} ${r.record.arm} ${r.record.run}`,
      usd: r.measuredUsd,
      hours: hoursOf(r),
      costInPart: r.record.sessions.some((s) => s.cutByTime),
      weekUsed: r.windows?.seven_day.utilization ?? null,
    })),
    sessions: [...new Set(steps.map((s) => s.name))].map((name) => {
      const own = steps.filter((s) => s.name === name);
      return {
        name,
        sessions: own.length,
        usd: mean(own.map((s) => s.costUsd)),
        minutes: mean(own.map((s) => s.durationMs)) / 60_000,
      };
    }),
    timeByTeam: Object.fromEntries(
      [...planned].map((arm) => [
        arm,
        timeOf(runs.filter((r) => r.record.arm === arm)),
      ]),
    ),
    spentUsd: sum([...runs, ...lost].map((r) => r.measuredUsd)),
    countedUsd: sum([...runs, ...lost].map((r) => r.countedUsd)),
    lossesByTeam,
    missing: missing.map(
      ({ slot }) => `${slot.project} ${slot.arm} ${slot.run}`,
    ),
    projection: projectionOf(measured),
  };
}
type Report = ReturnType<typeof pilotReport>;

const usd = (n: number) => `US$ ${n.toFixed(2)}`;
const points = (n: number | null) => (n === null ? '-' : n.toFixed(1));
const list = (values: readonly number[]) => values.map(points).join(', ');
export const table = (head: string[], rows: string[][]) =>
  [head, head.map(() => '---'), ...rows]
    .map((cells) => `| ${cells.join(' | ')} |`)
    .join('\n');

function targetText(name: string, { P }: Report['projects'][string]) {
  if (P.average === null) return `- ${name}: P has no run.`;
  const inside = P.average >= TARGET.from && P.average <= TARGET.to;
  const swing =
    P.swing === null
      ? 'its swing needs two runs'
      : `it swings by ${points(P.swing)} points, ${P.swing > SWING_LIMIT ? 'more than' : 'within'} the ${SWING_LIMIT} of the design`;
  return `- ${name}: P averages ${points(P.average)}%, ${inside ? 'inside' : 'outside'} the target of ${TARGET.from}% to ${TARGET.to}%; ${swing}.`;
}
/** The same report, to read. */
export function pilotText(report: Report): string {
  const projects = Object.entries(report.projects);
  const { projection } = report;
  return `# Pilot

A score is the share of the rules in force that a system obeys, in percent. "Complete" is a system with every rule right after the build and at the end. "Dead" is one with ${VALUE_READING.deadPercent}% or less at the end.

${table(
  [
    'Project',
    'Team',
    'After the build',
    'At the end',
    'Average at the end',
    'Swing',
    'Complete',
    'Dead',
  ],
  projects.flatMap(([name, project]) =>
    (['P', 'H', 'S'] as const).flatMap((arm) => {
      const team = project[arm];
      if (!team) return [];
      return [
        [
          name,
          arm,
          list(team.build),
          list(team.final),
          points(team.average),
          points(team.swing),
          `${team.complete} of ${team.runs}`,
          String(team.dead),
        ],
      ];
    }),
  ),
)}

${projects.map(([name, project]) => targetText(name, project)).join('\n')}
${projects
  .map(
    ([name, { missedByEveryRun: ids, rules }]) =>
      `- ${name}: of its ${rules} rules, every run missed ${ids.length}${ids.length ? ` (${ids.join(', ')})` : ''}.`,
  )
  .join('\n')}

## Time

${table(
  [
    'Team',
    'Runs, with the practice',
    'Sessions cut in the build',
    'Sessions cut in the change',
    'Runs with no second look in the build',
    'Runs with no second look in the change',
  ],
  Object.entries(report.timeByTeam).map(([arm, time]) => [
    arm,
    ...[
      time.runs,
      time.cut.build,
      time.cut.change,
      time.noSecondLook.build,
      time.noSecondLook.change,
    ].map(String),
  ]),
)}

A stage has 180 minutes in the build and 90 in the change. The last long session of a stage is cut when the ones before it left too little, and does not start when they left nothing: then the run has no second look. A session counts as cut also when it ended with a part of its cost not measured.

## Cost and time

Spent: ${usd(report.spentUsd)} measured, and ${usd(report.countedUsd)} as the budget counts it: a session that left no measure is only there. Missing: ${report.missing.join(', ') || 'none'}.

The attempts that were lost or cut by the budget are inside that total and in no cost below:

${table(
  ['Team', 'Lost runs', 'Measured', 'As the budget counts it'],
  Object.entries(report.lossesByTeam).map(([arm, l]) => [
    arm,
    String(l.runs),
    usd(l.measuredUsd),
    usd(l.countedUsd),
  ]),
)}

${table(
  ['Run', 'Cost', 'Hours of sessions', 'Week of the subscription used'],
  report.runs.map((r) => [
    `${r.number}. ${r.name}`,
    `${r.costInPart ? 'at least ' : ''}${usd(r.usd)}`,
    r.hours.toFixed(2),
    r.weekUsed === null ? '-' : `${Math.round(100 * r.weekUsed)}%`,
  ]),
)}

${table(
  ['Session', 'How many', 'Average cost', 'Average minutes'],
  report.sessions.map((s) => [
    s.name,
    String(s.sessions),
    usd(s.usd),
    s.minutes.toFixed(1),
  ]),
)}

The week used counts everything the subscription did, not only the pilot.

## The campaign at these prices

${
  projection
    ? `About ${usd(projection.usd)} for the 40 runs; from ${usd(projection.fromUsd)}, if every run cost as the cheapest of its team, to ${usd(projection.toUsd)}, as the dearest. ${projection.sonnetAloneMeasured ? 'P, S and H are measured. F' : 'P and H are measured. Each of S and F'} did not run on these projects, and counts as P times ${(EXPECTED_USD.F / EXPECTED_USD.P).toFixed(2)}, the distance the design expected.`
    : 'No projection: it needs a run of P and one of H.'
}
`;
}
