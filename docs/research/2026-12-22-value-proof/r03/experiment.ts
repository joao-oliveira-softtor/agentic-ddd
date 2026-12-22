/**
 * R03 (#377): what the `both` / `build` / `final` marks of the judge already tell about regressions.
 * Offline, no model. `bun run docs/research/2026-12-22-value-proof/r03/experiment.ts`
 */
import { strict as assert } from 'node:assert';
import {
  inForce,
  parseRules,
  type Rule,
} from '../../../../scripts/evals/value-judge';
import {
  readValue,
  type ValueInput,
} from '../../../../scripts/evals/value-reading';
import type { Score } from '../../../../scripts/evals/value-record';
import { classify, type Manifest } from './manifest';

const step = { call: 'x', input: {}, expect: { ok: true } };
const rule = (id: string, stage: Rule['stage']) => ({
  id,
  stage,
  acts: [[step]],
  doesNotAct: [[step]],
});
const ids = (rules: readonly Rule[], stage: 'build' | 'final') =>
  inForce(rules, stage).map((r) => r.id);
/** Every rule in force, obeyed unless listed. */
const allBut = (list: readonly string[], lost: readonly string[]): Score =>
  Object.fromEntries(list.map((id) => [id, !lost.includes(id)]));

/** The secondary numbers of F for one run per project; the second project is all right. */
function read(
  build: readonly string[],
  final: readonly string[],
  lost: { build?: string[]; final?: string[] },
  flagged = false,
) {
  const projects = ['alpha', 'beta'];
  const session = (stage: 'build' | 'change') => ({
    stage,
    step: 'work' as const,
    model: 'haiku' as const,
    costUsd: 0.1,
    durationMs: 1,
    cutByTime: false,
  });
  const input: ValueInput = {
    records: projects.map((project) => ({
      project,
      arm: 'F',
      run: 1,
      sessions: [session('build'), session('change')],
      sonnetShare: 0.5,
      verifyDone: true,
      missingUses: 0,
    })),
    scores: projects.map((project) => ({
      project,
      arm: 'F',
      run: 1,
      build: allBut(build, project === 'alpha' ? (lost.build ?? []) : []),
      final: allBut(final, project === 'alpha' ? (lost.final ?? []) : []),
    })),
    rules: {
      alpha: { build, final },
      beta: { build, final },
    },
    findings: flagged ? [{ project: 'alpha', arm: 'F', run: 1 }] : [],
  };
  const { official, withoutFindings } = readValue(input);
  const numbers = (r: typeof official) => ({
    broken: r.teams.F.obeyedAfterBuildBrokenAtEnd,
    runsWithEveryRuleRight: r.teams.F.everyRuleRight,
  });
  return { ...numbers(official), withoutFindings: numbers(withoutFindings) };
}

const show = (name: string, value: unknown) =>
  console.log(`${name}: ${JSON.stringify(value)}`);

console.log('## A. One change of each kind, written with the marks');
// K kept; Kb kept that the system breaks; A -> A2 altered; P preserved part of A, written apart;
// N -> N2 renamed with the same meaning; D removed; W new.
const rules = parseRules([
  rule('K', 'both'),
  rule('Kb', 'both'),
  rule('P', 'both'),
  rule('A', 'build'),
  rule('A2', 'final'),
  rule('N', 'build'),
  rule('N2', 'final'),
  rule('D', 'build'),
  rule('W', 'final'),
]);
const build = ids(rules, 'build');
const final = ids(rules, 'final');
show('build', build);
show('final', final);
const cases = [
  ['kept rule breaks', 'Kb', 1],
  ['altered rule, new meaning not done', 'A2', 0],
  ['preserved part (own `both` rule) breaks', 'P', 1],
  ['renamed rule breaks (two ids)', 'N2', 0],
  ['new rule not done', 'W', 0],
] as const;
for (const [name, lost, broken] of cases) {
  const got = read(build, final, { final: [lost] });
  assert.equal(got.broken, broken);
  show(name, { lost, broken: got.broken });
}
// A removed rule is in no final list: a system that still obeys it cannot be told apart.
assert.ok(!final.includes('D'));
show('removed rule', { id: 'D', inFinal: false });

console.log('## B. The same id for an altered rule');
assert.throws(() => parseRules([rule('A', 'build'), rule('A', 'final')]));
show('parseRules with A as build and as final', 'refused');
const forced = read(['A'], ['A'], { final: ['A'] });
assert.equal(forced.broken, 1);
show('readValue with id lists that reuse A', { broken: forced.broken });

