import type { Arm } from './value-starters';
import type { Stage } from './value-runner';

/** What the long sessions of a stage are asked. */
export interface StagePrompts {
  prepare: string;
  secondLook: string;
}
/** Each text goes to the model as it is; the runner only appends facts of the run. */
export type Prompts = Record<
  Extract<Arm, 'S' | 'H'>,
  Record<Stage, StagePrompts>
>;

/**
 * PROVISIONAL: enough to exercise the runner, and never to be measured. The final texts are task 7 of
 * the #359 design, written by others.
 */
const alone: Record<Stage, StagePrompts> = {
  build: {
    prepare: 'PROVISIONAL. Build the system of docs/requirements.md.',
    secondLook:
      'PROVISIONAL. Compare the system with docs/requirements.md and fix it.',
  },
  change: {
    prepare: 'PROVISIONAL. Apply docs/change.md to the system.',
    secondLook:
      'PROVISIONAL. Compare the system with docs/change.md and fix it.',
  },
};
export const PROVISIONAL_PROMPTS: Prompts = { S: alone, H: alone };
