import { realpath } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { match } from 'ts-pattern';
import {
  campaignConfig,
  checkHarness,
  cliAdapter,
  loadCampaign,
  openCampaign,
  playerOf,
  scheduleOf,
  tokenOf,
  type Means,
} from './value-bench';
import {
  alone,
  conduct,
  lossesOf,
  nameOf,
  note,
  readJournal,
  stateOf,
  stopBefore,
  type State,
} from './value-campaign';
import { endCampaign } from './value-closed';
import { readJson } from './value-evidence';
import {
  exportFor,
  judge,
  leftIn,
  practiceOf,
  read,
  recorded,
} from './value-finish';
import { openingText } from './value-opening';
import { PROMPTS } from './value-prompts';
import { orderFrom, parseOrder } from './value-schedule';

/** The commands of the operator (#397), who sees only the status and the cost of each run. */
const REPOSITORY = resolve(import.meta.dir, '../..');
const USAGE = `bun run evals:value <command>
  order --seed <64 hex>                      prints order.json, from a seed that is already public
  open --campaign <new folder> --config <campaign.json> --sealed <folder> --work <new folder> --cli <file> --token <file>
  conduct --campaign <folder> [--despite-window]
  status --campaign <folder>
  practice --campaign <folder>                                what the sessions on the public sample started with
  allow --campaign <folder> --reason <the owner's answer> [--budget-usd <n>] [--losses-per-arm <n>]
  end --campaign <folder> --reason <the owner's answer>       no run after this
  judge --campaign <folder>                                   shows no score
  export --campaign <folder> --out <new folder>               the systems for the readers
  read --campaign <folder> [--findings <file>]                what the readers found: a campaign needs it
  close --campaign <folder> [--out <the exported folder>]     looks for the token and for what was left behind`;

/** What the commands work with; a test gives its own. */
export interface Tools {
  repository: string;
  means: (cli: string, token: string) => Promise<Means>;
  /** The SHA-256 of the sealed files, by path. */
  sealed: () => Promise<Means['sealed']>;
}
const sealed = async () =>
  (await readJson(
    join(REPOSITORY, 'evals/value-sealed/fingerprints.json'),
  )) as Means['sealed'];
const TOOLS: Tools = {
  repository: REPOSITORY,
  means: async (cli, token) => ({
    adapter: cliAdapter(cli, token),
    prompts: PROMPTS,
    sealed: await sealed(),
  }),
  sealed,
};

export function statusText(state: State): string {
  const usd = (n: number) => `US$ ${n.toFixed(2)}`;
  const lines = state.places.map(({ number, slot, ...place }) => {
    const status = place.finished
      ? 'finished'
      : place.missing
        ? 'missing'
        : place.open !== undefined
          ? 'open'
          : 'to do';
    const spent = [...place.lost, place.finished].map(
      (e) => e?.measuredUsd ?? 0,
    );
    const losses = place.lost.map((e) => `; lost: ${e.cause}`).join('');
    return `${number}. ${nameOf(slot)}: ${status}, ${usd(spent.reduce((a, b) => a + b, 0))}${losses}`;
  });
  const arms = (['F', 'P', 'S', 'H'] as const).map(
    (arm) => `${arm} ${lossesOf(state, arm)}`,
  );
  return [
    ...lines,
    `Lost runs by team: ${arms.join(', ')} (stops above ${state.lossesPerArm})`,
    `Measured ${usd(state.measuredUsd)}; counted for the budget ${usd(state.countedUsd)} of ${usd(state.budgetUsd)}`,
    ...(state.ended ? [`Ended: ${state.ended}`] : []),
  ].join('\n');
}

const options = {
  campaign: { type: 'string' },
  config: { type: 'string' },
  sealed: { type: 'string' },
  work: { type: 'string' },
  cli: { type: 'string' },
  token: { type: 'string' },
  seed: { type: 'string' },
  reason: { type: 'string' },
  out: { type: 'string' },
  findings: { type: 'string' },
  'budget-usd': { type: 'string' },
  'losses-per-arm': { type: 'string' },
  'despite-window': { type: 'boolean' },
} as const;
type Flags = Partial<Record<keyof typeof options, string | boolean>>;
const textOf = (flags: Flags, name: keyof typeof options) => {
  const value = flags[name];
  if (typeof value !== 'string' || !value)
    throw Error(`--${name} is missing\n${USAGE}`);
  return value;
};

/** The checkout must be clean, so a file that git knows was committed, and says who authorized it. */
async function readCommitted(repository: string, path: string) {
  const known = ['git', 'ls-files', '--error-unmatch', '--', path];
  if (Bun.spawnSync(known, { cwd: repository }).exitCode !== 0)
    throw Error(`value campaign: ${path} was not committed`);
  return readJson(path);
}
async function open(flags: Flags, { repository, means }: Tools) {
  const path = await realpath(textOf(flags, 'config'));
  const written = (await readCommitted(repository, path)) as { kind?: string };
  // The order is a file of its own: it is written after the signature.
  const config =
    written.kind === 'campaign'
      ? {
          ...written,
          order: parseOrder(
            await readCommitted(repository, join(dirname(path), 'order.json')),
          ),
        }
      : written;
  const folder = resolve(textOf(flags, 'campaign'));
  const place = {
    repository,
    sealed: await realpath(textOf(flags, 'sealed')),
    work: resolve(textOf(flags, 'work')),
    cli: await realpath(textOf(flags, 'cli')),
    token: resolve(textOf(flags, 'token')),
  };
  const token = await tokenOf(place, folder);
  await openCampaign(
    folder,
    campaignConfig.parse(config),
    place,
    await means(place.cli, token),
  );
  console.log('Open. Nothing was paid for yet.');
}

