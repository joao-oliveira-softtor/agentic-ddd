import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import { createClaudeAdapter } from './adapters/claude';
import type { EvalAdapter, PreparedSource } from './contracts';
import { fingerprintOrigin, prepareSource, sha256 } from './isolation';
import { loadPricing, PRICING_PATH } from './pricing';
import { outsideCause } from './value-bill';
import { note, readJournal, type ConductInput } from './value-campaign';
import {
  checkSealed,
  hashOf,
  hashTree,
  readJson,
  readToken,
  writeJson,
} from './value-evidence';
import type { Prompts } from './value-prompts';
import { parseRules } from './value-judge';
import { VALUE_READING } from './value-reading';
import { runProject } from './value-runner';
import {
  campaignSchedule,
  parseOrder,
  pilotSchedule,
  SAMPLE_PROJECT,
  type Slot,
} from './value-schedule';
import {
  loadDocuments,
  prepareStarters,
  startersAt,
  type Starters,
} from './value-starters';

/** What a campaign runs with, fixed when it opens and checked again before any money is spent (#397). */
const sha = z.string().regex(/^[0-9a-f]{64}$/);
const common = {
  /** The owner's; without it nothing runs. */
  authorization: z
    .strictObject({
      by: z.string().min(1),
      date: z.iso.date(),
      budgetUsd: z.number().positive(),
    })
    .nullable(),
  lossesPerArm: z.int().nonnegative(),
  frameworkCommit: z.string().regex(/^[0-9a-f]{40}$/),
  cli: z.strictObject({ version: z.string().min(1), sha256: sha }),
  /** `null` until they are fixed. */
  promptsSha256: sha.nullable(),
  pricingSha256: sha,
};
const project = z.strictObject({
  name: z.string().regex(/^[a-z][a-z0-9]*$/),
  /** One of its four versions. */
  version: z.string().regex(/^[a-z]+$/),
});
export const campaignConfig = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('pilot'),
    ...common,
    projects: z.array(project).min(1).max(2),
    /** Whether F and P run once on the public sample first. */
    practice: z.boolean(),
    /** Whether S runs twice on each project (Q2 of ADR-0017). */
    sonnetAlone: z.boolean().default(false),
  }),
  z.strictObject({
    kind: z.literal('campaign'),
    ...common,
    projects: z.array(project).length(2),
    signed: z.boolean(),
    /** What `order.json` says: `parseOrder` reads it each time. */
    order: z.unknown(),
  }),
]);
export type CampaignConfig = z.infer<typeof campaignConfig>;

/** The folders and files of this machine. */
const place = z.strictObject({
  /** The harness, clean, with the measured commit in its history. */
  repository: z.string(),
  sealed: z.string(),
  /** Everything temporary, and what the projects link to: it lives until the reading. */
  work: z.string(),
  cli: z.string(),
  token: z.string(),
});
export type CampaignPlace = z.infer<typeof place>;
const opened = z.strictObject({
  config: campaignConfig,
  place,
  harness: z.string(),
  bench: z.strictObject({
    source: z.custom<PreparedSource>(
      (s) => typeof (s as PreparedSource)?.frameworkRoot === 'string',
    ),
    starters: z.string(),
    files: sha,
  }),
});
export type Opened = z.infer<typeof opened>;

export function scheduleOf(config: CampaignConfig): Slot[] {
  const names = config.projects.map((p) => p.name);
  if (new Set([...names, SAMPLE_PROJECT]).size !== names.length + 1)
    throw Error('value campaign: two projects have one name');
  return config.kind === 'pilot'
    ? pilotSchedule(names, config.practice, config.sonnetAlone)
    : campaignSchedule(names, parseOrder(config.order));
}
/** Where the documents and the cases of a project are. */
export function projectFolder(
  { config, place }: Pick<Opened, 'config' | 'place'>,
  name: string,
) {
  if (name === SAMPLE_PROJECT)
    return join(place.repository, 'evals/value-sample');
  const { version } = config.projects.find((p) => p.name === name)!;
  return join(place.sealed, name, version);
}

/** What the config must allow before any run. */
export function notAllowed(
  config: CampaignConfig,
  readingSigned: boolean = VALUE_READING.signed,
): string[] {
  const why: string[] = [];
  if (!config.authorization) why.push('the owner authorized no budget');
  if (config.kind === 'campaign' && !config.signed)
    why.push('the campaign is not signed');
  if (config.kind === 'campaign' && !readingSigned)
    why.push('the rules of the reading are not signed');
  return why;
}
/** What the money is spent with. */
export interface Means {
  adapter: EvalAdapter;
  prompts: Prompts;
  /** The SHA-256 of the sealed files, by path. */
  sealed: Readonly<Record<string, string>>;
}
/** What is not as the config fixed it. */
export async function notAsFixed(
  config: CampaignConfig,
  place: CampaignPlace,
  { adapter, prompts, sealed }: Means,
): Promise<string[]> {
  const why: string[] = [];
  if (hashOf(prompts) !== config.promptsSha256)
    why.push('the prompts are not the fixed ones');
  if (sha256(await readFile(PRICING_PATH)) !== config.pricingSha256)
    why.push('the price table is not the fixed one');
  const cli = await adapter.probe();
  if (
    cli.executableSha256 !== config.cli.sha256 ||
    cli.version !== config.cli.version
  )
    why.push(`the CLI is not the fixed one: ${cli.version}`);
  const changed = await checkSealed(place.sealed, sealed);
  if (changed) why.push(changed);
  return why;
}
const refuse = (why: readonly string[]) => {
  if (why.length) throw Error(`value campaign: refused: ${why.join('; ')}`);
};

