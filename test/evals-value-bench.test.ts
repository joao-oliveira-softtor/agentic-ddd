import { afterAll, expect, spyOn, test } from 'bun:test';
import {
  appendFile,
  copyFile,
  mkdir,
  readdir,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises';
import { join } from 'node:path';
import type { AdapterResult } from '../scripts/evals/contracts';
import {
  loadCampaign,
  playerOf,
  reopenBench,
  scheduleOf,
} from '../scripts/evals/value-bench';
import {
  readJournal,
  runFolder,
  stateOf,
} from '../scripts/evals/value-campaign';
import type { Dataset } from '../scripts/evals/value-closed';
import { entriesOf, hashTree } from '../scripts/evals/value-evidence';
import { main, type Tools } from '../scripts/evals/value-main';
import { CLI_TEST_TIMEOUT_MS } from './helpers/timeouts';
import { realBench, TOKEN } from './helpers/value-bench';
import { removeTemps, sandboxed } from './helpers/value-run';

const { TMPDIR } = process.env;
afterAll(async () => {
  // A campaign keeps its temporary folder for itself.
  if (TMPDIR === undefined) delete process.env.TMPDIR;
  else process.env.TMPDIR = TMPDIR;
  await removeTemps();
});

/** The driver (#397) from the commands to the closed area, with a program in place of the CLI. */
test.skipIf(!sandboxed)(
  'the commands open a campaign, play F and P on the sample, and go on after each stop',
  async () => {
    const { folder, config, place, open, tools } = await realBench();
    const said: string[] = [];
    const log = spyOn(console, 'log').mockImplementation((line: string) => {
      said.push(line);
    });
    try {
      const command = (name: string, use: Tools = tools, ...rest: string[]) =>
        main([name, '--campaign', folder, ...rest], use);
      const state = async () =>
        stateOf(scheduleOf(config), await readJournal(folder));
      /** The tools with something before each session. */
      const withEach = (each: (signal: AbortSignal) => unknown): Tools => ({
        ...tools,
        means: async (cli, token) => {
          const means = await tools.means(cli, token);
          return {
            ...means,
            adapter: {
              probe: () => means.adapter.probe(),
              async run(request, control): Promise<AdapterResult> {
                await each(control.signal);
                return means.adapter.run(request, control);
              },
            },
          };
        },
      });
      const interrupt = () => process.emit('SIGINT', 'SIGINT');
      // The sealed files are the signed ones, but the judge could not use them in the end.
      const unusable = join(place.sealed, 'p1/one/cases.json');
      const good = await readFile(unusable, 'utf8');
      await writeFile(unusable, '{"secret": 1}');
      const signed = await hashTree(place.sealed);
      const refusal = await main(['open', ...open], {
        ...tools,
        means: async (cli, token) => ({
          ...(await tools.means(cli, token)),
          sealed: signed,
        }),
      }).catch(String);
      expect(refusal).toContain(
        'refused: the documents or the cases of p1 cannot be read',
      );
      expect(refusal).not.toContain('secret');
      await writeFile(unusable, good);
      // Outside the repository, and in a folder of it that git ignores.
      await mkdir(join(place.repository, 'coverage'));
      for (const config of [
        join(folder, '../pilot.json'),
        join(place.repository, 'coverage/pilot.json'),
      ]) {
        await copyFile(join(place.repository, 'pilot.json'), config);
        expect(
          await main(['open', ...open, '--config', config], tools).catch(
            String,
          ),
        ).toContain('was not committed');
      }
      expect(await main(['open', ...open], tools)).toBe(0);

      // Stopped twice, with time between the two: the session ends, and the run is lost.
      const stopNow = withEach(async (signal) => {
        interrupt();
        // The same Ctrl-C, arriving again.
        interrupt();
        expect(signal.aborted).toBe(false);
        await Bun.sleep(2100);
        interrupt();
        expect(signal.aborted).toBe(true);
      });
      expect(await command('conduct', stopNow)).toBe(3);
      expect((await state()).places[0]!.lost[0]!.cause).toContain(
        'harness stopped: ',
      );
      // Asked once, the run that is going ends.
      for (const _ of ['F', 'P']) {
        let sessions = 0;
        const once = withEach(() => sessions++ || interrupt());
        expect(await command('conduct', once)).toBe(3);
      }
      const { places } = await state();
      expect(places.map((p) => Boolean(p.finished))).toEqual([
        true,
        true,
        ...Array<boolean>(places.length - 2).fill(false),
      ]);
      for (const [n, attempt] of [
        [1, 2],
        [2, 1],
      ] as const) {
        const system = (stage: string) =>
          readFile(
            join(runFolder(folder, n, attempt), stage, 'src/app.ts'),
            'utf8',
          );
        expect(await system('build')).not.toContain('BANNED');
        expect(await system('change')).toContain('BANNED');
      }
      // P's finished task is checked again at the end of its stage, and when the change begins (#410).
      const checks = await readdir(join(runFolder(folder, 2, 1), 'commands'));
      for (const stage of ['build', 'change'])
        expect(
          checks.filter((c) => c.includes(stage) && c.endsWith('-again')),
        ).not.toEqual([]);
      // Two long sessions a stage cost as Sonnet, and in P one more as Haiku.
      const [long, short] = [0.003, 0.00015];
      const cost = (n: number) => places[n]!.finished!.measuredUsd;
      expect(cost(0)).toBeCloseTo(4 * long, 9);
      expect(cost(1)).toBeCloseTo(4 * long + 2 * short, 9);

      expect(
        await command('allow', tools, '--reason', 'yes', '--budget-usd', '70'),
      ).toBe(0);
      expect(await state()).toMatchObject({ budgetUsd: 70, lossesPerArm: 2 });
      expect(await state()).toMatchObject({ practiceSeen: false });
      expect(await command('practice')).toBe(0);
      expect(await state()).toMatchObject({ practiceSeen: true });
      // Two sessions of F and three of P a stage; nothing but the CLI's own names.
      expect(said.at(-1)!.match(/\| (F|P) 0\d\d-.* \| none +\|/g)).toHaveLength(
        10,
      );
      expect(await command('status')).toBe(0);
      expect(said.at(-1)).toContain('2. sample P 1 (block 1): finished');

      // The owner stops it there, and what it left is judged and read by the real judge.
      expect(await command('judge').catch(String)).toContain('runs to do');
      expect(await command('end', tools, '--reason', 'enough')).toBe(0);
      const cases = join(place.sealed, 'p1/one/cases.json');
      const sealedCases = await readFile(cases, 'utf8');
      const change = () => writeFile(cases, `${sealedCases} `);
      await change();
      expect(await command('judge').catch(String)).toContain('1 changed');
      await writeFile(cases, sealedCases);
      const elsewhere = { ...tools, repository: 'elsewhere' };
      expect(await command('judge', elsewhere).catch(String)).toContain(
        'another checkout',
      );
      expect(await command('judge')).toBe(0);
      await change();
      expect(await command('read').catch(String)).toContain('1 changed');
      await writeFile(cases, sealedCases);
      const out = join(folder, '../exported');
      const env = join(runFolder(folder, 1, 1), 'env.txt');
      await writeFile(env, TOKEN);
      expect(
        await command('export', tools, '--out', out).catch(String),
      ).toContain(`the token is in:\n${env}`);
      await rm(env);
      // With another token in the file nobody finds the first one, so the journal remembers it.
      expect(await command('close')).toBe(1);
      expect(said.at(-1)).toBe(
        `an earlier token, which must be revoked, is in ${env}`,
      );
      expect(await command('export', tools, '--out', out)).toBe(0);
      expect(said.at(-1)).toBe(`2 systems in ${out}`);
      const commands = await readFile(join(out, 'S01/commands.json'), 'utf8');
      expect(commands).toContain('echo by claude-<model>');
      expect(await command('read', elsewhere).catch(String)).toContain(
        'another checkout',
      );
      expect(await command('read')).toBe(0);
      const report = said.at(-1)!.replace('Written in ', '');
      const shown = await readFile(report, 'utf8');
      expect(shown).toContain('2. sample P 1');
      expect(shown).toContain(
        '## What each session of the practice started with',
      );
      const dataset = JSON.parse(
        await readFile(join(folder, 'closed/dataset.json'), 'utf8'),
      ) as Dataset;
      const right = { R1: true, R2: true, R3: true };
      for (const run of dataset.runs)
        expect(run).toMatchObject({
          build: { ...right, R4: true },
          final: { ...right, R5: true, R6: true },
        });
      const closed = await command('close', tools, '--out', out);
      expect([closed, said.at(-1)]).toEqual([
        1,
        `an earlier token, which must be revoked, is in ${env}`,
      ]);
      const dead = join(place.work, 'project-1/attempt-2/session-home-3');
      await mkdir(dead, { recursive: true });
      await writeFile(join(dead, 'env'), `T=${TOKEN}`);
      expect(await command('close')).toBe(1);
      expect(said.at(-1)!.split('\n').sort()).toEqual([
        `an earlier token, which must be revoked, is in ${env}`,
        `left behind: ${dead}`,
        `the token is in ${join(dead, 'env')}`,
      ]);
      await rm(join(place.work, 'project-1'), { recursive: true });

      // Nothing that was started is left behind, and nothing tells the token.
      const left: string[] = [];
      for await (const { path } of entriesOf(place.work))
        if (/^project-[^/]+\/attempt-/.test(path)) left.push(path);
      expect(left).toEqual([]);
      expect(said.join('\n')).not.toContain(TOKEN);
      for await (const { path, link } of entriesOf(folder))
        if (!link)
          expect(await readFile(join(folder, path), 'utf8')).not.toContain(
            TOKEN,
          );

      // What changed after the campaign opened stops it before any money.
      const refused = (use = tools) => command('conduct', use).catch(String);
      const { bench } = await loadCampaign(folder);
      const source = join(bench.source.frameworkRoot, 'src/new.ts');
      await writeFile(source, '');
      expect(
        await reopenBench(await loadCampaign(folder)).catch(String),
      ).toContain('changed');
      await writeFile(join(place.repository, 'new.ts'), '');
      expect(await refused()).toContain('the harness is not the one');
      const other = { ...tools, repository: `${place.repository}-2` };
      expect(await refused(other)).toContain('from another checkout');
      await rm(join(place.repository, 'new.ts'));
      await rm(source);
      // The documents are read before each run, so they are checked there too.
      const documents = join(place.sealed, 'p1/one/requirements.md');
      const played = await playerOf(
        await loadCampaign(folder),
        await tools.means(place.cli, TOKEN),
        new AbortController().signal,
      );
      const requirements = await readFile(documents, 'utf8');
      await appendFile(documents, 'more\n');
      const [, , third] = scheduleOf(config);
      expect(
        await played(third!, join(folder, 'never'), () =>
          Promise.reject(Error('a session')),
        ).catch(String),
      ).toContain('0 missing, 1 changed');
      await writeFile(documents, requirements);
      await appendFile(place.cli, '\n');
      expect(await refused()).toContain('the CLI is not the fixed one');
      await appendFile(join(folder, 'campaign.json'), ' ');
      expect(await refused()).toContain('not the one that was opened');
      expect((await state()).places[2]!.lost).toEqual([]);
    } finally {
      log.mockRestore();
    }
  },
  CLI_TEST_TIMEOUT_MS * 6,
);
