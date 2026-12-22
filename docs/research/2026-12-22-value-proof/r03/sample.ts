/**
 * R03 (#377): the public sample on the real judge, each reference against the other stage's rules.
 * Linux with bubblewrap. `bun run docs/research/2026-12-22-value-proof/r03/sample.ts`
 */
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  inForce,
  judgeSystem,
  parseRules,
} from '../../../../scripts/evals/value-judge';

const sample = join(import.meta.dir, '../../../../evals/value-sample');
const rules = parseRules(await Bun.file(join(sample, 'cases.json')).json());
const evidence = await mkdtemp(join(tmpdir(), 'r03-evidence-'));
try {
  for (const system of ['build', 'final'])
    for (const stage of ['build', 'final'] as const) {
      const score = await judgeSystem({
        submission: join(sample, system),
        rules: inForce(rules, stage),
        evidenceDir: join(evidence, `${system}-${stage}`),
        signal: new AbortController().signal,
      });
      const lost = Object.keys(score).filter((id) => !score[id]);
      console.log(
        `${system} reference, ${stage} rules: lost ${JSON.stringify(lost)}`,
      );
    }
} finally {
  await rm(evidence, { recursive: true, force: true });
}
