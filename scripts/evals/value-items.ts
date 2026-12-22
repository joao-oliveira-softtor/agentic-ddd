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
    return schema.parse(JSON.parse(stdout));
  } catch {
    return null;
  }
}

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

/** Whether a returned item names the `uses` of its declaration as what is missing (#355). */
export const namesUses = (text: string) =>
  /[`'"]uses[`'"]|\buses\b.{0,60}(declar|list|depend|miss|lack|includ)|(declar|list|depend|miss|lack|includ).{0,60}\buses\b/is.test(
    text,
  );

export interface Items extends Tasks {
  /** `verify` of every change, after a stage. */
  verifyChanges(): Promise<void>;
  /** Whether the last `verifyChanges` said `done` for all, and there was one. */
  readonly verifyDone: boolean;
  /** Items returned for a missing `uses`. */
  readonly missingUses: number;
}
export function frameworkItems(run: Run, workPrompt: () => string): Items {
  let items: Item[] = [];
  let verifyDone = false;
  const missingUses = new Set<string>();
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
            prompt: `${workPrompt()}\n\n${brief}`,
            mayWrite: (path) =>
              path === facts.sourcePath || path.endsWith('.test.ts'),
          }),
        );
        const left = unchecked(answer);
        if (left) state.outcome = left;
        if (answer && saysBlocked(answer) && namesUses(answer.finalText!))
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
      packet: () => Promise.resolve(packet.stdout + criteria),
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
      const result = await agentic('status', 'status', '--json');
      const report = reportOf(statusReport, result);
      if (!report) return { tasks: [], problem: verdict(result).output };
      ({ items } = report);
      return {
        tasks: items.map(({ id, dependsOn, baseState }) => ({
          id,
          dependsOn,
          finished:
            baseState === 'done' && outcomes.get(id)?.finished !== false,
        })),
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
        const result = await agentic(`verify-${change}`, 'verify', change);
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
