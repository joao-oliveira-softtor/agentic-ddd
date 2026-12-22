import { readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  checkHarness,
  projectFolder,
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
  readDataset,
  readersKey,
  settledIn,
  type Judging,
  type Recorded,
} from './value-closed';
import { exportSystems } from './value-export';
import { parseRules } from './value-judge';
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

/** Scores every finished run into the closed folder, and shows no score. */
export async function judge(
  folder: string,
  campaign: Opened,
  signal: AbortSignal,
  say: (line: string) => void,
  /** A rehearsal gives its own. */
  judgeOne?: Judging['judge'],
) {
  await checkHarness(campaign);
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
  findings: string | undefined,
): Promise<string> {
  const { config, harness } = campaign;
  const { kind } = config;
  if (kind === 'campaign' && !findings)
    throw Error(
      'value campaign: the reading needs the findings of the readers',
    );
  const dataset = await datasetOf({
    ...recorded(folder, campaign),
    rulesOf: rulesOf(campaign),
    kind,
    config,
    harness,
  });
  await writeJson(closedPath(folder, 'dataset.json'), dataset);
  const path = (name: string) => closedPath(folder, name);
  if (kind === 'pilot') {
    const report = pilotReport(dataset);
    await writeJson(path('report.json'), report);
    await writeFile(path('report.md'), pilotText(report), { mode: 0o600 });
    return path('report.md');
  }
  const key = readersKey.parse(await readJson(path('readers.json')));
  const confirmed = parseFindings(await readJson(findings!), key);
  await writeJson(path('reading.json'), readDataset(dataset, confirmed));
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
  // Read without the check of where it is: it is looked for in those folders.
  const token = await readToken(place.token, []);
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
