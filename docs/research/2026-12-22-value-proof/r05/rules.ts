/**
 * R05 (#379): the candidate rules for the money claim of the second sentence, over plain runs.
 * An experiment: nothing here is part of the harness.
 */
import { readValue } from '../../../../scripts/evals/value-reading';
import type { ValueInput } from '../../../../scripts/evals/value-reading';

export interface Run {
  /** Share of the final rules obeyed, out of 100 rules. */
  final: number;
  /** Whether the build stage obeyed every rule. */
  built: boolean;
  usd: number;
  /** A session cut by time: the real cost is this or more. */
  cut?: boolean;
}
/** The five runs of each of the two projects. */
export type Arm = [Run[], Run[]];

export const runs = (
  finals: number[],
  usd: number,
  built: boolean[] = [],
): Run[] => finals.map((final, i) => ({ final, built: built[i] ?? true, usd }));
/** The same five runs in both projects. */
export const arm = (finals: number[], usd: number): Arm => [
  runs(finals, usd),
  runs(finals, usd),
];

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
/** Whole billionths of a dollar, as `value-reading.ts` does. */
export const cost = (list: Run[]) =>
  sum(list.map((r) => Math.round(r.usd * 1e9)));
export const finished = (list: Run[]) =>
  list.filter((r) => r.final === 100).length;
/** Delivered: every rule right after the build and at the end (#382). */
export const delivered = (list: Run[]) =>
  list.filter((r) => r.final === 100 && r.built).length;
const collapsed = (list: Run[]) => list.filter((r) => r.final === 0).length;

const PROJECTS = ['alpha', 'beta'] as const;
const RULES = Array.from({ length: 100 }, (_, i) => `R${i}`);
const score = (obeyed: number) =>
  Object.fromEntries(RULES.map((id, i) => [id, i < obeyed]));

/** `readValue` over the two arms of the second sentence. */
export function today(f: Arm, s: Arm) {
  const input: ValueInput = {
    records: [],
    scores: [],
    rules: Object.fromEntries(
      PROJECTS.map((p) => [p, { build: RULES, final: RULES }]),
    ),
    findings: [],
  };
  const records = input.records as ValueInput['records'][number][];
  const scores = input.scores as ValueInput['scores'][number][];
  for (const [name, sides] of [
    ['F', f],
    ['S', s],
  ] as const)
    PROJECTS.forEach((project, p) =>
      sides[p]!.forEach((r, i) => {
        const run = i + 1;
        const sessions = (['build', 'change'] as const).map((stage) => ({
          stage,
          step: 'work' as const,
          model: 'sonnet' as const,
          costUsd: r.usd / 2,
          durationMs: 1,
          cutByTime: r.cut ?? false,
        }));
        const base = { project, run, sessions };
        records.push(
          name === 'F'
            ? {
                ...base,
                arm: name,
                sonnetShare: 0.5,
                verifyDone: true,
                missingUses: 0,
              }
            : { ...base, arm: name },
        );
        scores.push({
          project,
          arm: name,
          run,
          build: score(r.built ? 100 : 99),
          final: score(r.final),
        });
      }),
    );
  return readValue(input).official.second;
}

/** A positive money claim today: `worth it`, or `better` printed with 80% of the cost or less. */
export const claimsToday = (f: Arm, s: Arm) => {
  const { outcome } = today(f, s);
  return (
    outcome === 'worth-it' ||
    (outcome === 'better' && 5 * cost(f.flat()) <= 4 * cost(s.flat()))
  );
};
const measured = (f: Arm, s: Arm) => cost(f.flat()) > 0 && cost(s.flat()) > 0;
/** No session of either arm cut by time. */
const complete = (f: Arm, s: Arm) =>
  [...f.flat(), ...s.flat()].every((r) => !r.cut);

/**
 * M, the smallest change proposed here: today's claim, S delivers at least one system (without it
 * there is no cost per delivery to compare) and F delivers no fewer than S.
 */
export const minimal = (f: Arm, s: Arm) =>
  measured(f, s) &&
  delivered(s.flat()) > 0 &&
  delivered(f.flat()) >= delivered(s.flat()) &&
  claimsToday(f, s);

/** Mean loss strictly under 10 points in each project: 5 runs, so 50 points of sum. */
const closeEverywhere = (f: Arm, s: Arm) =>
  f.every(
    (list, p) =>
      sum(s[p]!.map((r) => r.final)) - sum(list.map((r) => r.final)) < 50,
  );

/** G: no complete delivery needed. Today's claim, F obeys something and is close in each project. */
export const guarded = (f: Arm, s: Arm) =>
  measured(f, s) &&
  sum(f.flat().map((r) => r.final)) > 0 &&
  closeEverywhere(f, s) &&
  claimsToday(f, s);

/** ML: M plus the mean-loss limit in each project. */
export const minimalClose = (f: Arm, s: Arm) =>
  closeEverywhere(f, s) && minimal(f, s);

/** N: M without asking S to deliver anything. */
export const loose = (f: Arm, s: Arm) =>
  measured(f, s) &&
  delivered(f.flat()) >= Math.max(1, delivered(s.flat())) &&
  claimsToday(f, s);

/**
 * D: the direct swap. Today's duel conditions, read with F made almost free, and cost per delivery
 * in place of cost per run.
 */
export const swapped = (f: Arm, s: Arm) => {
  const [nf, ns] = [delivered(f.flat()), delivered(s.flat())];
  const free = f.map((list) => list.map((r) => ({ ...r, usd: 1e-9 }))) as Arm;
  return (
    measured(f, s) &&
    nf > 0 &&
    ns > 0 &&
    claimsToday(free, s) &&
    5 * cost(f.flat()) * ns <= 4 * cost(s.flat()) * nf
  );
};

/** C: the relative candidate of #384. "Excess collapses" read here as more 0% runs than S. */
export const candidate = (f: Arm, s: Arm) => {
  const [nf, ns] = [delivered(f.flat()), delivered(s.flat())];
  return (
    complete(f, s) &&
    measured(f, s) &&
    nf > 0 &&
    ns > 0 &&
    closeEverywhere(f, s) &&
    nf >= ns - 1 &&
    collapsed(f.flat()) <= collapsed(s.flat()) &&
    5 * cost(f.flat()) * ns <= 4 * cost(s.flat()) * nf
  );
};
/** C4: C with at least 4 of 5 deliveries of F in each project. */
export const withFloor = (f: Arm, s: Arm) =>
  candidate(f, s) && f.every((list) => delivered(list) >= 4);
