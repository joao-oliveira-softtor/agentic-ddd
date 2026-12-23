import { match } from 'ts-pattern';
import { z } from 'zod';
import { sha256 } from './isolation';
import type { RunRecord } from './value-record';

/** The runs of the pilot and of the campaign (#397): a list, whose order is the order to run. */
type Arm = RunRecord['arm'];
export interface Slot {
  block: number;
  project: string;
  arm: Arm;
  /** The number of the run among those of its team and project. */
  run: number;
}
/** The public sample, where the pilot only sees that the sessions of F and P work. */
export const SAMPLE_PROJECT = 'sample';

/**
 * Where the order inside a block comes from. This is the only place that knows it: the draw is PROPOSED
 * (section A of R04, #378), and the rotation is what the design says.
 */
const orderSource = z.discriminatedUnion('rule', [
  z.strictObject({
    rule: z.literal('draw'),
    /** The `randomness` of the signed round of drand. */
    seed: z.string().regex(/^[0-9a-f]{64}$/),
  }),
  z.strictObject({ rule: z.literal('rotation') }),
]);
export type OrderSource = z.infer<typeof orderSource>;
const TABLE = 'FPSH';
/** The 24 orders of the four teams, in alphabetical order. */
const ORDERS = [...'FHPS']
  .flatMap((a, _, all) =>
    all.flatMap((b) => all.flatMap((c) => all.map((d) => a + b + c + d))),
  )
  .filter((order) => new Set(order).size === 4);
/** The same count as `r04/draw.py`. */
const lineOf = (source: OrderSource, block: number) =>
  match(source)
    .with({ rule: 'draw' }, ({ seed }) => {
      const drawn = BigInt(`0x${sha256(`${seed}:${block}`)}`);
      return ORDERS[Number(drawn % 24n)]!;
    })
    .with({ rule: 'rotation' }, () => {
      const first = (block - 1) % 4;
      return TABLE.slice(first) + TABLE.slice(0, first);
    })
    .exhaustive();

export const BLOCKS = 10;
/** The order of the campaign, written and committed before its first run. */
const orderFile = z.strictObject({
  source: orderSource,
  lines: z.array(z.string()),
});
export type OrderFile = z.infer<typeof orderFile>;
/** For who writes that file; the driver only reads it. */
export const orderFrom = (source: OrderSource): OrderFile => ({
  source,
  lines: Array.from({ length: BLOCKS }, (_, i) => lineOf(source, i + 1)),
});
export function parseOrder(value: unknown): OrderFile {
  const order = orderFile.parse(value);
  if (order.lines.join() !== orderFrom(order.source).lines.join())
    throw Error('value campaign: the order is not the one its source gives');
  return order;
}

/** Odd blocks are of the first project, and even ones of the second. */
export function campaignSchedule(
  projects: readonly string[],
  { lines }: OrderFile,
): Slot[] {
  return lines.flatMap((line, i) =>
    [...line].map((arm) => ({
      block: i + 1,
      project: projects[i % 2]!,
      arm: arm as Arm,
      run: Math.floor(i / 2) + 1,
    })),
  );
}
/** The run a team does in a block has only one number (A.4 of R04). */
export const inItsBlock = (
  { block, project, run }: Slot,
  projects: readonly string[],
) => block === 2 * run - 1 + projects.indexOf(project);

/**
 * P four times and H once on each project, and S twice if the owner wants it (Q2 of ADR-0017). F never runs on
 * them before the signature.
 */
export function pilotSchedule(
  projects: readonly string[],
  practice: boolean,
  sonnetAlone: boolean,
): Slot[] {
  const blocks: Omit<Slot, 'block'>[][] = [];
  if (practice)
    blocks.push(
      (['F', 'P'] as const).map((arm) => ({
        project: SAMPLE_PROJECT,
        arm,
        run: 1,
      })),
    );
  const each: [Arm, number][] = [
    ['P', 1],
    ['P', 2],
    ['P', 3],
    ['P', 4],
    ['H', 1],
  ];
  if (sonnetAlone) each.push(['S', 1], ['S', 2]);
  for (const [arm, run] of each)
    for (const project of projects) blocks.push([{ project, arm, run }]);
  return blocks.flatMap((slots, i) =>
    slots.map((slot) => ({ block: i + 1, ...slot })),
  );
}
