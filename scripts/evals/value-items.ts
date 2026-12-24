import { appendFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { z } from 'zod';
import { parseProposal } from '../../src/compiler/changes/proposal';
import { clip, orchestrate, type Executor, type Gates } from '../orchestrate';
import type { ProcessResult } from './contracts';
import { listFiles } from './value-files';
import type { TextPrompts } from './value-prompts';
import type { Run } from './value-runner';
import { MODULE_TEXT } from './value-starters';
import { makeCode, methodsOf, staleTests, typecheck } from './value-text';
import {
  CHECK_FAILED,
  readWritten,
  REDO,
  unchecked,
  verdictOf,
  type Outcome,
  type Outcomes,
  type TaskList,
  type Tasks,
  type WorkStep,
} from './value-work';

/**
 * The tasks of F (#366): the items of the framework. Every command of the framework loads code a model
 * wrote, so all of them run in the closed area; the harness only reads what they print.
 */
const statusReport = z.object({
  items: z.array(
    z.object({
      id: z.string(),
      layer: z.string(),
      dependsOn: z.array(z.string()),
      baseState: z.string(),
      obligations: z.array(z.string()),
      source: z.string(),
    }),
  ),
});
type Item = z.infer<typeof statusReport>['items'][number];
const changeReport = z.object({ status: z.string() });
/** What a command printed as JSON; `null` when it is something else. */
function reportOf<T>(schema: z.ZodType<T>, { stdout }: ProcessResult) {
  try {
    // What a file of the project prints when it loads comes first.
    const start = `\n${stdout}`.lastIndexOf('\n{\n');
    return schema.parse(JSON.parse(stdout.slice(start)));
  } catch {
    return null;
  }
}

/** With the limit of `orchestrate` a long item would lose its correction. With the criteria, it still fits in the argument of a command. */
const BRIEF_TOKENS = 20_000;

const PROPOSAL = /^changes\/(?:archive\/)?(\d{4})-[^/]+\/proposal\.md$/;
const proposalsOf = async (root: string) =>
  (await listFiles(root)).filter((path) => PROPOSAL.test(path)).sort();

/**
 * `packet` leaves out the criteria of a change that `compile` archived (#351), and the skill tells the
 * manager to send them along (`references/manager.md`). Here the script does it.
 */
async function archivedCriteria(root: string, item: Item): Promise<string> {
  const ids = [item.id, ...item.obligations];
  const archived = (await proposalsOf(root))
    .filter((path) => path.startsWith('changes/archive/'))
    .reverse();
  const sections: string[] = [];
  for (const path of archived) {
    const raw = await readWritten(root, path);
    const { proposal } = parseProposal(
      raw,
      basename(dirname(path)),
      path,
      true,
    );
    for (const c of proposal?.acceptance ?? [])
      if (!c.manual && c.covers.some((id) => ids.includes(id)))
        sections.push(
          `### criterion:${proposal!.id}/${c.id}\n\nCovers: ${c.covers.join(', ')}\nGiven: ${c.given}\nWhen: ${c.when}\nThen: ${c.then}\n`,
        );
  }
  return sections.length
    ? `\n## Criteria of archived changes\n\nNewest change first. Where two disagree, the newest holds.\n\n${sections.join('\n')}`
    : '';
}

/** Whether a returned item tells of a method, as `Visit.leave`, that its `uses` lacks (#355). */
export function namesMissingUse(
  text: string,
  { dependsOn }: Pick<Item, 'dependsOn'>,
  items: readonly Pick<Item, 'id' | 'obligations'>[],
) {
  if (!/\buses\b/i.test(text)) return false;
  const ids = items.map((i) => i.id);
  const declared = items.flatMap((i) => [i.id, ...i.obligations]);
  return [...text.matchAll(/\w+\.\w+/g)].some(([name]) => {
    const method = declared.find(
      (id) => id.toLowerCase() === `method:${name}`.toLowerCase(),
    );
    if (!method) return false;
    // A static method is not an item: it comes with its entity.
    const item = ids.includes(method)
      ? method
      : method.replace(/^method:(\w+)\..*/, 'entity:$1');
    return !dependsOn.includes(item);
  });
}

const agentic = (run: Run, name: string, ...args: string[]) =>
  run.command(name, ['bun', 'run', '--silent', 'agentic', ...args]);
/** The report for people goes to the error output, and the one for programs to the other. */
const verdict = (result: ProcessResult) =>
  verdictOf([{ ...result, stdout: '' }]);

/** The items of the project, and which of them `status` last said are done. */
interface Known {
  items: Item[];
  done: string[];
  /** What is left of the last text: why it did not become code, or what the typecheck says of no item. */
  ofText?: string;
  /** What the last text broke in each item, until Haiku is told. */
  broken: Map<string, string>;
}
async function readStatus(run: Run, known: Known, ...args: string[]) {
  const result = await agentic(run, 'status', 'status', '--json', ...args);
  const report = reportOf(statusReport, result);
  if (report) known.items = report.items;
  return { report, said: verdictOf([result]).output };
}
async function readItems(
  run: Run,
  known: Known,
  outcomes: Outcomes,
): Promise<TaskList> {
  const { report, said } = await readStatus(run, known);
  const has = (...states: string[]) =>
    known.items.filter((i) => states.includes(i.baseState)).map((i) => i.id);
  if (report) {
    known.done = has('done');
    return {
      tasks: tasksOf(known, known.done, outcomes),
      problem: known.ofText,
    };
  }
  // One test that does not load is enough. The declarations still tell the items, or the last list does.
  const declared = (await readStatus(run, known, '--static')).report;
  // Without its tests nothing is `done`, but a body that is gone shows.
  const there = declared
    ? has('covered', 'done')
    : known.items.map((i) => i.id);
  return {
    tasks: tasksOf(known, there, outcomes),
    problem: [known.ofText, said].filter(Boolean).join('\n\n'),
  };
}
const tasksOf = (
  { items, done }: Known,
  there: readonly string[],
  outcomes: Outcomes,
) =>
  items.map(({ id, dependsOn }) => ({
    id,
    dependsOn,
    finished:
      there.includes(id) && (outcomes.get(id)?.finished ?? done.includes(id)),
  }));

/** One item in the hands of `orchestrate`, which throws both what stops the run and what is wrong with the item. */
interface Trial {
  run: Run;
  item: Item;
  step: WorkStep;
  outcome?: Outcome;
  stopped?: boolean;
}
async function orStop<T>(trial: Trial, work: Promise<T>) {
  try {
    return await work;
  } catch (error) {
    trial.stopped = true;
    throw error;
  }
}
const executorOf = (
  trial: Trial,
  promptOf: (brief: string) => string,
  returned: (text: string) => void,
): Executor => ({
  async run({ brief, facts }) {
    const answer = await orStop(
      trial,
      trial.run.session({
        step: trial.step,
        model: 'haiku',
        name: trial.item.id,
        prompt: promptOf(brief),
        mayWrite: (path) =>
          path === facts.sourcePath ||
          path.endsWith('.test.ts') ||
          // For now, and until the wiring has a session of its own (#419).
          path === 'src/app.ts',
      }),
    );
    const left = unchecked(answer);
    if (left) trial.outcome = left;
    if (answer && left) returned(answer.finalText!);
    return {
      // Whatever else the model answers, `verify` decides.
      status: left ? 'blocked' : 'done',
      inputTokens: null,
      outputTokens: null,
      durationMs: answer?.durationMs ?? 0,
      diagnostic: null,
    };
  },
});
const gatesOf = (trial: Trial, packet: string): Gates => ({
  packet: () => Promise.resolve(packet),
  // The runner already undoes what is outside the item, and Haiku has no level above it.
  snapshot: () => Promise.resolve(null),
  restore: () => Promise.resolve(),
  diff: () => Promise.resolve(''),
  async verify({ specHash }) {
    const { id } = trial.item;
    const args = ['verify', '--item', id, '--spec-hash', specHash];
    const { passed, output } = verdict(
      await orStop(trial, agentic(trial.run, `${id}-verify`, ...args)),
    );
    trial.outcome = passed
      ? { finished: true }
      : { finished: false, why: CHECK_FAILED, detail: output };
    return { passed, report: output };
  },
});

async function attempt(
  trial: Trial,
  workPrompt: string,
  returned: (text: string) => void,
): Promise<Outcome> {
  const { run, item } = trial;
  const { id, layer, dependsOn } = item;
  const packet = await agentic(run, `${id}-packet`, 'packet', id);
  const { passed, output } = verdict(packet);
  if (!passed)
    return {
      finished: false,
      why: 'its packet cannot be made',
      detail: output,
    };
  const criteria = await archivedCriteria(run.root, item);
  const undo = run.mark();
  try {
    await orchestrate({
      waves: [[{ id, layer, dependsOn }]],
      executor: executorOf(
        trial,
        (brief) => `${workPrompt}\n\n${brief}${criteria}`,
        returned,
      ),
      gates: gatesOf(trial, packet.stdout),
      policy: {
        tiers: { [layer]: 'haiku' },
        ladder: ['haiku'],
        retriesPerTier: 1,
      },
      budget: { maxInvocations: 2 },
      maxBriefTokens: BRIEF_TOKENS,
      telemetry: { write: () => {} },
    });
  } catch (error) {
    if (trial.stopped) throw error;
    trial.outcome ??= {
      finished: false,
      why: 'its brief cannot be made',
      detail: String(error),
    };
  }
  const outcome = trial.outcome!;
  if (outcome.finished) return outcome;
  // Code that does not load stops every other item, and nobody else may correct it.
  const loads = verdict(await agentic(run, `${id}-loads`, 'packet', id));
  if (loads.passed) return outcome;
  await undo();
  return {
    ...outcome,
    detail: `Its code did not load, and was undone.\n${loads.output}`,
  };
}

async function verifyChange(run: Run, change: string) {
  // Haiku moves lines, and `verify` refuses generated files that point to the old ones.
  const result = await run.command(`verify-${change}`, [
    'sh',
    '-c',
    `bun run --silent agentic compile >&2; bun run --silent agentic verify ${change}`,
  ]);
  const status = reportOf(changeReport, result)?.status ?? 'no report';
  const output = clip(verdict(result).output);
  await appendFile(
    join(run.outDir, 'verify.jsonl'),
    JSON.stringify({ stage: run.stage, change, status, output }) + '\n',
  );
  return status;
}

/** Tries of Sonnet, after each of its long sessions, to correct a text that did not become code (proposed). */
export const CORRECTIONS = 2;
const BROKEN = 'the text changed, and its code or its tests no longer fit';
const mayPlan = (path: string) => path === MODULE_TEXT || path === REDO;
/** Makes the code from the text, with Sonnet correcting it; `undefined` when nothing is wrong with it at the end. */
async function settleText(run: Run, prompt: string) {
  for (let left = CORRECTIONS; ; left--) {
    const wrong = await makeCode(run);
    if (wrong === undefined || !left) return wrong;
    const answer = await run.session({
      step: 'correct',
      model: 'sonnet',
      prompt: `${prompt}\n\n${clip(wrong)}`,
      mayWrite: mayPlan,
    });
    if (!answer) return wrong;
  }
}
/** What Sonnet left in the text goes to the code, and what that breaks goes to Haiku. */
async function carryOut(
  run: Run,
  known: Known,
  outcomes: Outcomes,
  prompt: string,
): Promise<string[]> {
  const before = (await methodsOf(run.root)).filter((m) => m.written);
  const wrong = await settleText(run, prompt);
  const now = (await methodsOf(run.root)).map((m) => m.name);
  const lost = before.map((m) => m.name).filter((n) => !now.includes(n));
  const old = known.items;
  await readStatus(run, known, '--static');
  const typed = await typecheck(run, known.items);
  const tests = await staleTests(run.root, old, known.items);
  known.broken = new Map(
    [...new Set([...typed.broken.keys(), ...tests.stale.keys()])].map((id) => [
      id,
      [typed.broken.get(id), tests.stale.get(id)].filter(Boolean).join('\n'),
    ]),
  );
  for (const [id, detail] of known.broken)
    outcomes.set(id, { finished: false, why: BROKEN, detail });
  const left = [...typed.left, ...tests.left];
  // It goes to the second look, and the work before it may have solved it.
  const after = 'What did not fit the text just after it became code:';
  known.ofText =
    [wrong ?? [], left.length ? [after, ...left] : []].flat().join('\n') ||
    undefined;
  await appendFile(
    join(run.outDir, 'text.jsonl'),
    JSON.stringify({
      stage: run.stage,
      wrong,
      lost,
      broken: [...known.broken.keys()],
      left,
    }) + '\n',
  );
  return lost;
}

export interface Items extends Tasks {
  /** `verify` of every change of the stage that ends. */
  verifyChanges(): Promise<void>;
  /** Whether it said `done` for all those of the last stage, and there was one. */
  readonly verifyDone: boolean;
  /** Items returned for a missing `uses`. */
  readonly missingUses: number;
  /** Written bodies that the text took away. */
  readonly lostBodies: number;
}
export function frameworkItems(
  run: Run,
  prompts: () => TextPrompts,
  outcomes: Outcomes,
): Items {
  const known: Known = { items: [], done: [], broken: new Map() };
  let verifyDone = false;
  const missingUses = new Set<string>();
  const verified = new Set<string>();
  let lostBodies = 0;
  return {
    plan: {
      mayWrite: mayPlan,
      async carryOut() {
        const { correct } = prompts();
        lostBodies += (await carryOut(run, known, outcomes, correct)).length;
      },
    },
    list: (outcomes) => readItems(run, known, outcomes),
    attempt(id, step) {
      const item = known.items.find((i) => i.id === id)!;
      const broken = known.broken.get(id);
      known.broken.delete(id);
      const news = broken
        ? [
            'The text changed, and code or tests of this item no longer fit:',
            broken,
          ]
        : [];
      return attempt(
        { run, item, step },
        [prompts().work, ...news].join('\n\n'),
        (text) => {
          if (namesMissingUse(text, item, known.items)) missingUses.add(id);
        },
      );
    },
    async verifyChanges() {
      const statuses: string[] = [];
      for (const path of await proposalsOf(run.root)) {
        const change = PROPOSAL.exec(path)![1]!;
        if (verified.has(change)) continue;
        verified.add(change);
        statuses.push(await verifyChange(run, change));
      }
      verifyDone = statuses.length > 0 && statuses.every((s) => s === 'done');
    },
    get verifyDone() {
      return verifyDone;
    },
    get missingUses() {
      return missingUses.size;
    },
    get lostBodies() {
      return lostBodies;
    },
  };
}
