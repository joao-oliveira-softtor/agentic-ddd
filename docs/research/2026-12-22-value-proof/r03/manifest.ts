/** R03 (#377): a sketch of the sealed manifest. An experiment, not part of the harness. */
import { match, P } from 'ts-pattern';
import { inForce, type Rule } from '../../../../scripts/evals/value-judge';

type Relation =
  /** Same meaning. Two ids only for a rule that was renamed. */
  | { relation: 'kept'; id: string }
  | { relation: 'kept'; from: string; to: string }
  /** `preserved`: `both` rules that hold the part of the old meaning that stays. */
  | { relation: 'altered'; from: string; to: string; preserved?: string[] }
  | { relation: 'added'; to: string }
  | { relation: 'removed'; from: string };
export interface Manifest {
  schemaVersion: 1;
  requirements: { build: number; final: number };
  rules: Relation[];
}

const sides = (entry: Relation) =>
  match(entry)
    .with({ id: P.string }, ({ id }) => ({ from: id, to: id }))
    .with({ relation: 'kept' }, { relation: 'altered' }, ({ from, to }) => ({
      from,
      to,
    }))
    .with({ relation: 'added' }, ({ to }) => ({ from: null, to }))
    .with({ relation: 'removed' }, ({ from }) => ({ from, to: null }))
    .exhaustive();

/**
 * The manifest agrees with the marks: a `both` rule is a kept one, under its own id, and `preserved`
 * names kept `both` rules.
 */
function checkMarks(rules: readonly Rule[], manifest: Manifest) {
  const both = rules.filter((r) => r.stage === 'both').map((r) => r.id);
  const kept = manifest.rules.flatMap((e) =>
    e.relation === 'kept' && 'id' in e ? [e.id] : [],
  );
  const preserved = manifest.rules.flatMap((e) =>
    e.relation === 'altered' ? (e.preserved ?? []) : [],
  );
  const loose = both.find((id) => !kept.includes(id));
  if (loose) throw Error(`manifest: both rule ${loose} is not kept`);
  const unknown = preserved.find((id) => !both.includes(id));
  if (unknown) throw Error(`manifest: preserved ${unknown} is not a both rule`);
}

/** Every id in force is mapped exactly once, at its stage; else throws. Returns the kept pairs. */
export function classify(rules: readonly Rule[], manifest: Manifest) {
  checkMarks(rules, manifest);
  const mapped = manifest.rules.map(sides);
  for (const [stage, side] of [
    ['build', 'from'],
    ['final', 'to'],
  ] as const) {
    const listed = mapped.flatMap((m) => m[side] ?? []);
    const inStage = inForce(rules, stage).map((r) => r.id);
    const missing = inStage.find((id) => !listed.includes(id));
    if (missing) throw Error(`manifest: no mapping for ${stage} ${missing}`);
    if (listed.length !== inStage.length)
      throw Error(`manifest: ${stage} ids are not mapped exactly once`);
  }
  return manifest.rules.flatMap((entry) => {
    const { from, to } = sides(entry);
    return entry.relation === 'kept' ? [{ from: from!, to: to! }] : [];
  });
}
