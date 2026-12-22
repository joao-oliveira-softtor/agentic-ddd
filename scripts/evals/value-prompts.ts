import type { Arm } from './value-starters';
import type { Stage } from './value-runner';

/** What the long sessions of a stage are asked. */
export interface StagePrompts {
  prepare: string;
  secondLook: string;
}
/** In the arms where Haiku works on what Sonnet prepared. */
export interface WorkPrompts extends StagePrompts {
  /** Before the text of the task, which the runner appends. */
  work: string;
}
/** Each text goes to the model as it is; the runner only appends facts of the run. */
export type Prompts = Record<
  Extract<Arm, 'S' | 'H'>,
  Record<Stage, StagePrompts>
> &
  Record<Extract<Arm, 'P' | 'F'>, Record<Stage, WorkPrompts>>;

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
const plan: Record<Stage, WorkPrompts> = {
  build: {
    prepare:
      'PROVISIONAL. Write the shared code of docs/requirements.md and one file per task: work/NN-name.md, with a line "depends:" and a line "check:".',
    work: 'PROVISIONAL. Do this task. End with {"status":"done"} or {"status":"blocked"}.',
    secondLook:
      'PROVISIONAL. Compare the system with docs/requirements.md, fix the plan and list in work/redo.txt what to redo.',
  },
  change: {
    prepare:
      'PROVISIONAL. Plan docs/change.md: new files work/NN-name.md, and in work/redo.txt the tasks to redo.',
    work: 'PROVISIONAL. Do this task. End with {"status":"done"} or {"status":"blocked"}.',
    secondLook:
      'PROVISIONAL. Compare the system with docs/change.md, fix the plan and list in work/redo.txt what to redo.',
  },
};
const items: Record<Stage, WorkPrompts> = {
  build: {
    prepare:
      'PROVISIONAL. Read .claude/skills/agentic-ddd/SKILL.md. Write the proposal, the declarations and the wiring of docs/requirements.md, and compile.',
    work: 'PROVISIONAL. Do this item.',
    secondLook:
      'PROVISIONAL. Compare the system with docs/requirements.md, fix the declarations, compile and list in work/redo.txt the items to redo.',
  },
  change: {
    prepare:
      'PROVISIONAL. Write the proposal and the declarations of docs/change.md, compile and list in work/redo.txt the items to redo.',
    work: 'PROVISIONAL. Do this item.',
    secondLook:
      'PROVISIONAL. Compare the system with docs/change.md, fix the declarations, compile and list in work/redo.txt the items to redo.',
  },
};
export const PROVISIONAL_PROMPTS: Prompts = {
  S: alone,
  H: alone,
  P: plan,
  F: items,
};
