/** Checks a contract before there is code, and code against a contract. Every case is listed: no solver. */
import { isDeepStrictEqual } from 'node:util';
import { match } from 'ts-pattern';
import {
  COMMANDS,
  FIELDS,
  type Command,
  type Condition,
  type Contract,
  type Predicate,
  type Requirement,
  type Situation,
} from './contract';

/** What an order does with a command: the next situation, or `null` when it refuses and stays as it was. */
export type Outcome = Situation | null;
export interface Step {
  readonly before: Situation;
  readonly command: Command;
  readonly outcome: Outcome;
}

export const SITUATIONS: readonly Situation[] = FIELDS.status.flatMap(
  (status) => FIELDS.paid.map((paid) => ({ status, paid })),
);
const OUTCOMES: readonly Outcome[] = [null, ...SITUATIONS];
const names = Object.keys(FIELDS) as (keyof Situation)[];

const meets = (s: Situation, c: Condition) =>
  names.every(
    (f) => (c[f] as readonly string[] | undefined)?.includes(s[f]) ?? true,
  );
const same = (a: Outcome, b: Outcome) =>
  a === b || (!!a && !!b && names.every((f) => a[f] === b[f]));

/** Whether one step respects one requirement. `can-reach` speaks of the whole life, not of a step. */
const respects = ({ before, command, outcome }: Step, p: Predicate) =>
  match(p)
    .with(
      { kind: 'only-if' },
      (r) => r.command !== command || !outcome || meets(before, r.when),
    )
    .with(
      { kind: 'must-accept' },
      (r) => r.command !== command || !!outcome || !meets(before, r.when),
    )
    .with(
      { kind: 'changes' },
      (r) =>
        r.command !== command ||
        !outcome ||
        (Object.keys(r.to) as (keyof Situation)[]).every(
          (f) => outcome[f] === r.to[f],
        ),
    )
    .with({ kind: 'can-reach' }, () => true)
    .exhaustive();

/** What no requirement mentions stays as it was. */
const keepsTheRest = (
  { before, command, outcome }: Step,
  requirements: readonly Requirement[],
) => {
  const mentioned = new Set(
    requirements.flatMap(({ predicate: p }) =>
      p.kind === 'changes' && p.command === command ? Object.keys(p.to) : [],
    ),
  );
  return (
    !outcome || names.every((f) => mentioned.has(f) || outcome[f] === before[f])
  );
};

export const allows = (requirements: readonly Requirement[], step: Step) =>
  keepsTheRest(step, requirements) &&
  requirements.every((r) => respects(step, r.predicate));

/** Situations the contract lets an order get to, each with the shortest way there. */
export function reachable({ initial, requirements }: Contract) {
  const found: { situation: Situation; by: Command[] }[] = [
    { situation: initial, by: [] },
  ];
  for (const { situation, by } of found)
    for (const command of COMMANDS)
      for (const outcome of SITUATIONS)
        if (
          !found.some((f) => same(f.situation, outcome)) &&
          allows(requirements, { before: situation, command, outcome })
        )
          found.push({ situation: outcome, by: [...by, command] });
  return found;
}

export interface Problem {
  readonly kind:
    'contradiction' | 'unreachable' | 'empty-promise' | 'adds-nothing';
  readonly requirements: readonly string[];
  readonly where: string;
}

export const inWords = (c: Condition) => {
  const parts = names.flatMap((f) =>
    c[f] ? [`${f} is ${(c[f] as readonly string[]).join(' or ')}`] : [],
  );
  return parts.length ? parts.join(' and ') : 'in any situation';
};
const exactly = (s: Situation) => names.map((f) => `${f} ${s[f]}`).join(', ');
const way = (by: readonly Command[]) =>
  by.length ? `after ${by.join(', ')}` : 'at the start';

/** Requirements that cannot be dropped from the conflict: without any one of them there is a way out. */
function conflict(
  all: readonly Requirement[],
  before: Situation,
  command: Command,
) {
  const stuck = (rs: readonly Requirement[]) =>
    !OUTCOMES.some((outcome) => allows(rs, { before, command, outcome }));
  return all.reduce(
    (left, r) =>
      stuck(left.filter((x) => x !== r)) ? left.filter((x) => x !== r) : left,
    all,
  );
}

/** Problems of the contract itself, with no code at all. */
export function problemsOf(contract: Contract): Problem[] {
  const { requirements } = contract;
  const reached = reachable(contract);
  const problems: Problem[] = [];
  for (const { situation: before, by } of reached)
    for (const command of COMMANDS)
      if (
        !OUTCOMES.some((outcome) =>
          allows(requirements, { before, command, outcome }),
        )
      )
        problems.push({
          kind: 'contradiction',
          requirements: conflict(requirements, before, command).map(
            (r) => r.id,
          ),
          where: `${command} when ${exactly(before)} (${way(by)}): accepting breaks one, refusing breaks the other`,
        });
  for (const r of requirements) {
    const p = r.predicate;
    if (
      p.kind === 'can-reach' &&
      !reached.some((f) => meets(f.situation, p.situation))
    )
      problems.push({
        kind: 'unreachable',
        requirements: [r.id],
        where: `no sequence of commands gets to: ${inWords(p.situation)}`,
      });
    if (
      p.kind === 'must-accept' &&
      !reached.some((f) => meets(f.situation, p.when))
    )
      problems.push({
        kind: 'empty-promise',
        requirements: [r.id],
        where: `${p.command} is promised only when ${inWords(p.when)}, which never happens`,
      });
    if (p.kind !== 'can-reach' && witness(contract, r) === 'none')
      problems.push({
        kind: 'adds-nothing',
        requirements: [r.id],
        where:
          'the others already say it, or it speaks only of situations that never happen',
      });
  }
  return problems;
}
const without = (c: Contract, r: Requirement): Contract => ({
  ...c,
  requirements: c.requirements.filter((x) => x !== r),
});

