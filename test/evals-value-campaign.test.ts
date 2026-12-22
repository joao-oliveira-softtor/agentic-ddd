import { afterAll, describe, expect, test } from 'bun:test';
import {
  appendFile,
  chmod,
  mkdir,
  readdir,
  readFile,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { join } from 'node:path';
import type { AdapterResult, EvalAdapter } from '../scripts/evals/contracts';
import { emptyUsage, unavailable } from '../scripts/evals/contracts';
import { sha256 } from '../scripts/evals/isolation';
import {
  campaignConfig,
  notAllowed,
  notAsFixed,
  openCampaign,
  scheduleOf,
  type CampaignConfig,
} from '../scripts/evals/value-bench';
import { outsideCause, readBill } from '../scripts/evals/value-bill';
import {
  lossesOf,
  note,
  readJournal,
  recordIn,
  runFolder,
  stateOf,
} from '../scripts/evals/value-campaign';
import {
  changedPaths,
  checkSealed,
  filesWith,
  hashOf,
  hashTree,
  readToken,
  writeJson,
} from '../scripts/evals/value-evidence';
import { main, statusText } from '../scripts/evals/value-main';
import { PROMPTS } from '../scripts/evals/value-prompts';
import {
  campaignSchedule,
  inItsBlock,
  orderFrom,
  parseOrder,
  pilotSchedule,
  type Slot,
} from '../scripts/evals/value-schedule';
import { CLI_TEST_TIMEOUT_MS } from './helpers/timeouts';
import { fakeCampaign } from './helpers/value-campaign';
import { removeTemps, temp } from './helpers/value-run';

/** The driver of the campaign (#397). No model is called, and only the bench uses the closed area. */
afterAll(removeTemps);
const PROJECTS = ['p1', 'p2'];
/** The `randomness` of round 1000 of drand, the test vector of R04 (#378). */
const SEED = 'fe290beca10872ef2fb164d2aa4442de4566183ec51c56ff3cd603d930e54fdd';
const PRICES = sha256(
  await readFile(join(import.meta.dir, '../evals/pricing.json')),
);
const DRAWN = orderFrom({ rule: 'draw', seed: SEED });

const pilot: CampaignConfig = {
  kind: 'pilot',
  authorization: { by: 'the owner', date: '2026-12-22', budgetUsd: 60 },
  lossesPerArm: 2,
  frameworkCommit: 'a'.repeat(40),
  cli: { version: '1.0', sha256: 'a'.repeat(64) },
  promptsSha256: hashOf(PROMPTS),
  pricingSha256: PRICES,
  projects: [
    { name: 'p1', version: 'one' },
    { name: 'p2', version: 'one' },
  ],
  practice: true,
  sonnetAlone: false,
};
describe('the schedule', () => {
  test('the drawn order is the one of the published vector', () => {
    expect(DRAWN.lines).toEqual(
      'SPHF PHFS PSFH PHSF FSHP PFSH PFSH PSHF FPSH HSFP'.split(' '),
    );
  });
  test('the rotation of the design is still one word away', () => {
    expect(orderFrom({ rule: 'rotation' }).lines.slice(0, 5)).toEqual([
      'FPSH',
      'PSHF',
      'SHFP',
      'HFPS',
      'FPSH',
    ]);
  });
  test('an order that its seed does not give is refused', () => {
    expect(parseOrder(structuredClone(DRAWN))).toEqual(DRAWN);
    const [first, second, ...rest] = DRAWN.lines;
    for (const lines of [
      [second!, first!, ...rest],
      DRAWN.lines.slice(1),
      [...DRAWN.lines, 'FPSH'],
    ])
      expect(() => parseOrder({ ...DRAWN, lines })).toThrow('source gives');
    expect(() =>
      parseOrder({ ...DRAWN, source: { rule: 'draw', seed: 'F'.repeat(64) } }),
    ).toThrow();
  });
  test('the campaign has 40 runs, five of each team on each project, in the order of the lines', () => {
    const slots = campaignSchedule(PROJECTS, DRAWN);
    expect(slots).toHaveLength(40);
    expect(slots.slice(0, 5)).toEqual([
      { block: 1, project: 'p1', arm: 'S', run: 1 },
      { block: 1, project: 'p1', arm: 'P', run: 1 },
      { block: 1, project: 'p1', arm: 'H', run: 1 },
      { block: 1, project: 'p1', arm: 'F', run: 1 },
      { block: 2, project: 'p2', arm: 'P', run: 1 },
    ]);
    for (const project of PROJECTS)
      for (const arm of ['F', 'P', 'S', 'H'])
        expect(
          slots
            .filter((s) => s.project === project && s.arm === arm)
            .map((s) => s.run),
        ).toEqual([1, 2, 3, 4, 5]);
    expect(slots.every((s) => inItsBlock(s, PROJECTS))).toBe(true);
    expect(inItsBlock({ ...slots[0]!, block: 3 }, PROJECTS)).toBe(false);
    expect(inItsBlock({ ...slots[0]!, project: 'p2' }, PROJECTS)).toBe(false);
  });
  test('the pilot has P four times and H once on each project, and F only on the public sample', () => {
    const slots = pilotSchedule(PROJECTS, true, false);
    const text = (list: Slot[]) =>
      list.map((s) => `${s.block} ${s.project} ${s.arm}${s.run}`).join(', ');
    expect(text(slots)).toBe(
      '1 sample F1, 1 sample P1, 2 p1 P1, 3 p2 P1, 4 p1 P2, 5 p2 P2, 6 p1 P3, 7 p2 P3, 8 p1 P4, 9 p2 P4, 10 p1 H1, 11 p2 H1',
    );
    expect(text(pilotSchedule(['p2'], false, false))).toBe(
      '1 p2 P1, 2 p2 P2, 3 p2 P3, 4 p2 P4, 5 p2 H1',
    );
  });
  test('Sonnet alone enters the pilot only if the owner wants it', () => {
    const without = pilotSchedule(PROJECTS, true, false);
    const slots = pilotSchedule(PROJECTS, true, true);
    expect(slots.slice(0, without.length)).toEqual(without);
    expect(slots.slice(without.length)).toEqual([
      { block: 12, project: 'p1', arm: 'S', run: 1 },
      { block: 13, project: 'p2', arm: 'S', run: 1 },
      { block: 14, project: 'p1', arm: 'S', run: 2 },
      { block: 15, project: 'p2', arm: 'S', run: 2 },
    ]);
    const { sonnetAlone: _, ...silent } = pilot;
    expect(campaignConfig.parse(silent)).toEqual(pilot);
    expect(scheduleOf(pilot)).toHaveLength(12);
    expect(scheduleOf({ ...pilot, sonnetAlone: true })).toHaveLength(16);
  });
});

describe('why a session ended', () => {
  const retry = { type: 'system', subtype: 'api_retry', error_status: 529 };
  const answer = { type: 'assistant', message: { id: 'm' } };
  const gaveUp = { type: 'assistant', error: 'rate_limit', message: {} };
  const end = (status?: number | null) => ({
    type: 'result',
    is_error: true,
    api_error_status: status,
  });
  const rejected = {
    type: 'rate_limit_event',
    rate_limit_info: { status: 'rejected' },
  };
  const allowed = {
    type: 'rate_limit_event',
    rate_limit_info: { status: 'allowed' },
  };
  async function cause(
    events: object[],
    part: Partial<AdapterResult> = {},
    tail = '',
  ) {
    const log = join(await temp('log'), 'stdout.log');
    const lines = events.map((e) => JSON.stringify(e));
    await writeFile(log, lines.join('\n') + tail);
    return outsideCause({
      transport: 'infra_error',
      finalText: null,
      exitCode: 1,
      signal: null,
      sessionId: unavailable(),
      observedModel: unavailable(),
      modelRevision: unavailable(),
      usage: emptyUsage(),
      durationMs: 1,
      evidence: ['x/process.json', log],
      diagnostic: 'claude_transport: Error: native result is an error',
      ...part,
    });
  }
  const REFUSED = 'service error: it refused, or did not answer';
  test.each([
    [
      'the limit of the subscription',
      [answer, rejected, gaveUp, end(429)],
      'subscription limit',
    ],
    ['a 429 with no limit told', [answer, allowed, end(429)], REFUSED],
    ['an overload', [answer, retry, end(529)], 'service error: 529'],
    ['a server error', [answer, end(500)], 'service error: 500'],
    ['a refused token', [end(401)], 'service error: 401'],
    ['no connection at the end', [answer, retry, gaveUp, end(null)], REFUSED],
    ['a request the team made too long', [answer, end(400)], null],
    ['one too large', [answer, end(413)], null],
    ['an error with no code after an answer', [retry, answer, end(null)], null],
    ['the end of its turns', [answer, end()], null],
  ])('%s', async (_, events, expected) => {
    expect(await cause(events)).toBe(expected);
  });
  test('a session cut by time is of the team, unless it was waiting for the service', async () => {
    const cut = { transport: 'timeout', diagnostic: 'deadline_exceeded' };
    const part = cut as Partial<AdapterResult>;
    expect(await cause([answer], part)).toBeNull();
    expect(await cause([answer, retry, answer], part)).toBeNull();
    expect(await cause([answer, retry, allowed], part)).toBe(REFUSED);
    expect(await cause([rejected, retry], part)).toBe('subscription limit');
    expect(await cause([answer, retry], part, '\n{"type":"assis')).toBe(
      REFUSED,
    );
  });
  test('a finished session has no cause, whatever happened in it', async () => {
    const events = [rejected, retry, answer];
    expect(await cause(events, { transport: 'finished' })).toBeNull();
  });
  test('what the machine did is a cause, and too much output is not', async () => {
    const diagnostic = 'spawn_or_collection: Error: no memory';
    expect(await cause([answer], { diagnostic })).toBe(
      `harness stopped: ${diagnostic}`,
    );
    expect(await cause([answer], { diagnostic: 'output_limit' })).toBeNull();
    expect(await cause([], { evidence: [], diagnostic: null })).toBeNull();
  });
});

describe('what a run cost', () => {
  async function bill(lines: object[], refused = false, tail = '') {
    const outDir = await temp('bill');
    const text = lines.map((l) => JSON.stringify(l) + '\n').join('');
    await writeFile(join(outDir, 'sessions.jsonl'), text + tail);
    return readBill(outDir, refused);
  }
  const started = (id: string, model = 'sonnet') => ({
    id,
    model,
    started: 'now',
  });
  const ended = (
    id: string,
    costUsd: number,
    cutByTime = false,
    model = 'sonnet',
  ) => ({ id, model, costUsd, cutByTime, transport: 'x' });
  test('a session cut by time counts twice, and only for the budget', async () => {
    const lines = [
      started('1'),
      ended('1', 1),
      started('2'),
      ended('2', 2, true),
    ];
    expect(await bill(lines)).toEqual({
      sessions: 2,
      measuredUsd: 3,
      countedUsd: 5,
      last: '2',
    });
  });
  test('a session with no measure is never free for the budget', async () => {
    const lost = [started('1'), ended('1', 1), started('2')];
    const expected = { sessions: 2, measuredUsd: 1, last: '2' };
    expect(await bill(lost)).toEqual({ ...expected, countedUsd: 4.1 });
    // A line cut in the middle is the same as none.
    expect(await bill(lost, false, '{"id":"2","cost')).toEqual({
      ...expected,
      countedUsd: 4.1,
    });
    expect(
      await bill([started('1', 'haiku'), ended('1', 0, true, 'haiku')]),
    ).toMatchObject({ measuredUsd: 0, countedUsd: 0.5 });
  });
  test('a session the driver refused cost nothing', async () => {
    expect(
      await bill([started('1'), ended('1', 1), started('2')], true),
    ).toMatchObject({ sessions: 1, countedUsd: 1 });
  });
  test('a run that never began a session cost nothing', async () => {
    expect(await readBill(await temp('empty'), false)).toMatchObject({
      sessions: 0,
      countedUsd: 0,
    });
  });
});

describe.skipIf(process.platform !== 'linux')('conducting', () => {
  const all = campaignSchedule(PROJECTS, DRAWN);
  /** Two blocks are enough for most tests. */
  const slots = all.slice(0, 8);
  const range = (from: number, to: number) =>
    Array.from({ length: to - from + 1 }, (_, i) => from + i);
  const refused = { outside: 'service error: 529' };

  test('every run once, in the order, each with its block and its cost', async () => {
    const c = await fakeCampaign(all);
    expect(await c.conduct()).toMatchObject({ why: 'complete' });
    expect(c.played).toEqual(range(1, 40));
    const journal = await readJournal(c.folder);
    const started = journal.filter((e) => e.event === 'started');
    expect(
      started.map(({ block, project, arm, run }) => ({
        block,
        project,
        arm,
        run,
      })),
    ).toEqual(all);
    const state = await c.state();
    expect(state.measuredUsd).toBe(80);
    expect(await c.conduct()).toMatchObject({ why: 'complete' });
    expect(c.played).toHaveLength(40);
  });

  test('a run lost to the service starts again in the same place, and both are paid for', async () => {
    const c = await fakeCampaign(slots);
    const runs = (_: Slot, number: number, attempt: number) =>
      number === 3 && attempt === 1 ? refused : {};
    const stop = await c.conduct(runs);
    expect(stop.why).toBe('lost');
    expect(stop.text).toContain('service error: 529');
    expect(c.played).toEqual([1, 2, 3]);
    expect(await c.conduct(runs)).toMatchObject({ why: 'complete' });
    expect(c.played).toEqual([1, 2, 3, ...range(3, 8)]);
    const state = await c.state();
    expect(state.measuredUsd).toBe(18);
    expect(lossesOf(state, 'H')).toBe(1);
    expect(state.places[2]).toMatchObject({ missing: false });
    const [lost] = state.places[2]!.lost;
    expect(lost).toMatchObject({ attempt: 1, measuredUsd: 2 });
  });

  test('a run of S or H lost twice is missing, and the next one starts', async () => {
    const c = await fakeCampaign(slots);
    const runs = (_: Slot, number: number, attempt: number) =>
      number === 3
        ? { costs: [1], outside: `service error: 50${attempt}` }
        : {};
    await c.conduct(runs);
    const stop = await c.conduct(runs);
    expect(stop.why).toBe('lost');
    expect(stop.text).toContain('service error: 502');
    expect(stop.text).toContain('stays missing');
    expect(await c.conduct(runs)).toMatchObject({ why: 'complete' });
    expect(c.played).toEqual([1, 2, 3, 3, ...range(4, 8)]);
    const { places } = await c.state();
    expect(places.filter((p) => p.missing).map((p) => p.number)).toEqual([3]);
  });

  test.each([
    ['P', 2],
    ['F', 4],
  ])('a run of %s lost twice stops until the owner answers', async (_, bad) => {
    const c = await fakeCampaign(slots);
    const runs = (_: Slot, number: number) => (number === bad ? refused : {});
    await c.conduct(runs);
    expect(await c.conduct(runs)).toMatchObject({ why: 'missing' });
    expect(await c.conduct(runs)).toMatchObject({ why: 'missing' });
    expect(c.played.filter((n) => n > bad)).toEqual([]);
    await note(c.folder, {
      event: 'allowed',
      reason: 'go on',
      budgetUsd: 1000,
      lossesPerArm: 2,
    });
    expect(await c.conduct(runs)).toMatchObject({ why: 'complete' });
    expect(c.played.filter((n) => n === bad)).toHaveLength(2);
  });

  test('more than two losses in one team stop the campaign', async () => {
    const c = await fakeCampaign(all);
    const runs = ({ arm }: Slot, _: number, attempt: number) =>
      arm === 'H' && attempt === 1 ? refused : {};
    const stops = [];
    for (let i = 0; i < 4; i++) stops.push((await c.conduct(runs)).why);
    expect(stops).toEqual(['lost', 'lost', 'losses', 'losses']);
    const played = c.played.length;
    await note(c.folder, {
      event: 'allowed',
      reason: 'three',
      budgetUsd: 1000,
      lossesPerArm: 3,
    });
    expect(await c.conduct(runs)).toMatchObject({ why: 'losses' });
    expect(c.played.length).toBeGreaterThan(played);
  });

  test('an error of the harness is told, and the run is not taken as finished', async () => {
    const c = await fakeCampaign(slots);
    const stop = await c.conduct((_, number) =>
      number === 2
        ? {
            before: () => {
              throw Error('no space left\nsecond line');
            },
          }
        : {},
    );
    expect(stop.text).toContain('harness stopped: Error: no space left');
    expect(stop.text).not.toContain('second line');
  });

  test('a failure before any session does not use up the one new start', async () => {
    const c = await fakeCampaign(slots);
    const nothing = () => ({ costs: [], outside: 'harness stopped: early' });
    for (let i = 0; i < 3; i++)
      expect(await c.conduct(nothing)).toMatchObject({ why: 'lost' });
    expect(await c.conduct()).toMatchObject({ why: 'complete' });
    expect(c.played).toEqual([1, 1, 1, ...range(1, 8)]);
  });

  describe('the budget', () => {
    test('a run that may not fit does not start', async () => {
      // Two dollars a run, and 3.1 expected for S and F.
      const c = await fakeCampaign(slots, { budgetUsd: 10 });
      const stop = await c.conduct();
      expect(stop.why).toBe('budget');
      expect(c.played).toEqual([1, 2, 3, 4]);
      const { countedUsd } = await c.state();
      expect(countedUsd).toBe(8);
      expect(await c.conduct()).toMatchObject({ why: 'budget' });
      await note(c.folder, {
        event: 'allowed',
        reason: 'more',
        budgetUsd: 1000,
        lossesPerArm: 2,
      });
      expect(await c.conduct()).toMatchObject({ why: 'complete' });
      expect(c.played).toEqual(range(1, 8));
    });
    test('the dearest run of a team is what the next one may cost', async () => {
      const c = await fakeCampaign(slots, { budgetUsd: 18 });
      const runs = ({ arm }: Slot) => ({ costs: arm === 'P' ? [4, 4] : [1] });
      // S 1, P 8, H 1, F 1: 11, and another P may cost 8.
      expect(await c.conduct(runs)).toMatchObject({ why: 'budget' });
      expect(c.played).toEqual([1, 2, 3, 4]);
    });
    test('a run dearer than expected stops at the first session past the budget', async () => {
      const c = await fakeCampaign(slots, { budgetUsd: 6 });
      const sessions: number[] = [];
      const runs = () => ({
        costs: [2, 2, 2, 2, 2],
        before: (n: number) => void sessions.push(n),
      });
      expect(await c.conduct(runs)).toMatchObject({ why: 'budget' });
      expect(sessions).toEqual([1, 2, 3]);
      const state = await c.state();
      expect(state.countedUsd).toBe(6);
      expect(state.places[0]!.lost[0]!.cause).toBe('budget');
      // Our own stop is not a failure of the team, and the owner may start it again.
      expect(lossesOf(state, 'S')).toBe(0);
    });
    test('a run that fits to the cent starts', async () => {
      for (const [arm, budgetUsd] of [
        ['S', 3.1],
        ['H', 0.5],
      ] as const) {
        const one = slots.filter((s) => s.arm === arm).slice(0, 1);
        const c = await fakeCampaign(one, { budgetUsd });
        const cheap = () => ({ costs: [0.25, 0.25] });
        expect(await c.conduct(cheap)).toMatchObject({ why: 'complete' });
      }
    });
    test('what the runs before it cost is not there for the next one', async () => {
      const c = await fakeCampaign(slots, { budgetUsd: 6 });
      const sessions: number[] = [];
      const runs = (_: Slot, number: number) => ({
        costs: number === 1 ? [1, 1] : [2, 2, 2, 2],
        before: (n: number) => void (number === 2 && sessions.push(n)),
      });
      expect(await c.conduct(runs)).toMatchObject({ why: 'budget' });
      expect(sessions).toEqual([1, 2]);
    });
    test('a session cut by time counts twice there', async () => {
      const c = await fakeCampaign(slots, { budgetUsd: 8.4 });
      expect(await c.conduct(() => ({ cut: true }))).toMatchObject({
        why: 'budget',
      });
      expect(c.played).toEqual([1, 2]);
      expect(await c.state()).toMatchObject({ measuredUsd: 4, countedUsd: 8 });
    });
  });

  test('asked to stop, it finishes the run that is going', async () => {
    const c = await fakeCampaign(slots);
    let stopping = false;
    const runs = (_: Slot, number: number) => {
      stopping = number === 5;
      return {};
    };
    const options = { stopping: () => stopping };
    expect(await c.conduct(runs, options)).toMatchObject({ why: 'asked' });
    const { places } = await c.state();
    expect(places.filter((p) => p.finished)).toHaveLength(5);
  });

  test('a limit of the subscription almost used holds the next run until it resets', async () => {
    const log = (utilization: number, resetsAt: number) =>
      [
        { type: 'assistant' },
        {
          type: 'rate_limit_event',
          rate_limit_info: {
            status: 'allowed',
            unifiedWindows: {
              five_hour: { utilization, resetsAt },
              seven_day: { utilization: 0.1, resetsAt },
            },
          },
        },
      ]
        .map((e) => JSON.stringify(e))
        .join('\n');
    const later = Math.floor(Date.now() / 1000) + 3600;
    const c = await fakeCampaign(slots);
    expect(await c.conduct(() => ({ log: log(0.79, later) }))).toMatchObject({
      why: 'complete',
    });
    const full = await fakeCampaign(slots);
    const runs = () => ({ log: log(0.8, later) });
    const stop = await full.conduct(runs);
    expect(stop.why).toBe('window');
    expect(stop.text).toContain('at 80% or more');
    expect(stop.text).toContain(new Date(later * 1000).toISOString());
    await note(full.folder, {
      event: 'allowed',
      reason: 'not about the limit',
      budgetUsd: 1000,
      lossesPerArm: 2,
    });
    expect(await full.conduct(runs)).toMatchObject({ why: 'window' });
    expect(full.played).toEqual([1]);
    const past = await fakeCampaign(slots);
    expect(await past.conduct(() => ({ log: log(1, 1000) }))).toMatchObject({
      why: 'complete',
    });
    expect(await full.conduct(runs, { despiteWindow: true })).toMatchObject({
      why: 'complete',
    });
  });

  describe('after the harness dies', () => {
    const start = (folder: string, slot = 1) =>
      note(folder, {
        event: 'started',
        slot,
        attempt: 1,
        ...slots[slot - 1]!,
      });
    test('the run in the middle is paid for, and starts again', async () => {
      const c = await fakeCampaign(slots);
      await start(c.folder);
      const outDir = runFolder(c.folder, 1, 1);
      await mkdir(outDir, { recursive: true });
      const line = (value: object) =>
        appendFile(
          join(outDir, 'sessions.jsonl'),
          JSON.stringify(value) + '\n',
        );
      const session = { id: '001', model: 'sonnet' };
      await line({ ...session, started: 'now' });
      await line({ ...session, costUsd: 1.5, cutByTime: false });
      await line({ ...session, id: '002', started: 'now' });
      expect(await c.conduct()).toMatchObject({ why: 'complete' });
      const { places, measuredUsd, countedUsd } = await c.state();
      expect(places[0]!.lost).toMatchObject([
        {
          cause: 'harness stopped: found in the middle',
          measuredUsd: 1.5,
          countedUsd: 4.6,
        },
      ]);
      expect(measuredUsd).toBe(17.5);
      expect(countedUsd).toBeCloseTo(20.6, 9);
      expect(c.played).toEqual(range(1, 8));
    });
    test('a run that had finished is not paid for again', async () => {
      const c = await fakeCampaign(slots);
      const { fakeRun } = await import('./helpers/value-campaign');
      await start(c.folder);
      await mkdir(join(c.folder, 'runs'));
      const outDir = runFolder(c.folder, 1, 1);
      await fakeRun(slots[0]!, outDir, () => Promise.resolve());
      await c.conduct();
      expect(c.played).toEqual(range(2, 8));
      expect((await c.state()).places[0]!.finished).toMatchObject({
        attempt: 1,
        measuredUsd: 2,
      });
    });
    test(
      'also when it is killed',
      async () => {
        const c = await fakeCampaign(slots);
        const script = join(import.meta.dir, 'fixtures/evals/value-killed.ts');
        const child = Bun.spawn([process.execPath, script, c.folder], {
          stdout: 'pipe',
          stderr: 'inherit',
        });
        const reader = child.stdout.getReader();
        await reader.read();
        // While it lives, no other command works on the campaign.
        await expect(c.conduct()).rejects.toThrow('another command');
        child.kill('SIGKILL');
        await child.exited;
        expect(await c.conduct()).toMatchObject({ why: 'complete' });
        const { places } = await c.state();
        expect(places.slice(0, 3).map((p) => p.lost.length)).toEqual([0, 1, 0]);
        expect(c.played).toEqual(range(2, 8));
      },
      CLI_TEST_TIMEOUT_MS,
    );
  });

  test('a journal or a record that cannot be read is not taken for nothing', async () => {
    const folder = await temp('unreadable');
    const event = { event: 'ended', reason: 'x' } as const;
    await mkdir(join(folder, 'journal.jsonl'));
    expect(await note(folder, event).catch(String)).toContain('EISDIR');
    await mkdir(join(folder, 'record.json'));
    expect(await recordIn(folder, slots[0]!).catch(String)).toContain('EISDIR');
    await mkdir(join(folder, 'sessions.jsonl'));
    expect(await readBill(folder, false).catch(String)).toContain('EISDIR');
  });
  test('a record of another run is refused', async () => {
    const outDir = await temp('record');
    const [slot] = slots;
    const record = { project: 'p1', arm: 'S', run: 1, sessions: [] };
    const read = async (part: object) => {
      await writeJson(join(outDir, 'record.json'), { ...record, ...part });
      return recordIn(outDir, slot!);
    };
    expect(await read({})).toMatchObject(record);
    for (const other of [{ project: 'p2' }, { arm: 'H' }, { run: 2 }])
      expect(await read(other).catch(String)).toContain('of another run');
  });
  test('a journal of another order is refused', async () => {
    const c = await fakeCampaign(slots);
    await c.conduct(undefined, { stopping: () => c.played.length > 2 });
    const other = campaignSchedule(PROJECTS, orderFrom({ rule: 'rotation' }));
    const journal = await readJournal(c.folder);
    expect(() => stateOf(other, journal)).toThrow('not the one of the order');
  });

  test('the operator sees status, cost and losses, and nothing of the systems', async () => {
    const c = await fakeCampaign(slots);
    const runs = (_: Slot, number: number, attempt: number) =>
      number === 3 && attempt === 1 ? refused : { costs: [0.25, 0.5] };
    await c.conduct(runs);
    const middle = statusText(await c.state());
    expect(middle.split('\n').slice(0, 4)).toEqual([
      '1. p1 S 1 (block 1): finished, US$ 0.75',
      '2. p1 P 1 (block 1): finished, US$ 0.75',
      '3. p1 H 1 (block 1): to do, US$ 2.00; lost: service error: 529',
      '4. p1 F 1 (block 1): to do, US$ 0.00',
    ]);
    expect(middle.split('\n').slice(-2)).toEqual([
      'Lost runs by team: F 0, P 0, S 0, H 1 (stops above 2)',
      'Measured US$ 3.50; counted for the budget US$ 3.50 of US$ 1000.00',
    ]);
    for (const word of ['verifyDone', 'sonnetShare', 'missingUses', 'score'])
      expect([middle, ...c.said].join('\n')).not.toContain(word);
  });

  test('each run leaves the hash of each of its files', async () => {
    const c = await fakeCampaign(slots.slice(0, 1));
    await c.conduct(() => ({ files: { 'src/app.ts': 'x' } }));
    const outDir = runFolder(c.folder, 1, 1);
    const hashes = await hashTree(outDir);
    const paths = Object.keys(hashes);
    expect(paths).toEqual([...paths].sort());
    expect(hashes['change/src/app.ts']).toBe(sha256('x'));
    const { finished } = (await c.state()).places[0]!;
    expect(finished!.files).toBe(hashOf(hashes));
    await writeFile(join(outDir, 'change/src/app.ts'), 'y');
    await writeFile(join(outDir, 'new'), '');
    expect(changedPaths(hashes, await hashTree(outDir)).sort()).toEqual([
      'change/src/app.ts',
      'new',
    ]);
  });
});

describe.skipIf(process.platform !== 'linux')('before any money', () => {
  const adapter = (sha = 'a'.repeat(64)) =>
    ({
      probe: () =>
        Promise.resolve({
          id: 'claude-cli',
          version: '1.0',
          executableSha256: sha,
        }),
    }) as unknown as EvalAdapter;
  const { practice: _, sonnetAlone: __, ...rest } = pilot;
  const campaign = {
    ...rest,
    kind: 'campaign',
    signed: true,
    order: DRAWN,
  } as CampaignConfig;

  test.each([
    ['a pilot with its own ceiling', pilot, false, []],
    [
      'a pilot nobody authorized',
      { ...pilot, authorization: null },
      false,
      ['the owner authorized no budget'],
    ],
    ['a signed campaign', campaign, true, []],
    [
      'a campaign before the signature of the reading',
      campaign,
      false,
      ['the rules of the reading are not signed'],
    ],
    [
      'a campaign with nothing',
      { ...campaign, authorization: null, signed: false } as CampaignConfig,
      false,
      [
        'the owner authorized no budget',
        'the campaign is not signed',
        'the rules of the reading are not signed',
      ],
    ],
  ])('%s', (_, config, signed, why) => {
    expect(notAllowed(config, signed)).toEqual(why);
  });
  test('today no campaign may run: the reading of the repository is not signed', () => {
    expect(notAllowed(campaign)).toHaveLength(1);
  });
  test('a budget that is not one, or two projects with one name, are refused', () => {
    const authorization = { ...pilot.authorization!, budgetUsd: 0 };
    expect(() => campaignConfig.parse({ ...pilot, authorization })).toThrow();
    const projects = [pilot.projects[0]!, pilot.projects[0]!];
    expect(() => scheduleOf({ ...pilot, projects })).toThrow('one name');
    const sample = [{ name: 'sample', version: 'one' }];
    expect(() => scheduleOf({ ...pilot, projects: sample })).toThrow(
      'one name',
    );
    const order = { ...DRAWN, lines: DRAWN.lines.toReversed() };
    expect(() => scheduleOf({ ...campaign, order } as CampaignConfig)).toThrow(
      'source gives',
    );
  });

  async function sealedFolder() {
    const root = await temp('sealed');
    await mkdir(join(root, 'p1/one/build'), { recursive: true });
    await writeFile(join(root, 'p1/one/cases.json'), 'cases');
    await writeFile(join(root, 'p1/one/build/a.ts'), 'a');
    await writeFile(join(root, 'notes.txt'), 'of the authors');
    const signed = {
      'p1/one/cases.json': sha256('cases'),
      'p1/one/build/a.ts': sha256('a'),
    };
    return { root, signed };
  }
  test('the sealed files are the signed ones, and a refusal tells none of them', async () => {
    const { root, signed } = await sealedFolder();
    expect(await checkSealed(root, signed)).toBeNull();
    await writeFile(join(root, 'p1/one/cases.json'), 'secret case');
    await writeFile(join(root, 'p1/one/secret-name'), '');
    const why = await checkSealed(root, {
      ...signed,
      'p1/two/cases.json': sha256(''),
    });
    expect(why).toBe(
      'the sealed files are not the signed ones: 1 missing, 1 changed, 1 not signed',
    );
    expect(await checkSealed(await temp('none'), signed)).toContain(
      '2 missing',
    );
  });
  test('each thing that changed is named', async () => {
    const { root: sealedRoot, signed: sealed } = await sealedFolder();
    const place = {
      repository: '',
      sealed: sealedRoot,
      work: '',
      cli: '',
      token: '',
    };
    const means = { adapter: adapter(), prompts: PROMPTS, sealed };
    expect(await notAsFixed(pilot, place, means)).toEqual([]);
    expect(
      await notAsFixed({ ...pilot, pricingSha256: 'b'.repeat(64) }, place, {
        adapter: adapter('b'.repeat(64)),
        prompts: { ...PROMPTS, H: PROMPTS.P },
        sealed: {},
      }),
    ).toEqual([
      'the prompts are not the fixed ones',
      'the price table is not the fixed one',
      'the CLI is not the fixed one: 1.0',
      'the sealed files are not the signed ones: 0 missing, 0 changed, 0 not signed',
    ]);
    const folder = join(await temp('open'), 'campaign');
    await expect(
      openCampaign(folder, { ...pilot, authorization: null }, place, means),
    ).rejects.toThrow('no budget');
    expect(await readdir(join(folder, '..'))).toEqual([]);
  });

  test('the token comes only from a file of its owner, away from the campaign', async () => {
    const [root, away] = [await temp('token'), await temp('away')];
    const token = 'sk-test-0123456789-0123456789';
    const path = join(root, 'token');
    await writeFile(path, `${token}\n`, { mode: 0o600 });
    expect(await readToken(path, [away])).toBe(token);
    const refused = async (path: string, away: string[], why: string) => {
      const error = await readToken(path, away).catch((e: unknown) => e);
      expect(String(error)).toContain(why);
      expect(String(error)).not.toContain(token);
    };
    await refused(path, [away, root], 'inside a folder');
    await symlink(root, join(away, 'link'));
    await refused(join(away, 'link/token'), [root], 'inside a folder');
    await symlink(path, join(away, 'token'));
    await refused(join(away, 'token'), [], 'not there');
    await refused(join(root, 'none'), [], 'not there');
    for (const mode of [0o640, 0o604, 0o610]) {
      await chmod(path, mode);
      await refused(path, [], 'read by others');
    }
    await chmod(path, 0o600);
    await writeFile(path, `${token} and more`);
    await refused(path, [], 'no token');
  });

  test('a secret is found in a name, a file, a link and in base64', async () => {
    const secret = 'sk-test-0123456789-0123456789';
    const root = await temp('search');
    await mkdir(join(root, 'node_modules/x'), { recursive: true });
    await writeFile(join(root, 'clean'), 'sk-test');
    await writeFile(join(root, 'node_modules/x/a'), `= ${secret}\n`);
    await writeFile(join(root, `n-${secret}`), '');
    await symlink(secret, join(root, 'link'));
    await writeFile(
      join(root, 'coded'),
      Buffer.from(`${secret}\nmore`).toString('base64'),
    );
    await writeFile(
      join(root, 'only-begins-the-same'),
      Buffer.from(secret.slice(0, 12)).toString('base64'),
    );
    const found = await filesWith(secret, [root]);
    expect(found.map((p) => p.slice(root.length + 1)).sort()).toEqual([
      'coded',
      'link',
      `n-${secret}`,
      'node_modules/x/a',
    ]);
  });
});

test('the commands refuse what they do not know', async () => {
  expect(await main(['nothing'])).toBe(2);
  expect(await main([])).toBe(2);
  await expect(main(['open', '--config', 'x'])).rejects.toThrow();
  await expect(main(['conduct'])).rejects.toThrow('--campaign is missing');
  await expect(main(['order', '--seed', '12'])).rejects.toThrow();
});

test('the pilot that is written has the prompts and the prices of this repository', async () => {
  const root = join(import.meta.dir, '../evals');
  const config = campaignConfig.parse(
    JSON.parse(
      await readFile(join(root, 'campaigns/value-pilot/campaign.json'), 'utf8'),
    ),
  );
  expect(config).toMatchObject({
    promptsSha256: hashOf(PROMPTS),
    pricingSha256: PRICES,
  });
});
