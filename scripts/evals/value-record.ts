import { z } from 'zod';

/** One model session. `cutByTime` says that `costUsd` and `durationMs` hold only the measured part. */
const session = z.strictObject({
  stage: z.enum(['build', 'change']),
  /** `correct`, only in F: the text did not become code, and Sonnet gets the message (#418). */
  step: z.enum(['prepare', 'correct', 'work', 'second-look', 'redo']),
  model: z.enum(['sonnet', 'haiku']),
  costUsd: z.number().nonnegative(),
  durationMs: z.number().nonnegative(),
  cutByTime: z.boolean(),
});
const run = z.strictObject({
  project: z.string().min(1),
  run: z.int().positive(),
  sessions: z.array(session),
});
/** Share of the final code inside function and method bodies that came from a Sonnet session. */
const sonnetShare = z.number().min(0).max(1);

/**
 * What the runner writes about one run (section 4 of the #359 design). It has no score: the judge
 * runs after the last run, so its answers are a separate `score` per stage. A run with no record is missing.
 */
export const runRecord = z.discriminatedUnion('arm', [
  run.extend({ arm: z.literal('S') }),
  run.extend({ arm: z.literal('H') }),
  run.extend({ arm: z.literal('P'), sonnetShare }),
  run.extend({
    arm: z.literal('F'),
    sonnetShare,
    /** Whether `verify` said `done` for every change at the end. */
    verifyDone: z.boolean(),
    /** Items Haiku returned because the declaration lacked a `uses` (#355). */
    missingUses: z.int().nonnegative(),
    /** Files that Sonnet wrote outside its two, code included, each time: all undone. The runs before #418 do not have this number, nor the next. */
    undoneFiles: z.int().nonnegative().optional(),
    /** Written bodies that went away because the text no longer has their method or class. */
    lostBodies: z.int().nonnegative().optional(),
  }),
]);
export type RunRecord = z.infer<typeof runRecord>;

/** The judge's answer for one system: whether it obeys each rule in force, by rule id. */
export const score = z.record(z.string(), z.boolean());
export type Score = z.infer<typeof score>;
