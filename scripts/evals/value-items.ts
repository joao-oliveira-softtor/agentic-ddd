import { appendFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { z } from 'zod';
import { parseProposal } from '../../src/compiler/changes/proposal';
import { clip, orchestrate, type Executor, type Gates } from '../orchestrate';
import type { ProcessResult } from './contracts';
import { listFiles } from './value-files';
import type { Run } from './value-runner';
import {
  CHECK_FAILED,
  readWritten,
  saysBlocked,
  unchecked,
  verdictOf,
  type Outcome,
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
export const namesMissingUse = (
  text: string,
  { dependsOn }: Pick<Item, 'dependsOn'>,
  ids: readonly string[],
) =>
  /\buses\b/i.test(text) &&
  [...text.matchAll(/\w+\.\w+/g)].some(([name]) => {
    const isIt = (id: string) =>
      id.toLowerCase() === `method:${name}`.toLowerCase();
    return ids.some(isIt) && !dependsOn.some(isIt);
  });

export interface Items extends Tasks {
  /** `verify` of every change of the stage that ends. */
  verifyChanges(): Promise<void>;
  /** Whether it said `done` for all those of the last stage, and there was one. */
  readonly verifyDone: boolean;
  /** Items returned for a missing `uses`. */
  readonly missingUses: number;
}
export function frameworkItems(run: Run, workPrompt: () => string): Items {
  let items: Item[] = [];
  /** What `status` last said is done. */
  let done: string[] = [];
  let verifyDone = false;
  const missingUses = new Set<string>();
  const verified = new Set<string>();
  const agentic = (name: string, ...args: string[]) =>
    run.command(name, ['bun', 'run', '--silent', 'agentic', ...args]);
  /** The report for people goes to the error output, and the one for programs to the other. */
  const verdict = (result: ProcessResult) =>
    verdictOf([{ ...result, stdout: '' }]);

  async function attempt(item: Item, step: WorkStep): Promise<Outcome> {
    const { id, layer, dependsOn } = item;
    const packet = await agentic(`${id}-packet`, 'packet', id);
    const made = verdict(packet);
    if (!made.passed)
      return {
        finished: false,
        why: 'its packet cannot be made',
        detail: made.output,
      };
    const criteria = await archivedCriteria(run.root, item);
    // `orchestrate` throws both what stops the run and what is wrong with the item.
    const state: { outcome?: Outcome; stopped?: boolean } = {};
    const orStop = async <T>(work: Promise<T>) => {
      try {
        return await work;
      } catch (error) {
        state.stopped = true;
        throw error;
      }
    };
    const executor: Executor = {
      async run({ brief, facts }) {
        const answer = await orStop(
          run.session({
            step,
            model: 'haiku',
            name: id,
            prompt: `${workPrompt()}\n\n${brief}${criteria}`,
            mayWrite: (path) =>
              path === facts.sourcePath || path.endsWith('.test.ts'),
          }),
        );
        const left = unchecked(answer);
        if (left) state.outcome = left;
        if (
          answer &&
          saysBlocked(answer) &&
          namesMissingUse(
            answer.finalText!,
            item,
            items.map((i) => i.id),
          )
        )
          missingUses.add(id);
        return {
          // Whatever else the model answers, `verify` decides.
          status: left ? 'blocked' : 'done',
          inputTokens: null,
          outputTokens: null,
          durationMs: answer?.durationMs ?? 0,
          diagnostic: null,
        };
      },
    };
    const gates: Gates = {
      packet: () => Promise.resolve(packet.stdout),
      // The runner already undoes what is outside the item, and Haiku has no level above it.
      snapshot: () => Promise.resolve(null),
      restore: () => Promise.resolve(),
      diff: () => Promise.resolve(''),
      async verify({ specHash }) {
        const args = ['verify', '--item', id, '--spec-hash', specHash];
        const { passed, output } = verdict(
          await orStop(agentic(`${id}-verify`, ...args)),
        );
        state.outcome = passed
          ? { finished: true }
          : { finished: false, why: CHECK_FAILED, detail: output };
        return { passed, report: output };
      },
    };
    try {
      await orchestrate({
        waves: [[{ id, layer, dependsOn }]],
        executor,
        gates,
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
      if (state.stopped) throw error;
      state.outcome ??= {
        finished: false,
        why: 'its brief cannot be made',
        detail: String(error),
      };
    }
    return state.outcome!;
  }

  return {
    async list(outcomes) {
      const listed = async (...args: string[]) => {
        const result = await agentic('status', 'status', '--json', ...args);
        const report = reportOf(statusReport, result);
        if (report) ({ items } = report);
        return { report, said: verdictOf([result]).output };
      };
      const { report, said } = await listed();
      if (report)
        done = items.filter((i) => i.baseState === 'done').map((i) => i.id);
      // One test that does not load is enough. The declarations still tell the items, or the last list does.
      const declared = report ?? (await listed('--static')).report;
      const isFinished = ({ id, baseState }: Item) => {
        const ended = outcomes.get(id)?.finished ?? done.includes(id);
        if (report) return ended && done.includes(id);
        // Without its tests nothing is `done`, but a body that is gone shows.
        return ended && (!declared || ['covered', 'done'].includes(baseState));
      };
      return {
        tasks: items.map((item) => ({
          id: item.id,
          dependsOn: item.dependsOn,
          finished: isFinished(item),
        })),
        ...(report ? {} : { problem: said }),
      };
    },
    attempt: (id, step) =>
      attempt(
        items.find((i) => i.id === id)!,
        step,
      ),
    async verifyChanges() {
      const statuses: string[] = [];
      for (const path of await proposalsOf(run.root)) {
        const change = PROPOSAL.exec(path)![1]!;
        if (verified.has(change)) continue;
        verified.add(change);
        // Haiku moves lines, and `verify` refuses generated files that point to the old ones.
        const result = await run.command(`verify-${change}`, [
          'sh',
          '-c',
          `bun run --silent agentic compile >&2; bun run --silent agentic verify ${change}`,
        ]);
        const status = reportOf(changeReport, result)?.status ?? 'no report';
        statuses.push(status);
        const { output } = verdict(result);
        await appendFile(
          join(run.outDir, 'verify.jsonl'),
          JSON.stringify({
            stage: run.stage,
            change,
            status,
            output: clip(output),
          }) + '\n',
        );
      }
      verifyDone = statuses.length > 0 && statuses.every((s) => s === 'done');
    },
    get verifyDone() {
      return verifyDone;
    },
    get missingUses() {
      return missingUses.size;
    },
  };
}