/** The first signal stops between two runs, and the next one stops now. */
function listen(abort: AbortController) {
  let askedAt = Infinity;
  const onSignal = () => {
    // One Ctrl-C can arrive twice: from the terminal and from `bun run`.
    if (performance.now() - askedAt > 2000)
      abort.abort('stopped by the operator');
    if (askedAt === Infinity)
      console.log(
        'Stopping after this run. Asking again stops now, and loses the run.',
      );
    askedAt = Math.min(askedAt, performance.now());
  };
  process.on('SIGINT', onSignal).on('SIGTERM', onSignal);
  return {
    asked: () => askedAt < Infinity,
    close: () => process.off('SIGINT', onSignal).off('SIGTERM', onSignal),
  };
}
async function conductCampaign(
  folder: string,
  despiteWindow: boolean,
  { repository, means }: Tools,
) {
  const campaign = await loadCampaign(folder);
  await checkHarness(campaign, repository);
  const token = await tokenOf(campaign.place, folder);
  const abort = new AbortController();
  const signals = listen(abort);
  try {
    const stop = await conduct({
      folder,
      schedule: scheduleOf(campaign.config),
      play: await playerOf(
        campaign,
        await means(campaign.place.cli, token),
        abort.signal,
      ),
      stopping: signals.asked,
      despiteWindow,
      say: (line) => console.log(line),
    });
    console.log(stop.text);
    return stop.why === 'complete' ? 0 : 3;
  } finally {
    signals.close();
  }
}

const stateIn = async (folder: string) =>
  stateOf(
    scheduleOf((await loadCampaign(folder)).config),
    await readJournal(folder),
  );
const pathOf = (path: string | boolean | undefined) =>
  typeof path === 'string' ? resolve(path) : undefined;
const allow = (folder: string, flags: Flags) =>
  alone(folder, async () => {
    const { budgetUsd, lossesPerArm } = await stateIn(folder);
    await note(folder, {
      event: 'allowed',
      reason: textOf(flags, 'reason'),
      budgetUsd: Number(flags['budget-usd'] ?? budgetUsd),
      lossesPerArm: Number(flags['losses-per-arm'] ?? lossesPerArm),
    });
  });

export async function main(
  argv: readonly string[],
  tools: Tools = TOOLS,
): Promise<number> {
  const { values, positionals } = parseArgs({
    args: [...argv],
    options,
    allowPositionals: true,
  });
  const flags: Flags = values;
  const folder = () => realpath(textOf(flags, 'campaign'));
  return match(positionals.join(' '))
    .with('order', () => {
      const seed = textOf(flags, 'seed');
      const order = parseOrder(orderFrom({ rule: 'draw', seed }));
      console.log(JSON.stringify(order, null, 2));
      return 0;
    })
    .with('open', async () => {
      await open(flags, tools);
      return 0;
    })
    .with('conduct', async () =>
      conductCampaign(await folder(), flags['despite-window'] === true, tools),
    )
    .with('status', async () => {
      console.log(statusText(await stateIn(await folder())));
      return 0;
    })
    .with('practice', async () => {
      const campaign = await folder();
      const openings = await practiceOf(campaign, await loadCampaign(campaign));
      console.log(openingText(openings));
      if (stopBefore(await stateIn(campaign))?.why === 'practice')
        await alone(campaign, () => note(campaign, { event: 'practice' }));
      return 0;
    })
    .with('allow', async () => {
      await allow(await folder(), flags);
      return 0;
    })
    .with('end', async () => {
      const campaign = await folder();
      await endCampaign(
        recorded(campaign, await loadCampaign(campaign)),
        textOf(flags, 'reason'),
      );
      return 0;
    })
    .with('judge', async () => {
      const campaign = await folder();
      const { signal } = new AbortController();
      const say = (line: string) => console.log(line);
      await judge(campaign, await loadCampaign(campaign), tools, signal, say);
      return 0;
    })
    .with('export', async () => {
      const campaign = await folder();
      const out = resolve(textOf(flags, 'out'));
      const count = await exportFor(
        campaign,
        await loadCampaign(campaign),
        out,
      );
      console.log(`${count} systems in ${out}`);
      return 0;
    })
    .with('read', async () => {
      const campaign = await folder();
      const findings = pathOf(flags.findings);
      const path = await read(
        campaign,
        await loadCampaign(campaign),
        tools,
        findings,
      );
      console.log(`Written in ${path}`);
      return 0;
    })
    .with('close', async () => {
      const campaign = await folder();
      const out = pathOf(flags.out);
      const left = await leftIn(campaign, await loadCampaign(campaign), out);
      console.log(left.join('\n') || 'Nothing was left behind.');
      return left.length ? 1 : 0;
    })
    .otherwise(() => {
      console.error(USAGE);
      return 2;
    });
}
if (import.meta.main)
  process.exitCode = await main(process.argv.slice(2)).catch(
    (error: unknown) => {
      console.error(String(error));
      return 1;
    },
  );
