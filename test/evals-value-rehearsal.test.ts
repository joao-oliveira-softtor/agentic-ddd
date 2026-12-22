import { afterAll, expect, test } from 'bun:test';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  loadCampaign,
  openCampaign,
  playerOf,
  scheduleOf,
  type CampaignConfig,
} from '../scripts/evals/value-bench';
import {
  conduct,
  note,
  readJournal,
  runFolder,
  stateOf,
} from '../scripts/evals/value-campaign';
import { closedPath, type readDataset } from '../scripts/evals/value-closed';
import { readJson, writeJson } from '../scripts/evals/value-evidence';
import { exportFor, judge, leftIn, read } from '../scripts/evals/value-finish';
import { judgeSystem } from '../scripts/evals/value-judge';
import { orderFrom, type Slot } from '../scripts/evals/value-schedule';
import { CLI_TEST_TIMEOUT_MS } from './helpers/timeouts';
import { realBench } from './helpers/value-bench';
import { fakeJudge, fakeRun } from './helpers/value-campaign';
import { removeTemps, sandboxed } from './helpers/value-run';

const { TMPDIR } = process.env;
afterAll(async () => {
  if (TMPDIR === undefined) delete process.env.TMPDIR;
  else process.env.TMPDIR = TMPDIR;
  await removeTemps();
});

/**
 * The whole campaign (#398), from its config to the reading, with no model and no token: the first block is played
 * and judged in the closed area by the four teams, and the other 36 runs are cheap copies of what a run leaves.
 */
const REAL = 4;
const WRONG = { F: '', P: 'R1 R2 R3', S: 'R1', H: 'R1 R2 R3 R5 R6' };

test.skipIf(!sandboxed)(
  'forty runs go from the first command to the reading, through every kind of stop',
  async () => {
    const { folder, place, config: pilot, tools } = await realBench();
    const { practice: _, projects: __, sonnetAlone: ___, ...common } = pilot;
    const config: CampaignConfig = {
      ...common,
      kind: 'campaign',
      signed: true,
      authorization: { ...pilot.authorization!, budgetUsd: 40 },
      projects: [
        { name: 'p1', version: 'one' },
        { name: 'p2', version: 'one' },
      ],
      order: orderFrom({ rule: 'draw', seed: 'ab'.repeat(32) }),
    };
    const schedule = scheduleOf(config);
    const means = await tools.means(place.cli, 'x'.repeat(30));
    expect(
      await openCampaign(folder, config, place, means).catch(String),
    ).toContain('the rules of the reading are not signed');
    await openCampaign(folder, config, place, means, true);

    const said: string[] = [];
    /** One command: nothing comes from the one before but the folder. */
    const go = async (
      fake: (slot: Slot, number: number) => Parameters<typeof fakeRun>[3],
      until = Infinity,
    ) => {
      const signal = new AbortController().signal;
      const campaign = await loadCampaign(folder);
      const real = await playerOf(campaign, means, signal, true);
      let last = 0;
      const { why } = await conduct({
        folder,
        schedule,
        play: (slot, outDir, beforeSession) => {
          last = schedule.indexOf(slot) + 1;
          return last <= REAL
            ? real(slot, outDir, beforeSession)
            : fakeRun(slot, outDir, beforeSession, fake(slot, last));
        },
        stopping: () => last >= until,
        despiteWindow: false,
        say: (line) => said.push(line),
      });
      return why;
    };
    const state = async () => stateOf(schedule, await readJournal(folder));
    const plain = ({ arm }: Slot) => ({
      files: { 'src/app.ts': `wrong: ${WRONG[arm]}\n` },
    });
    const missing = schedule.findIndex((s) => s.arm === 'S' && s.run === 4) + 1;
    const lostOne = (slot: Slot, number: number) => ({
      ...plain(slot),
      outside: number === missing ? 'service error: 529' : undefined,
      // One run of H has a session cut by time.
      cut: slot.arm === 'H' && slot.run === 2,
    });

    // The operator stops it, and then the harness dies in the middle of a run.
    expect(await go(lostOne, 6)).toBe('asked');
    await note(folder, {
      event: 'started',
      slot: 7,
      attempt: 1,
      ...schedule[6]!,
    });
    // The budget ends, and the owner gives more.
    expect(await go(lostOne)).toBe('budget');
    const before = await state();
    expect(before.countedUsd).toBeLessThanOrEqual(40);
    expect(before.places[6]!.lost).toHaveLength(1);
    await note(folder, {
      event: 'allowed',
      reason: 'more money',
      budgetUsd: 200,
      lossesPerArm: 2,
    });
    // A run of Sonnet alone is lost twice, and stays missing.
    const stops = [await go(lostOne), await go(lostOne), await go(lostOne)];
    expect(stops).toEqual(['lost', 'lost', 'complete']);

    const campaign = await loadCampaign(folder);
    const out = join(folder, '../exported');
    expect(await exportFor(folder, campaign, out)).toBe(39);
    const judging = () =>
      judge(
        folder,
        campaign,
        tools,
        new AbortController().signal,
        (line) => said.push(line),
        (input) =>
          /runs\/0[1-4]-/.test(input.submission)
            ? judgeSystem(input)
            : fakeJudge(input),
      );
    // Evidence that somebody changed is refused, and accepted again as it was.
    const app = join(runFolder(folder, 9, 1), 'change/src/app.ts');
    const text = await readFile(app, 'utf8');
    await writeFile(app, 'wrong: \n');
    expect(await judging().catch(String)).toContain(
      'change/src/app.ts changed (it is part of: F against ',
    );
    await writeFile(app, text);
    await judging();
    // The operator was told of status and cost only.
    expect(said.join('\n')).not.toMatch(/R\d|true|false|%/);

    const { sealed } = tools;
    const findings = join(folder, '../findings.json');
    await writeJson(findings, []);
    expect(
      await read(folder, campaign, sealed, undefined).catch(String),
    ).toContain('needs the findings');
    await writeJson(findings, [{ system: 'S01' }]);
    expect(
      await read(folder, campaign, sealed, findings).catch(String),
    ).toContain('confirmed');
    expect(await readdir(closedPath(folder))).not.toContain('dataset.json');
    await writeJson(findings, []);
    const path = await read(folder, campaign, sealed, findings);
    const bytes = await readFile(path, 'utf8');
    const { validity, reading, lossesByTeam } = (await readJson(
      path,
    )) as ReturnType<typeof readDataset>;
    expect(lossesByTeam.S).toEqual({ runs: 2, measuredUsd: 4, countedUsd: 4 });
    const valid = { complete: true, missing: [], costInPart: [] };
    expect(validity).toEqual({
      'F against P': valid,
      'F against S': {
        complete: false,
        missing: [`${schedule[missing - 1]!.project} S 4`],
        costInPart: [],
      },
      'F against H': { ...valid, costInPart: ['p1 H 2', 'p2 H 2'] },
    });
    expect(reading.official.first.outcome).toBe('helps');
    expect(reading.official.second.wins).toBeNull();
    // The four teams of the first block obeyed every rule, by the real judge.
    expect(reading.official.teams.H.everyRuleRight).toBe(1);
    // Again, with nothing run: the same bytes.
    await read(folder, campaign, sealed, findings);
    expect(await readFile(path, 'utf8')).toBe(bytes);
    expect(await leftIn(folder, campaign, out)).toEqual([]);
  },
  CLI_TEST_TIMEOUT_MS * 8,
);
