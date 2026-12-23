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
import { openingsOf, openingText, type Opening } from './value-opening';
import { SAMPLE_PROJECT } from './value-schedule';
import { alone, note, readJournal, runFolder, stateOf } from './value-campaign';
import { pilotReport, pilotText } from './value-pilot-report';

/** What the commands do after the last run (#398). No session is started here. */
export const recorded = (folder: string, { config }: Opened): Recorded => ({
  folder,
  schedule: scheduleOf(config),
});
const stateIn = async (folder: string, campaign: Opened) =>
  stateOf(recorded(folder, campaign).schedule, await readJournal(folder));
/** The cases are checked each time that they are read. */
const rulesOf =
  (campaign: Opened, signed: Awaited<ReturnType<Tools['sealed']>>) =>
  async (project: string) => {
    await refuseSealed(campaign.place, signed);
    return parseRules(
      await readJson(join(projectFolder(campaign, project), 'cases.json')),
    );
  };

/** Without the check of where it is: it is only looked for. */
const tokenIn = ({ token }: Opened['place']) => readToken(token, []);

/** What the sessions on the public sample started with. It has no score, so it can be read at any time. */
export async function practiceOf(
  folder: string,
  campaign: Opened,
): Promise<Opening[]> {
  const { places } = await stateIn(folder, campaign);
  const openings: Opening[] = [];
  for (const { slot, number, finished } of places)
    if (slot.project === SAMPLE_PROJECT && finished)
      openings.push(
        ...(await openingsOf(
          slot.arm,
          runFolder(folder, number, finished.attempt),
        )),
      );
  return openings;
}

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
  const starters = await reopenBench(campaign);
  await judgeCampaign({
    ...recorded(folder, campaign),
    rulesOf: rulesOf(campaign, await sealed()),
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
  if (found.length) {
    await alone(folder, () => note(folder, { event: 'exposed', files: found }));
    throw Error(
      `value campaign: nothing exported, the token is in:\n${found.join('\n')}\nAsk the owner to revoke it, put a new one in the token file and export again`,
    );
  }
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
  { repository, sealed }: Pick<Tools, 'repository' | 'sealed'>,
  findings: string | undefined,
): Promise<string> {
  // Not even the rule of the reading can change after the campaign opened.
  await checkHarness(campaign, repository);
  const { config, harness } = campaign;
  const { kind } = config;
  if (kind === 'campaign' && !findings)
    throw Error(
      'value campaign: the reading needs the findings of the readers',
    );
  const dataset = await datasetOf({
    ...recorded(folder, campaign),
    rulesOf: rulesOf(campaign, await sealed()),
    kind,
    config,
    harness,
  });
  const path = (name: string) => closedPath(folder, name);
  if (kind === 'pilot') {
    await writeJson(path('dataset.json'), dataset);
    const report = pilotReport(dataset);
    const openings = await practiceOf(folder, campaign);
    await writeJson(path('report.json'), { ...report, openings });
    const text = [pilotText(report), openingText(openings)].join('\n');
    await writeFile(path('report.md'), text, { mode: 0o600 });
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
  campaign: Opened,
  exported: string | undefined,
): Promise<string[]> {
  const { place } = campaign;
  const token = await tokenIn(place);
  const { exposed } = await stateIn(folder, campaign);
  const roots = [folder, place.work, ...(exported ? [exported] : [])];
  const found = await filesWith(token, roots);
  const left = (await readdir(place.work, { recursive: true })).flatMap(
    (path) => LEFT_BEHIND.exec(path)?.[0] ?? [],
  );
  return [
    ...exposed.map(
      (path) => `an earlier token, which must be revoked, is in ${path}`,
    ),
    ...found.map((path) => `the token is in ${path}`),
    ...[...new Set(left)].map(
      (path) => `left behind: ${join(place.work, path)}`,
    ),
  ];
}