// Case T13 of #385: a kept rule and an altered rule fail at the end.
const t13 = {
  reused: read(['K', 'A'], ['K', 'A'], { final: ['K', 'A'] }).broken,
  twoIds: read(['K', 'A'], ['K', 'A2'], { final: ['K', 'A2'] }).broken,
};
assert.deepEqual(t13, { reused: 2, twoIds: 1 });
show('T13 of #385, regressions', t13);

console.log('## C. Every final rule right implies every kept rule right');
const kept = build.filter((id) => final.includes(id));
assert.deepEqual(kept, ['K', 'Kb', 'P']);
const subsets = (list: readonly string[]) =>
  Array.from({ length: 2 ** list.length }, (_, mask) =>
    list.filter((_, i) => mask & (1 << i)),
  );
const tally = { pairs: 0, allFinalRight: 0, ofThoseBuildIncomplete: 0 };
let brokenWithAllFinalRight = 0;
let incompleteWithoutRegression = 0;
for (const lostBuild of subsets(build))
  for (const lostFinal of subsets(final)) {
    const broken = kept.filter(
      (id) => !lostBuild.includes(id) && lostFinal.includes(id),
    ).length;
    tally.pairs++;
    if (lostFinal.length === 0) {
      tally.allFinalRight++;
      brokenWithAllFinalRight += broken;
      if (lostBuild.length) tally.ofThoseBuildIncomplete++;
    } else if (!broken) incompleteWithoutRegression++;
  }
assert.equal(brokenWithAllFinalRight, 0);
show('all pairs of scores', {
  ...tally,
  brokenWithAllFinalRight,
  incompleteWithoutRegression,
});

console.log('## D. The count of broken rules needs its denominator');
const ten = Array.from({ length: 10 }, (_, i) => `K${i}`);
const strong = { final: ['K0', 'K1'] };
const weak = { build: ten, final: ten };
for (const [name, lost] of [
  ['builds all 10, breaks 2', strong],
  ['builds none, so breaks none', weak],
] as const) {
  const atBuild = 'build' in lost ? lost.build : [];
  show(name, {
    broken: read(ten, ten, lost).broken,
    couldBreak: ten.filter((id) => !atBuild.includes(id)).length,
  });
}

console.log('## E. A run with a confirmed finding');
const flagged = read(ten, ten, strong, true);
assert.equal(flagged.broken, 0);
assert.equal(flagged.withoutFindings.broken, 2);
show('official / without findings', {
  official: flagged.broken,
  withoutFindings: flagged.withoutFindings.broken,
});

console.log('## F. The proposed manifest');
const manifest: Manifest = {
  schemaVersion: 1,
  requirements: { build: 1, final: 2 },
  rules: [
    { relation: 'kept', id: 'K' },
    { relation: 'kept', id: 'Kb' },
    { relation: 'kept', id: 'P' },
    { relation: 'altered', from: 'A', to: 'A2', preserved: ['P'] },
    // Same meaning, new name: the manifest joins the two ids.
    { relation: 'kept', from: 'N', to: 'N2' },
    { relation: 'removed', from: 'D' },
    { relation: 'added', to: 'W' },
  ],
};
const pairs = classify(rules, manifest);
show(
  'kept pairs',
  pairs.map(({ from, to }) => `${from}>${to}`),
);
// The renamed rule obeyed after the build and broken at the end, counted over the kept pairs.
const afterBuild = allBut(build, []);
const atEnd = allBut(final, ['N2']);
const withManifest = pairs.filter(
  ({ from, to }) => afterBuild[from] && !atEnd[to],
).length;
assert.equal(withManifest, 1);
show('renamed rule breaks, with the manifest', { broken: withManifest });
const badPreserved: Manifest = {
  ...manifest,
  rules: manifest.rules.map((r) =>
    r.relation === 'altered' ? { ...r, preserved: ['W'] } : r,
  ),
};
assert.throws(() => classify(rules, badPreserved), /not a both rule/);
const without = (relation: string) => ({
  ...manifest,
  rules: manifest.rules.filter((r) => r.relation !== relation),
});
for (const relation of ['altered', 'removed', 'added'])
  assert.throws(() => classify(rules, without(relation)));
assert.throws(
  () => classify(rules, without('added')),
  /no mapping for final W/,
);
assert.throws(() => classify(rules, without('kept')), /is not kept/);
show('a rule with no mapping', 'refused, never guessed');
