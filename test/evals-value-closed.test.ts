import { afterAll, describe, expect, test } from 'bun:test';
import {
  appendFile,
  mkdir,
  readdir,
  readFile,
  readlink,
  rm,
  stat,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { join } from 'node:path';
import {
  note,
  readJournal,
  runFolder,
  stateOf,
} from '../scripts/evals/value-campaign';
import {
  closedPath,
  datasetOf,
  endCampaign,
  fixFindings,
  judgeCampaign,
  parseFindings,
  readDataset,
  type Dataset,
  type Judging,
} from '../scripts/evals/value-closed';
import { hashTree, readJson } from '../scripts/evals/value-evidence';
import { exportSystems } from '../scripts/evals/value-export';
import type { Rule } from '../scripts/evals/value-judge';
import {
  extraOfFiles,
  openingsOf,
  openingText,
  type Opening,
} from '../scripts/evals/value-opening';
import { pilotReport, pilotText } from '../scripts/evals/value-pilot-report';
import {
  campaignSchedule,
  orderFrom,
  pilotSchedule,
  type Slot,
} from '../scripts/evals/value-schedule';
import {
  fakeCampaign,
  fakeJudge,
  type FakeRun,
} from './helpers/value-campaign';
import { removeTemps, temp } from './helpers/value-run';

/** From the runs to the reading (#398), on runs that cost nothing. No model and no closed area. */
afterAll(removeTemps);
const rule = (id: string, stage: Rule['stage']) => ({ id, stage }) as Rule;
/** Two projects with rules of a different number. */
const RULES: Record<string, Rule[]> = {
  p1: ['A', 'B', 'C', 'D'].map((id) => rule(id, 'both')),
  p2: [
    ...['A', 'B', 'C', 'D', 'E'].map((id) => rule(id, 'both')),
    rule('OLD', 'build'),
    rule('NEW', 'final'),
  ],
  sample: [rule('A', 'both')],
};
const rulesOf = (project: string) => Promise.resolve(RULES[project]!);
const slots = campaignSchedule(['p1', 'p2'], orderFrom({ rule: 'rotation' }));
/** What each team gets wrong at the end. */
const WRONG = { F: '', P: 'A B', S: 'A B', H: 'A B C D' };
const system = ({ arm }: Slot): FakeRun => ({
  files: { 'src/app.ts': `wrong: ${WRONG[arm]}\n` },
});
type Runs = (slot: Slot, number: number, attempt: number) => FakeRun;

async function played(
  runs: Runs = system,
  schedule: readonly Slot[] = slots,
  limits = {},
) {
  const c = await fakeCampaign(schedule, limits);
  const judging: Judging = {
    folder: c.folder,
    schedule,
    rulesOf,
    linkedBy: (arm) => `linked by ${arm}`,
    judge: fakeJudge,
    signal: new AbortController().signal,
    say: (line) => c.said.push(line),
  };
  const dataset = (kind: Dataset['kind'] = 'campaign') =>
    datasetOf({ ...judging, kind, config: { a: 'config' }, harness: 'h' });
  /** Until nothing is left but what the owner has to answer. */
  const all = async () => {
    for (;;) {
      const { why } = await c.conduct(runs);
      if (why === 'practice') await c.seePractice();
      else if (why !== 'lost') return why;
    }
  };
  return { ...c, judging, dataset, all };
}
const read = async (runs?: Runs) => {
  const c = await played(runs);
  await c.all();
  await endCampaign(c.judging, 'enough');
  await judgeCampaign(c.judging);
  return { ...c, data: await c.dataset() };
};
const lostRun = (name: string): Runs => {
  return (slot) =>
    `${slot.project} ${slot.arm} ${slot.run}` === name
      ? { ...system(slot), outside: 'service error: 529' }
      : system(slot);
};

describe.skipIf(process.platform !== 'linux')('the judge', () => {
  test('waits for the last run, shows no score, and works once', async () => {
    const c = await played();
    await c.conduct(system, { stopping: () => c.played.length > 5 });
    expect(await judgeCampaign(c.judging).catch(String)).toContain(
      'there are runs to do',
    );
    await c.all();
    expect(await c.dataset().catch(String)).toContain('not judged yet');
    c.said.length = 0;
    await judgeCampaign(c.judging);
    expect(c.said).toEqual(
      slots.map((_, i) => `judged ${i + 1} of ${slots.length}`),
    );
    expect((await stat(closedPath(c.folder, 'scores'))).mode & 0o777).toBe(
      0o700,
    );
    expect(await judgeCampaign(c.judging).catch(String)).toContain(
      'already judged',
    );
    // And no run after it.
    expect(await c.conduct()).toMatchObject({ why: 'ended' });
  });
  test('stopped in the middle, it goes on from there', async () => {
    const c = await played();
    await c.all();
    let left = 7;
    const judged: string[] = [];
    const judge: Judging['judge'] = async (input) => {
      // What a judge that was stopped had written is not there any more.
      await mkdir(join(input.evidenceDir, 'R1'), { recursive: true });
      expect(await readdir(input.evidenceDir)).toEqual(['R1']);
      await writeFile(join(input.evidenceDir, `seen-${left}`), '');
      if (left-- === 0) throw Error('stopped');
      judged.push(input.submission);
      return fakeJudge(input);
    };
    const some = { ...c.judging, judge };
    expect(await judgeCampaign(some).catch(String)).toContain('stopped');
    expect(await judgeCampaign(some)).toBeUndefined();
    // The fourth run had only its build judged, so it was judged again.
    expect(judged).toHaveLength(81);
    expect(new Set(judged).size).toBe(80);
  });
  test('reads the rules in force and what the team links to', async () => {
    const c = await played();
    await c.all();
    const asked: unknown[] = [];
    const judge: Judging['judge'] = (input) => {
      const { submission, rules, readOnly, evidenceDir } = input;
      asked.push([
        submission.slice(c.folder.length),
        rules.map((r) => r.id).join(' '),
        readOnly,
        evidenceDir.slice(c.folder.length),
      ]);
      return fakeJudge(input);
    };
    await judgeCampaign({ ...c.judging, judge });
    // The fifth run is the first one of the second project.
    expect(asked.slice(8, 10)).toEqual([
      [
        '/runs/05-1/build',
        'A B C D E OLD',
        ['linked by P'],
        '/closed/judge/05/build',
      ],
      [
        '/runs/05-1/change',
        'A B C D E NEW',
        ['linked by P'],
        '/closed/judge/05/final',
      ],
    ]);
  });
  test('evidence that changed is told by run, file and comparison', async () => {
    const c = await played();
    await c.all();
    const file = (n: number, name: string) =>
      join(runFolder(c.folder, n, 1), name);
    const before = await readFile(file(2, 'change/src/app.ts'), 'utf8');
    await writeFile(file(2, 'change/src/app.ts'), 'wrong: \n');
    await writeFile(file(3, 'sessions.jsonl'), '');
    expect(await judgeCampaign(c.judging).catch(String)).toBe(
      [
        'Error: value campaign: evidence changed:',
        'run 2, p1 P 1 (block 1): change/src/app.ts changed (it is part of: F against P)',
        'run 3, p1 S 1 (block 1): sessions.jsonl changed (it is part of: F against S)',
      ].join('\n'),
    );
    await writeFile(file(2, 'change/src/app.ts'), before);
    expect(await judgeCampaign(c.judging).catch(String)).not.toContain('run 2');
    // Not even with a new list of hashes.
    await writeFile(
      `${runFolder(c.folder, 3, 1)}.files.json`,
      JSON.stringify(await hashTree(runFolder(c.folder, 3, 1))),
    );
    expect(await judgeCampaign(c.judging).catch(String)).toContain(
      'run 3, p1 S 1 (block 1): its list of hashes changed',
    );
  });
  test('evidence and scores that change after the judge are not read', async () => {
    const c = await read();
    const path = closedPath(c.folder, 'scores/02.json');
    const text = await readFile(path, 'utf8');
    await writeFile(path, text.replace('false', 'true'));
    expect(await c.dataset().catch(String)).toContain('the scores changed');
    await writeFile(path, text);
    expect(await c.dataset()).toEqual(c.data);
    await rm(join(runFolder(c.folder, 1, 1), 'record.json'));
    expect(await c.dataset().catch(String)).toContain('record.json changed');
  });
});

describe.skipIf(process.platform !== 'linux')('the reading', () => {
  const complete = { complete: true, missing: [], costInPart: [] };
  const none = { runs: 0, measuredUsd: 0, countedUsd: 0 };
  test('of forty runs, with every comparison valid', async () => {
    const { data } = await read();
    expect(data.runs.map(({ number, block }) => [number, block])).toEqual(
      slots.map((slot, i) => [i + 1, slot.block]),
    );
    expect(data).toMatchObject({
      kind: 'campaign',
      config: { a: 'config' },
      harness: 'h',
      missing: [],
      lost: [],
      lossesByTeam: { F: none, P: none, S: none, H: none },
      rules: {
        p1: { build: ['A', 'B', 'C', 'D'], final: ['A', 'B', 'C', 'D'] },
        p2: {
          build: ['A', 'B', 'C', 'D', 'E', 'OLD'],
          final: ['A', 'B', 'C', 'D', 'E', 'NEW'],
        },
      },
    });
    const { validity, reading } = readDataset(data, []);
    expect(validity).toEqual({
      'F against P': complete,
      'F against S': complete,
      'F against H': complete,
    });
    const { F, S } = reading.official.teams;
    expect(F).toMatchObject({ runs: 10, finished: 10, lostAttempts: 0 });
    expect(S).toMatchObject({ runs: 10, finished: 0, missing: 0 });
    expect(reading.official.teams.P.projects.p2!.final).toBeCloseTo(200 / 3, 9);
  });
  test('in any order of the records it is the same, byte by byte', async () => {
    const { data, dataset } = await read((slot) => ({
      ...system(slot),
      cut: slot.arm === 'H',
    }));
    const expected = JSON.stringify(readDataset(data, []));
    expect(JSON.stringify(readDataset(await dataset(), []))).toBe(expected);
    // A fixed shuffle: 7 and 40 have no common divisor.
    const runs = data.runs.map((_, i) => data.runs[(i * 7 + 3) % 40]!);
    expect(runs[0]).toMatchObject({ number: 4, block: 1 });
    expect(JSON.stringify(readDataset({ ...data, runs }, []))).toBe(expected);
  });
  test('a run in the block of another is refused', async () => {
    const { data } = await read();
    const runs = data.runs.map((r) =>
      r.number === 9 ? { ...r, block: 5 } : r,
    );
    expect(() => readDataset({ ...data, runs }, [])).toThrow(
      'p1 S 2 says block 5',
    );
  });
  test('a missing run takes away only its comparison, and a loss is published', async () => {
    const { data } = await read(lostRun('p2 S 3'));
    expect(data.runs).toHaveLength(39);
    // Two attempts of two dollars, in no cost of a finished run.
    const losses = { runs: 2, measuredUsd: 4, countedUsd: 4 };
    expect(data.lossesByTeam).toEqual({
      F: none,
      P: none,
      S: losses,
      H: none,
    });
    expect(data.runs.map((r) => r.measuredUsd)).toEqual(Array(39).fill(2));
    expect(data.lost).toMatchObject([
      { cause: 'service error: 529', measuredUsd: 2, slot: { arm: 'S' } },
      { cause: 'service error: 529', measuredUsd: 2, slot: { run: 3 } },
    ]);
    const { validity, reading, lossesByTeam } = readDataset(data, []);
    expect(lossesByTeam.S).toEqual(losses);
    expect(validity).toEqual({
      'F against P': complete,
      'F against S': { complete: false, missing: ['p2 S 3'], costInPart: [] },
      'F against H': complete,
    });
    const { teams } = reading.official;
    expect(teams.S).toMatchObject({ runs: 9, missing: 1, lostAttempts: 2 });
    expect(teams.S.projects.p2).toMatchObject({ missing: 1, lostAttempts: 2 });
    expect(teams.P).toMatchObject({ runs: 10, missing: 0, lostAttempts: 0 });
  });
  test('a campaign cut by the budget says nothing of who won', async () => {
    const c = await played(system, slots, { budgetUsd: 50 });
    expect(await c.all()).toBe('budget');
    await endCampaign(c.judging, 'no more money');
    await judgeCampaign(c.judging);
    const data = await c.dataset();
    expect(data.runs.length + data.missing.length).toBe(40);
    const { validity, reading } = readDataset(data, []);
    expect(Object.values(validity).map((v) => v.complete)).toEqual([
      false,
      false,
      false,
    ]);
    const { F, P, S, H } = reading.official.teams;
    const missing = [F, P, S, H].map((team) => team.missing);
    expect(missing.reduce((a, b) => a + b)).toBe(data.missing.length);
  });
  test('a run left open is settled when the campaign ends', async () => {
    const c = await played();
    await note(c.folder, {
      event: 'started',
      slot: 1,
      attempt: 1,
      ...slots[0]!,
    });
    await endCampaign(c.judging, 'enough');
    await endCampaign(c.judging, 'again');
    const state = stateOf(slots, await readJournal(c.folder));
    expect(state.ended).toBe('enough');
    expect(state.places[0]!.lost).toHaveLength(1);
    expect(state.places[0]!.open).toBeUndefined();
  });
  test('a cost measured in part is told by comparison', async () => {
    const { data } = await read((slot, number) => ({
      ...system(slot),
      cut: number === 3,
    }));
    const { validity } = readDataset(data, []);
    expect(validity['F against S']).toEqual({
      complete: true,
      missing: [],
      costInPart: ['p1 S 1'],
    });
    expect(validity['F against P']).toEqual(complete);
  });
  test('the findings are read only in their form, and a confirmed one counts', async () => {
    const key = {
      S01: { project: 'p1', arm: 'F', run: 1 },
      S02: { project: 'p2', arm: 'F', run: 1 },
    } as const;
    const finding = { system: 'S01', where: 'src/app.ts:3', confirmed: true };
    const other = { system: 'S02', where: 'src/app.ts:9', confirmed: false };
    const found = parseFindings([finding, other, finding], key);
    expect(found).toEqual([key.S01]);
    expect(parseFindings([], key)).toEqual([]);
    for (const wrong of [
      {},
      [{ ...finding, confirmed: 'yes' }],
      [{ ...finding, where: '' }],
      [{ ...finding, note: 'more' }],
      [{ system: 'S01', where: 'x' }],
      [{ ...finding, system: 'p1 F 1' }],
    ])
      expect(() => parseFindings(wrong, key)).toThrow();
    expect(() => parseFindings([{ ...other, system: 'S03' }], key)).toThrow(
      'no system S03',
    );
    const { data, judging } = await read();
    const { reading, findings } = readDataset(data, found);
    expect(findings).toEqual(found);
    expect(reading.official.teams.F.projects.p1!.final).toBe(80);
    expect(reading.withoutFindings.teams.F.projects.p1!.final).toBe(100);
    // Who saw the result cannot come back with other findings.
    await fixFindings(judging, [finding]);
    await fixFindings(judging, [finding]);
    expect(await fixFindings(judging, []).catch(String)).toContain(
      'already read with other findings',
    );
  });
});

describe.skipIf(process.platform !== 'linux')('the export', () => {
  const linksApart = async (root: string) => {
    const files: string[] = [];
    const links: string[] = [];
    for (const path of Object.keys(await hashTree(root)))
      if (path.endsWith('link.ts'))
        links.push(await readlink(join(root, path)));
      else files.push(path);
    return { files, links };
  };
  const call = (id: string, command: string) => ({
    type: 'assistant',
    message: {
      content: [
        { type: 'text', text: 'I am P' },
        { type: 'tool_use', id, name: 'Bash', input: { command } },
      ],
    },
  });
  test('gives each system, its commands and no team, and keeps the key', async () => {
    const c = await played(
      (slot, number) => ({
        ...system(slot),
        costs: [1, 1, 1],
        cut: number === 2,
        log: [
          call('1', 'cat /of-work/project-1/attempt-2/workspace/a.ts'),
          call('1', 'cat /of-work/project-1/attempt-2/workspace/a.ts'),
          call('2', 'echo claude-Haiku-5-5'),
          { type: 'assistant' },
          { type: 'assistant', message: { content: [null] } },
        ]
          .map((e) => JSON.stringify(e))
          .join('\n'),
      }),
      slots.slice(0, 8),
    );
    await c.all();
    const change = join(runFolder(c.folder, 1, 1), 'change');
    // A project links to its packages, which are nobody's submission.
    await symlink('/nowhere', join(change, 'node_modules'));
    await symlink('app.ts', join(change, 'src/link.ts'));
    const state = stateOf(slots.slice(0, 8), await readJournal(c.folder));
    const out = join(c.folder, '../', `out-${Date.now()}`);
    try {
      expect(await exportSystems(c.folder, state, out, ['/of-work'])).toBe(8);
      const { files, links } = await linksApart(out);
      // As it was written: a full path would tell the run.
      expect(links).toEqual(['app.ts']);
      const names = Array.from({ length: 8 }, (_, i) => `S0${i + 1}`);
      expect(files).toEqual(
        names.flatMap((name) => [
          `${name}/after-the-build/src/app.ts`,
          `${name}/at-the-end/src/app.ts`,
          `${name}/commands.json`,
        ]),
      );
      const key = (await readJson(
        closedPath(c.folder, 'readers.json'),
      )) as Record<string, Omit<Slot, 'block'>>;
      expect(Object.keys(key)).toEqual(names);
      const order = Object.values(key);
      const ran = slots.slice(0, 8).map(({ block: _, ...run }) => run);
      expect(order).not.toEqual(ran);
      expect(new Set(order.map((k) => JSON.stringify(k)))).toEqual(
        new Set(ran.map((k) => JSON.stringify(k))),
      );
      const shown = {
        tool: 'Bash',
        input: {
          command: 'cat <folder>/project-1/attempt-2/workspace/a.ts',
        },
      };
      const echo = {
        tool: 'Bash',
        input: { command: 'echo claude-<model>-5-5' },
      };
      for (const name of names) {
        const { project, arm } = key[name]!;
        const cut = project === 'p1' && arm === 'P';
        expect(await readJson(join(out, name, 'commands.json'))).toEqual({
          whole: !cut,
          build: [shown, echo, shown, echo],
          change: [shown, echo],
        });
        expect(
          await readFile(join(out, name, 'at-the-end/src/app.ts'), 'utf8'),
        ).toBe(`wrong: ${WRONG[arm]}\n`);
      }
      // Never on top of another export.
      expect(
        await exportSystems(c.folder, state, out, []).catch(String),
      ).toContain('EEXIST');
    } finally {
      await rm(out, { recursive: true, force: true });
    }
  });
});

describe.skipIf(process.platform !== 'linux')(
  'what a session started with',
  () => {
    test('is read from the raw output, with the size of the files of `compile`', async () => {
      const outDir = await temp('openings');
      const session = async (
        id: string,
        stage: string,
        events: object[],
        files: Record<string, string>,
        promptChars = 4000,
      ) => {
        await appendFile(
          join(outDir, 'sessions.jsonl'),
          `${JSON.stringify({ id, stage, step: 'prepare', model: 'sonnet', started: 'now', promptChars })}\n${JSON.stringify({ id, stage, costUsd: 1 })}\n`,
        );
        const folder = join(outDir, 'sessions', id);
        await mkdir(join(folder, 'project'), { recursive: true });
        for (const [name, text] of Object.entries(files))
          await writeFile(join(folder, 'project', name), text);
        const lines = events.map((e) => JSON.stringify(e));
        await writeFile(join(folder, 'stdout.log'), lines.join('\n'));
      };
      const init = (...skills: string[]) => ({
        type: 'system',
        subtype: 'init',
        skills: ['debug', ...skills],
        agents: ['Plan'],
      });
      const answer = (read: number, others = 1) => ({
        type: 'assistant',
        message: {
          usage: {
            input_tokens: 2 * others,
            cache_creation_input_tokens: 3000 * others,
            cache_read_input_tokens: read,
          },
        },
      });
      const files = {
        'CLAUDE.md': 'a'.repeat(300),
        'AGENTS.md': 'b'.repeat(500),
      };
      // The first session of a stage starts from its own copy.
      await mkdir(join(outDir, 'change-start'));
      await writeFile(join(outDir, 'change-start/AGENTS.md'), 'c'.repeat(40));
      await session('1', 'build', [init(), answer(5000), answer(9000)], files);
      await session('2', 'build', [init('orders-dev'), answer(5200)], {});
      await session('3', 'change', [init()], {});
      // It died before the CLI said anything.
      await session('4', 'change', [], {});
      // An error that the CLI wrote as if it were an answer.
      await session('5', 'change', [answer(0, 0)], {});
      const openings = await openingsOf('F', outDir);
      expect(openings.map((o) => o.filesBytes)).toEqual([0, 800, 40, 0, 0]);
      const text = openingText(openings);
      for (const row of [
        // With no session of P, nothing is known to be the CLI's own.
        '| F 1 | sonnet | 8002 | 7002 | 0 | debug, Plan |',
        '| F 2 | sonnet | 8202 | 7202 | 200 | debug, orders-dev, Plan |',
        '| F 3 | sonnet | ? | ? | 10 | debug, Plan |',
        '| F 4 | sonnet | ? | ? | 0 | none |',
        '| F 5 | sonnet | ? | ? | 0 | none |',
        'F grew **? tokens** more',
      ])
        expect(text).toContain(row);
      // Before any run.
      expect(openingText([])).toContain('Tokens of the first request');
    });
    test('says how much more F started with than P, and what only F lists', async () => {
      const opening = (
        arm: string,
        stage: string,
        firstRequestTokens: number | null,
        promptChars: number,
        listed: string[],
      ): Opening => ({
        arm,
        session: `001-${stage}-prepare`,
        stage,
        step: 'prepare',
        model: 'opus',
        firstRequestTokens,
        promptChars,
        filesBytes: 0,
        listed,
      });
      const ofF = ['debug', 'agentic-ddd'];
      const f = opening('F', 'build', 9000, 4000, ofF);
      const all = [
        // The first session, and in all of its sessions the CLI lists the skill of the framework.
        f,
        { ...f, step: 'work', firstRequestTokens: 1 },
        opening('F', 'change', 12000, 8000, ofF),
        opening('P', 'build', 8900, 4000, ['debug']),
        opening('P', 'change', 11100, 7600, ['debug']),
      ];
      // F has 100 more in the build, and 800 more in the change.
      expect(extraOfFiles(all)).toBe(700);
      const text = openingText(all);
      expect(text).toContain('F grew **700 tokens** more');
      expect(text.match(/\| agentic-ddd \|/g)).toHaveLength(3);
      expect(text.match(/\| none \|/g)).toHaveLength(2);
      for (const missing of [0, 2, 3, 4])
        expect(extraOfFiles(all.filter((_, i) => i !== missing))).toBeNull();
    });
    test('a folder with the name of the file is a doubt, not an error', async () => {
      const outDir = await temp('openings');
      await mkdir(join(outDir, 'build-start/AGENTS.md'), { recursive: true });
      await mkdir(join(outDir, 'sessions/1'), { recursive: true });
      await writeFile(join(outDir, 'sessions/1/stdout.log'), '');
      const line = { id: '1', stage: 'build', step: 'prepare', model: 'opus' };
      await writeFile(
        join(outDir, 'sessions.jsonl'),
        JSON.stringify({ ...line, started: 'now', promptChars: 1 }),
      );
      const openings = await openingsOf('P', outDir);
      expect(openings).toMatchObject([{ filesBytes: null }]);
      expect(openingText(openings)).toContain('| P 1 | opus | ? | ? | ? |');
    });
  },
);

describe.skipIf(process.platform !== 'linux')('the report of the pilot', () => {
  test('pays for no sealed project before somebody sees the practice', async () => {
    const c = await fakeCampaign(pilotSchedule(['p1', 'p2'], true, false));
    // The harness died after the last run of the practice, so nobody was told.
    await c.conduct(undefined, { stopping: () => c.played.length > 1 });
    for (const _ of [1, 2])
      expect(await c.conduct()).toMatchObject({ why: 'practice' });
    expect(c.played).toEqual([1, 2]);
    await c.seePractice();
    expect(await c.conduct()).toMatchObject({ why: 'complete' });
  });
  test('also when P was lost twice there and the owner goes on', async () => {
    const c = await fakeCampaign(pilotSchedule(['p1', 'p2'], true, false));
    const runs: Runs = (_, number) =>
      number === 2 ? { outside: 'service error: 500' } : {};
    await c.conduct(runs);
    expect(await c.conduct(runs)).toMatchObject({ why: 'missing' });
    await note(c.folder, {
      event: 'allowed',
      reason: 'go on',
      budgetUsd: 60,
      lossesPerArm: 3,
    });
    expect(await c.conduct(runs)).toMatchObject({ why: 'practice' });
    expect(c.played).toEqual([1, 2, 2]);
  });
  const schedule = pilotSchedule(['p1', 'p2'], true, false);
  test('has the scores, the swing, the complete systems, the costs and the projection', async () => {
    const wrongOf = ({ project, arm, run }: Slot) =>
      arm === 'H'
        ? 'A B C'
        : project === 'p1'
          ? ['A', 'A B', 'A B', 'A B C'][run - 1]
          : ['', 'NEW', '', 'A'][run - 1];
    const window = (utilization: number) => ({ utilization, resetsAt: 1 });
    const week = JSON.stringify({
      type: 'rate_limit_event',
      rate_limit_info: {
        unifiedWindows: { five_hour: window(0.9), seven_day: window(0.42) },
      },
    });
    const runs: Runs = (slot, number, attempt) => ({
      files: { 'src/app.ts': `wrong: ${wrongOf(slot)}\n` },
      // Run 5 has two sessions in the build and one in the change.
      costs:
        slot.arm === 'H'
          ? [0.25, 0.75]
          : number === 5
            ? [0.5, 0.5, slot.run]
            : [1, slot.run],
      outside: number === 4 && attempt === 1 ? 'service error: 500' : undefined,
      cut: number === 5,
      log: number === 6 ? week : undefined,
    });
    const c = await played(runs, schedule);
    expect(await c.all()).toBe('complete');
    await judgeCampaign(c.judging);
    const report = pilotReport(await c.dataset('pilot'));
    const { p1, p2 } = report.projects;
    expect(Object.keys(report.projects)).toEqual(['p1', 'p2']);
    expect(p1!.S).toBeNull();
    expect(p1).toMatchObject({
      rules: 4,
      P: {
        runs: 4,
        build: [75, 50, 50, 25],
        final: [75, 50, 50, 25],
        average: 50,
        complete: 0,
        completeAfterBuild: 0,
        dead: 0,
      },
      H: { runs: 1, final: [25], swing: null },
      missedByEveryRun: ['A'],
    });
    // Squares of 25, 0, 0 and -25 are 1250, over 3.
    expect(p1!.P.swing).toBeCloseTo(Math.sqrt(1250 / 3), 9);
    expect(p2!.P).toMatchObject({ complete: 2, completeAfterBuild: 3 });
    expect(p2!.missedByEveryRun).toEqual([]);
    // P cost 2, 3, 4 and 5 on each project, and H 1. The lost one had cost 2.
    expect(report.spentUsd).toBe(4 + 28 + 2 + 2);
    // The run cut by time counts twice for the budget.
    expect(report.countedUsd).toBe(36 + 3);
    expect(report.lossesByTeam.P).toEqual({
      runs: 1,
      measuredUsd: 2,
      countedUsd: 2,
    });
    const others = 1 + (3.1 + 3.1) / 2.8;
    expect(report.projection!.usd).toBeCloseTo(10 * (3.5 * others + 1), 9);
    expect(report.projection!.fromUsd).toBeCloseTo(10 * (2 * others + 1), 9);
    expect(report.projection!.toUsd).toBeCloseTo(10 * (5 * others + 1), 9);
    expect(report.sessions).toContainEqual({
      name: 'H change prepare (haiku)',
      sessions: 2,
      usd: 0.75,
      minutes: 1,
    });
    const text = pilotText(report);
    for (const line of [
      '| p1 | P | 75.0, 50.0, 50.0, 25.0 | 75.0, 50.0, 50.0, 25.0 | 50.0 | 20.4 | 0 of 4 | 0 |',
      // Run 5 has the only second look; the practice is here too.
      '| P | 9 | 2 | 1 | 8 | 9 |',
      '| F | 1 | 0 | 0 | 1 | 1 |',
      '- p1: P averages 50.0%, inside the target of 40% to 70%; it swings by 20.4 points, more than the 12 of the design.',
      '- p1: of its 4 rules, every run missed 1 (A).',
      '- p2: of its 6 rules, every run missed 0.',
      'Spent: US$ 36.00 measured, and US$ 39.00 as the budget counts it',
      'Missing: none.',
      '| P | 1 | US$ 2.00 | US$ 2.00 |',
      'Each of S and F did not run on these projects, and counts as P times 1.11, the distance',
      '| 5. p1 P 2 | at least US$ 3.00 | 0.05 | - |',
      '| 6. p2 P 2 | US$ 3.00 | 0.03 | 42% |',
      '| H change prepare (haiku) | 2 | US$ 0.75 | 1.0 |',
      'About US$ 122.50 for the 40 runs; from US$ 74.29',
    ])
      expect(text).toContain(line);
    expect(text).toMatch(/p2: P averages 91\.7%, outside the target/);
    // The limits themselves are inside.
    const target = (average: number, swing: number) =>
      pilotText({
        ...report,
        projects: { p1: { ...p1!, P: { ...p1!.P, average, swing } } },
      });
    expect(target(40, 12)).toContain('inside the target');
    expect(target(40, 12)).toContain('within the 12');
    expect(target(70, 12.1)).toContain('inside the target');
    expect(target(70, 12.1)).toContain('more than the 12');
    expect(target(39.9, 0)).toContain('outside the target');
  });
  test('with Sonnet alone, it has its scores and enters the projection', async () => {
    const slots = pilotSchedule(['p1', 'p2'], false, true);
    // On the first project H obeys no rule, and on the second one of six.
    const wrong = { P: '', S: 'B', H: 'A B C D NEW', F: '' };
    const c = await played(
      ({ arm }) => ({
        files: { 'src/app.ts': `wrong: ${wrong[arm]}\n` },
        costs: arm === 'S' ? [2, 3] : [1, 1],
      }),
      slots,
    );
    await c.all();
    await judgeCampaign(c.judging);
    const report = pilotReport(await c.dataset('pilot'));
    const { p1 } = report.projects;
    expect(p1!.S).toMatchObject({ final: [75, 75], swing: 0, dead: 0 });
    expect(p1!.H.dead).toBe(1);
    expect(report.projects.p2!.H.dead).toBe(0);
    const f = (2 * 3.1) / 2.8;
    expect(report.projection!.usd).toBeCloseTo(10 * (2 + f + 5 + 2), 9);
    const text = pilotText(report);
    expect(text).toContain('| p1 | S | 75.0, 75.0 | 75.0, 75.0 | 75.0 | 0.0 |');
    expect(text).toContain('P, S and H are measured. F did not run');
  });
  test('one rule of ten is dead, and two are not', async () => {
    const c = await played(system, schedule);
    await c.all();
    await judgeCampaign(c.judging);
    const data = await c.dataset('pilot');
    const rules = Array.from({ length: 10 }, (_, i) => `R${i}`);
    const right = (n: number) =>
      Object.fromEntries(rules.map((id, i) => [id, i < n]));
    const deadWith = (n: number) =>
      pilotReport({
        ...data,
        runs: data.runs.map((r) => ({ ...r, final: right(n) })),
      }).projects.p1!.P.dead;
    expect([deadWith(1), deadWith(2)]).toEqual([4, 0]);
  });
  test('two runs are enough for a swing', async () => {
    const c = await played(system, schedule);
    await c.conduct(system);
    await c.seePractice();
    await c.conduct(system, { stopping: () => c.played.length > 4 });
    await endCampaign(c.judging, 'enough');
    await judgeCampaign(c.judging);
    const { projects } = pilotReport(await c.dataset('pilot'));
    expect([projects.p1!.P.swing, projects.p2!.P.swing]).toEqual([0, null]);
  });
  test('says what it cannot say', async () => {
    const c = await played(system, schedule);
    await c.conduct(system);
    await c.seePractice();
    await c.conduct(system, { stopping: () => c.played.length > 2 });
    await endCampaign(c.judging, 'the token expired');
    await judgeCampaign(c.judging);
    const report = pilotReport(await c.dataset('pilot'));
    expect(report.projection).toBeNull();
    expect(report.projects.p2).toMatchObject({
      P: { runs: 0, average: null, swing: null },
      missedByEveryRun: [],
    });
    expect(report.missing).toHaveLength(9);
    const text = pilotText(report);
    expect(text).toContain('No projection');
    expect(text).toContain('- p2: P has no run.');
    expect(text).toContain('its swing needs two runs');
    expect(text).toContain('Missing: p2 P 1, p1 P 2');
  });
});
