import { readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  checkHarness,
  projectFolder,
  refuseSealed,
  reopenBench,
  scheduleOf,
  type Opened,
} from './value-bench';
import { filesWith, readJson, readToken, writeJson } from './value-evidence';
import {
  closedPath,
  datasetOf,
  judgeCampaign,
  parseFindings,
  fixFindings,
  readDataset,
  readersKey,
  settledIn,
  type Judging,
  type Recorded,
} from './value-closed';
import { exportSystems } from './value-export';
import { parseRules } from './value-judge';
import type { Tools } from './value-main';
import { pilotReport, pilotText } from './value-pilot-report';

/** What the commands do after the last run (#398). No session is started here. */
export const recorded = (folder: string, { config }: Opened): Recorded => ({
  folder,
  schedule: scheduleOf(config),
});
const rulesOf = (campaign: Opened) => async (project: string) =>
  parseRules(
    await readJson(join(projectFolder(campaign, project), 'cases.json')),
  );

/** Without the check of where it is: it is only looked for. */
const tokenIn = ({ token }: Opened['place']) => readToken(token, []);

/** Scores every finished run into the closed folder, and shows no score. */
export async function judge(
  folder: string,
  campaign: Opened,
  { repository, sealed }: Pick<Tools, 'repository' | 'sealed'>,
  signal: AbortSignal,
  say: (line: string) => void,
  /** A rehearsal gives its own. */
  judgeOne?: Judging['judge'],
) {
  await checkHarness(campaign, repository);
  await refuseSealed(campaign.place, await sealed());
  const starters = await reopenBench(campaign);
  await judgeCampaign({
    ...recorded(folder, campaign),
    rulesOf: rulesOf(campaign),
    linkedBy: (arm) => starters.sourceOf(arm).frameworkRoot,
    judge: judgeOne,
    signal,
    say,
  });
}

/** The systems for the readers, who work before anybody sees a score. */
export async function exportFor(folder: string, campaign: Opened, out: string) {
  const { place, bench } = campaign;
  // A team can write its own environment in a file.
  const found = await filesWith(await tokenIn(place), [join(folder, 'runs')]);
  if (found.length)
    throw Error(
      `value campaign: nothing exported, the token is in:\n${found.join('\n')}\nAsk the owner to revoke it, put a new one in the token file and export again`,
    );
  return exportSystems(
    folder,
    await settledIn(recorded(folder, campaign)),
    out,
    [
      bench.source.frameworkRoot,
      bench.starters,
      place.work,
      place.sealed,
      place.repository,
      folder,
    ],
  );
}

/**
 * Checks and reads all that was recorded, and writes the result; the same files give the same bytes. `findings`
 * is the file of the readers, which a campaign needs and a pilot does not have.
 */
export async function read(
  folder: string,
  campaign: Opened,
  sealed: Tools['sealed'],
  findings: string | undefined,
): Promise<string> {
  const { config, harness } = campaign;
  const { kind } = config;
  if (kind === 'campaign' && !findings)
    throw Error(
      'value campaign: the reading needs the findings of the readers',
    );
  await refuseSealed(campaign.place, await sealed());
  const dataset = await datasetOf({
    ...recorded(folder, campaign),
    rulesOf: rulesOf(campaign),
    kind,
    config,
    harness,
  });
  const path = (name: string) => closedPath(folder, name);
  if (kind === 'pilot') {
    await writeJson(path('dataset.json'), dataset);
    const report = pilotReport(dataset);
    await writeJson(path('report.json'), report);
    await writeFile(path('report.md'), pilotText(report), { mode: 0o600 });
    return path('report.md');
  }
  const key = readersKey.parse(await readJson(path('readers.json')));
  const written = await readJson(findings!);
  const confirmed = parseFindings(written, key);
  const result = readDataset(dataset, confirmed);
  await fixFindings(recorded(folder, campaign), written);
  // No score is written before the findings are fixed.
  await writeJson(path('dataset.json'), dataset);
  await writeJson(path('reading.json'), result);
  return path('reading.json');
}

/** What its owner deletes, so it is still there only if the harness died. A run leaves its `check-*` folders empty. */
const LEFT_BEHIND =
  /^((.*\/)?session-home-[^/]+|project-[^/]+\/attempt-[^/]+(?=\/(?!check-[^/]+$))|eval-[^/]+)/;
/** What must not be there at the end: the token anywhere, and what a dead session left. */
export async function leftIn(
  folder: string,
  { place }: Opened,
  exported: string | undefined,
): Promise<string[]> {
  const token = await tokenIn(place);
  const roots = [folder, place.work, ...(exported ? [exported] : [])];
  const found = await filesWith(token, roots);
  const left = (await readdir(place.work, { recursive: true })).flatMap(
    (path) => LEFT_BEHIND.exec(path)?.[0] ?? [],
  );
  return [
    ...found.map((path) => `the token is in ${path}`),
    ...[...new Set(left)].map(
      (path) => `left behind: ${join(place.work, path)}`,
    ),
  ];
}