/** The documents and the cases, each time that they are read. */
export async function refuseSealed(
  { sealed }: CampaignPlace,
  signed: Means['sealed'],
) {
  const changed = await checkSealed(sealed, signed);
  refuse(changed ? [changed] : []);
}

/** All the hashes of the framework and of the packages, which a project keeps using until it is judged. */
const benchFiles = async (source: PreparedSource, starters: string) =>
  hashOf([
    await hashTree(source.frameworkRoot),
    await hashTree(join(starters, 'dependencies')),
  ]);
const campaignPath = (folder: string) => join(folder, 'campaign.json');

/** After the campaign opens, nothing here can be corrected. The error of a sealed file would show a part of it. */
async function unreadable(config: CampaignConfig, place: CampaignPlace) {
  const why: string[] = [];
  for (const name of new Set(scheduleOf(config).map((s) => s.project)))
    try {
      const folder = projectFolder({ config, place }, name);
      await loadDocuments(folder);
      parseRules(await readJson(join(folder, 'cases.json')));
    } catch {
      why.push(`the documents or the cases of ${name} cannot be read`);
    }
  return why;
}
/** Prepares a campaign in a new folder. Nothing is paid for here. */
export async function openCampaign(
  folder: string,
  value: unknown,
  where: CampaignPlace,
  means: Means,
  readingSigned?: boolean,
) {
  const config = campaignConfig.parse(value);
  refuse([
    ...notAllowed(config, readingSigned),
    ...(await notAsFixed(config, where, means)),
    ...(await unreadable(config, where)),
  ]);
  for (const name of [folder, where.work]) await mkdir(name, { mode: 0o700 });
  process.env.TMPDIR = where.work;
  const source = await prepareSource(where.repository, config.frameworkCommit);
  const starters = await prepareStarters(source);
  const campaign: Opened = {
    config,
    place: where,
    harness: await fingerprintOrigin(where.repository),
    bench: {
      source,
      starters: starters.root,
      files: await benchFiles(source, starters.root),
    },
  };
  await writeJson(campaignPath(folder), campaign);
  const { budgetUsd } = config.authorization!;
  await note(folder, {
    event: 'opened',
    campaign: sha256(await readFile(campaignPath(folder))),
    budgetUsd,
    lossesPerArm: config.lossesPerArm,
  });
}
/** The campaign as it was opened; what is temporary goes to its own folder from here on. */
export async function loadCampaign(folder: string): Promise<Opened> {
  const [first] = await readJournal(folder);
  const bytes = await readFile(campaignPath(folder));
  if (first?.event !== 'opened' || first.campaign !== sha256(bytes))
    throw Error('value campaign: campaign.json is not the one that was opened');
  const campaign = opened.parse(await readJson(campaignPath(folder)));
  process.env.TMPDIR = campaign.place.work;
  return campaign;
}
/** The framework and the packages, at the paths the projects know. */
export async function reopenBench({ bench }: Opened): Promise<Starters> {
  const files = await benchFiles(bench.source, bench.starters);
  if (files !== bench.files)
    throw Error('value campaign: the framework or the packages changed');
  return startersAt(bench.source, bench.starters);
}
/** The code that runs and judges, which is in `running`, is the one the campaign opened with. */
export async function checkHarness(
  { place, harness }: Opened,
  running: string,
) {
  if (running !== place.repository)
    throw Error('value campaign: it was opened from another checkout');
  if ((await fingerprintOrigin(place.repository)) !== harness)
    throw Error('value campaign: the harness is not the one that opened it');
}

/** The CLI at its fixed path. */
export const cliAdapter = (executable: string, token: string) =>
  createClaudeAdapter(
    {
      id: 'value',
      adapter: 'claude-cli',
      // Each session names its model; an effort here would reach Haiku, which has none.
      model: 'claude-haiku-5-5',
      authentication: 'oauth-token',
      parameters: {},
    },
    {
      executable,
      credentials: { CLAUDE_CODE_OAUTH_TOKEN: token },
      // `compile` writes a CLAUDE.md for F; no team starts with a file that its prompt does not name.
      env: { CLAUDE_CODE_DISABLE_CLAUDE_MDS: '1' },
    },
  );
/** The token of the file, which must be away from what is kept or shown to a model. */
export const tokenOf = (
  { repository, sealed, work, token }: CampaignPlace,
  folder: string,
) => readToken(token, [repository, sealed, work, folder]);
/** Checks everything again but the harness, and gives what plays a run. */
export async function playerOf(
  campaign: Opened,
  means: Means,
  signal: AbortSignal,
  readingSigned?: boolean,
): Promise<ConductInput['play']> {
  const { config, place } = campaign;
  refuse([
    ...notAllowed(config, readingSigned),
    ...(await notAsFixed(config, place, means)),
  ]);
  const starters = await reopenBench(campaign);
  const pricing = await loadPricing();
  const { adapter, prompts } = means;
  return async ({ arm, project, run }, outDir, beforeSession) => {
    // A campaign takes hours, and the documents are read now.
    await refuseSealed(place, means.sealed);
    return runProject({
      arm,
      project,
      run,
      outDir,
      documents: await loadDocuments(projectFolder(campaign, project)),
      starters,
      prompts,
      pricing,
      outsideFailure: outsideCause,
      signal,
      adapter: {
        probe: () => adapter.probe(),
        async run(request, control) {
          await beforeSession();
          return adapter.run(request, control);
        },
      },
    });
  };
}