const stepInWords = ({ before, command, outcome }: Step) =>
  `${command} when ${exactly(before)}: ${outcome ? `accepted, then ${exactly(outcome)}` : 'refused'}`;

/** Steps that `b` allows and `a` forbids: how `b` is weaker, in cases a person can judge. */
export function difference(a: Contract, b: Contract): string[] {
  const steps = SITUATIONS.flatMap((before) =>
    COMMANDS.flatMap((command) =>
      OUTCOMES.map((outcome): Step => ({ before, command, outcome })),
    ),
  );
  return steps
    .filter((s) => !allows(a.requirements, s) && allows(b.requirements, s))
    .map(stepInWords);
}

/** How a proposed contract asks for less than the approved one, and words that were touched. */
export function weakerThan(approved: Contract, proposed: Contract): string[] {
  const now = new Map(proposed.requirements.map((r) => [r.id, r]));
  const ids = proposed.requirements.map((r) => r.id);
  return [
    ...ids
      .filter((id, i) => ids.indexOf(id) !== i)
      .map((id) => `${id} appears twice`),
    ...(same(approved.initial, proposed.initial)
      ? []
      : ['the order starts in another situation']),
    ...approved.requirements.flatMap((r) => {
      const other = now.get(r.id);
      if (!other) return [`${r.id} is gone`];
      return [
        ...(other.text === r.text
          ? []
          : [`${r.id}: the words of the client changed`]),
        ...(other.assumes === r.assumes
          ? []
          : [`${r.id}: it assumes something else`]),
        // A goal is not about a step, so `difference` cannot see it: any change goes back to the owner.
        ...(r.predicate.kind !== 'can-reach' ||
        isDeepStrictEqual(r.predicate, other.predicate)
          ? []
          : [`${r.id}: the goal changed`]),
      ];
    }),
    ...difference(approved, proposed).map((s) => `now allowed: ${s}`),
  ];
}

/** Code under test: a new order, a command (true when accepted), and what can be seen of it. */
export interface Order {
  run(command: Command): boolean;
  see(): Situation;
}

/** Runs every history of up to `depth` commands on the code; returns broken requirements with a case. */
export function broken(contract: Contract, create: () => Order, depth = 5) {
  const failures = new Map<string, string>();
  const seen: Situation[] = [create().see()];
  const note = (id: string, where: string) =>
    failures.has(id) || failures.set(id, where);
  if (!same(seen[0]!, contract.initial)) note('start', exactly(seen[0]!));
  let histories: Command[][] = [[]];
  let steps = 0;
  for (let n = 0; n < depth; n++) {
    histories = histories.flatMap((h) => COMMANDS.map((c) => [...h, c]));
    for (const history of histories) {
      const order = create();
      history.slice(0, -1).forEach((c) => order.run(c));
      const before = order.see();
      const command = history.at(-1)!;
      const accepted = order.run(command);
      const after = order.see();
      seen.push(after);
      steps++;
      if (!accepted && !same(before, after))
        note('refusal', `${command} was refused and changed the order`);
      const step = { before, command, outcome: accepted ? after : null };
      const where = `after [${history.slice(0, -1).join(', ')}], ${stepInWords(step)}`;
      for (const r of contract.requirements)
        if (!respects(step, r.predicate)) note(r.id, where);
      if (!keepsTheRest(step, contract.requirements)) note('rest', where);
    }
  }
  for (const { id, predicate: p } of contract.requirements)
    if (p.kind === 'can-reach' && !seen.some((s) => meets(s, p.situation)))
      note(id, `never gets to: ${inWords(p.situation)}`);
  return { failures, steps };
}

/** A predicate read back as a sentence, for the person who approves it. */
export const sentence = (p: Predicate) =>
  match(p)
    .with(
      { kind: 'only-if' },
      (r) => `${r.command} is refused unless ${inWords(r.when)}`,
    )
    .with(
      { kind: 'must-accept' },
      (r) => `${r.command} is always accepted when ${inWords(r.when)}`,
    )
    .with(
      { kind: 'changes' },
      (r) =>
        `after ${r.command}: ${Object.entries(r.to)
          .map(([f, v]) => `${f} is ${v}`)
          .join(', ')}`,
    )
    .with(
      { kind: 'can-reach' },
      (r) => `some order gets to: ${inWords(r.situation)}`,
    )
    .exhaustive();

/** A real case where the requirement acts: the difference it makes in a situation that happens. */
export function witness(contract: Contract, r: Requirement): string {
  const reached = reachable(contract);
  const p = r.predicate;
  if (p.kind === 'can-reach') {
    const found = reached.find((f) => meets(f.situation, p.situation));
    return found ? way(found.by) : 'none';
  }
  for (const { situation: before, by } of reached)
    for (const command of COMMANDS)
      for (const outcome of OUTCOMES) {
        const step = { before, command, outcome };
        if (
          !allows(contract.requirements, step) &&
          allows(without(contract, r).requirements, step)
        )
          return `forbids, ${way(by)}: ${stepInWords(step)}`;
      }
  return 'none';
}
