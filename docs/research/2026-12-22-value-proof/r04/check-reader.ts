/**
 * The first sentence of readings.py against the reader of the repository, campaign by campaign.
 * Run: bun check-reader.ts <the file written by check.py>
 */
import {
  readValue,
  type ValueInput,
} from '../../../../scripts/evals/value-reading';

interface Campaign {
  f: [number[], number[]];
  p: [number[], number[]];
  answer: string;
}
const ids = Array.from({ length: 50 }, (_, i) => `R${i}`);
const session = {
  model: 'haiku',
  costUsd: 0.1,
  durationMs: 1,
  cutByTime: false,
} as const;
const sessions = [
  { ...session, stage: 'build', step: 'work' },
  { ...session, stage: 'change', step: 'work' },
] as const;

function input({ f, p }: Campaign): ValueInput {
  const teams = [
    ['F', f],
    ['P', p],
  ] as const;
  const runs = teams.flatMap(([arm, scores]) =>
    ['A', 'B'].flatMap((project, side) =>
      scores[side]!.map((obeyed, i) => ({ arm, project, run: i + 1, obeyed })),
    ),
  );
  return {
    records: runs.map(({ arm, project, run }) => {
      const base = { project, run, sessions: [...sessions], sonnetShare: 0.5 };
      return arm === 'F'
        ? { ...base, arm, verifyDone: true, missingUses: 0 }
        : { ...base, arm };
    }),
    scores: runs.map(({ arm, project, run, obeyed }) => {
      const score = Object.fromEntries(ids.map((id, i) => [id, i < obeyed]));
      return { arm, project, run, build: score, final: score };
    }),
    rules: { A: { build: ids, final: ids }, B: { build: ids, final: ids } },
    findings: [],
  };
}

const campaigns: Campaign[] = await Bun.file(process.argv[2]!).json();
const seen: Record<string, number> = {};
for (const campaign of campaigns) {
  const { outcome } = readValue(input(campaign)).official.first;
  if (outcome !== campaign.answer)
    throw Error(
      `${outcome}, not ${campaign.answer}: ${JSON.stringify(campaign)}`,
    );
  seen[outcome] = (seen[outcome] ?? 0) + 1;
}
console.log(`${campaigns.length} campaigns, no difference:`, seen);
