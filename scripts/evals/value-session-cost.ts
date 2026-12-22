import { readFile } from 'node:fs/promises';
import { match, P } from 'ts-pattern';
import {
  claudeRequests,
  claudeUsage,
  reconcileRequests,
} from './adapters/claude';
import { object } from './adapters/native';
import type { AdapterResult, Usage } from './contracts';
import { deriveCost, type Pricing } from './pricing';

/** The last event of a CLI output that reached its end, an error included. */
function endOf(stdout: string): Record<string, unknown> | null {
  for (const line of stdout.split('\n').reverse())
    try {
      const event = object(JSON.parse(line));
      if (event?.type === 'result') return event;
    } catch {
      // A line cut in the middle.
    }
  return null;
}
/** The adapter drops the usage of a session that ended in error; the raw output still has it. */
async function usageOf({ usage, evidence }: AdapterResult): Promise<Usage> {
  const log = evidence.find((path) => path.endsWith('stdout.log'));
  if (usage.byModel || !log) return usage;
  const stdout = await readFile(log, 'utf8');
  const end = endOf(stdout);
  if (!end) return usage;
  const told = claudeUsage(end.modelUsage, 'claude.result.modelUsage');
  return {
    ...told,
    requests: reconcileRequests(claudeRequests(stdout), told.byModel),
  };
}
interface Cost {
  costUsd: number;
  /** Whether something the session spent was not measured. */
  partial: boolean;
  /** What to fix before any other session is paid for. */
  problem?: string;
}
/** Where the price of a request is uncertain, the dearer one: it only weighs on the arms with Haiku. */
function costOf(usage: Usage, pricing: Pricing): Cost {
  return match(deriveCost(usage, pricing))
    .with({ status: 'available' }, ({ expensive, lowerBound }) => ({
      costUsd: expensive,
      partial: lowerBound,
    }))
    .with(
      { reason: P.string.startsWith('model_without_price') },
      ({ reason }) => ({ costUsd: 0, partial: true, problem: reason }),
    )
    .otherwise(() =>
      // The totals and the requests disagree: what the requests show was spent.
      usage.byModel
        ? costOf({ ...usage, byModel: undefined }, pricing)
        : { costUsd: 0, partial: true },
    );
}
/** What a session cost, however it ended (#364). */
export const sessionCost = async (
  result: AdapterResult,
  pricing: Pricing,
): Promise<Cost> => costOf(await usageOf(result), pricing);
