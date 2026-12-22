import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { ScriptedAction } from '../scripts/evals/adapters/scripted';
import { parseTask } from '../scripts/evals/value-plan';
import { PROVISIONAL_PROMPTS } from '../scripts/evals/value-prompts';
import { LIMITS } from '../scripts/evals/value-runner';
import { saysBlocked, taskId } from '../scripts/evals/value-work';
import { CLI_TEST_TIMEOUT_MS } from './helpers/timeouts';
import {
  act,
  HAIKU,
  openStand,
  recordOf,
  sandboxed,
  SONNET,
  usage,
  write,
  type Played,
  type Stand,
} from './helpers/value-run';

/** The arms where Haiku works on what Sonnet prepared (#365): the same rules, one test each. */
interface ArmFixture {
  arm: 'P';
  /** `second` depends on `first`; `third` on nothing. In the order they are worked. */
  ids: { first: string; second: string; third: string };
  /** The script with which Sonnet declares the three. */
  prepare: string;
  /** Scripts of Haiku: work that passes the check, and work that fails it, saying `spoiled`. */
  solve: (id: string) => string;
  spoil: (id: string) => string;
}
const PLAN_IDS = { first: '01-first', second: '02-second', third: '03-third' };
const planFile = (id: string, depends: string) =>
  write(
    `work/${id}.md`,
    `# ${id}\ndepends: ${depends}\ncheck: cat src/${id}.txt; grep -q good src/${id}.txt`,
  );
const plan: ArmFixture = {
  arm: 'P',
  ids: PLAN_IDS,
  prepare:
    planFile(PLAN_IDS.first, 'none') +
    planFile(PLAN_IDS.second, PLAN_IDS.first) +
    planFile(PLAN_IDS.third, ''),
  solve: (id) => `echo good > src/${id}.txt`,
  spoil: (id) => `echo spoiled > src/${id}.txt`,
};

describe('what the models write', () => {
  test.each([
    [
      'depends: 01-cars, 02-fees\ncheck: bun test src/a.test.ts',
      ['01-cars', '02-fees'],
      'bun test src/a.test.ts',
    ],
    [
      '- **Depends:** `work/01-cars.md` 02-fees.md\n- **Check:** `bun test a`',
      ['01-cars', '02-fees'],
      'bun test a',
    ],
    ['depends: none\ncheck:', [], ''],
    ['Depends on: 01\nno command', ['01'], ''],
    ['depends:\ncheck: grep "a: b" x | head', [], 'grep "a: b" x | head'],
  ])('the task %j', (text, dependsOn, check) => {
    expect(parseTask(text)).toEqual({ dependsOn, check });
  });
  test.each([
    ['01-cars', '01-cars'],
    ['- `work/01-cars.md`', '01-cars'],
    ['* method:Visit.leave ', 'method:Visit.leave'],
    ['', ''],
  ])('the id in %j', (text, id) => {
    expect(taskId(text)).toBe(id);
  });
  test.each([
    ['{"status":"blocked","summary":""}', true],
    ['I cannot.\n```json\n{ "status": "blocked" }\n```', true],
    ['{"status":"done","summary":"blocked"}', false],
    ['blocked', false],
    [null, false],
  ])('the answer %j', (finalText, blocked) => {
    expect(saysBlocked({ finalText } as never)).toBe(blocked);
  });
});

describe.skipIf(!sandboxed)('a run in two hands', () => {
  let stand: Stand;
  beforeAll(async () => {
    stand = await openStand();
  }, 120_000);
  afterAll(() => stand?.close());

  /** The sessions of a run in order, without their numbers. */
  const steps = ({ requests }: Played) => requests.map((r) => r.id.slice(4));
  /** How each task ended, pass by pass. */
  const outcomes = async ({ outDir }: Played, stage = 'build') =>
    (await readFile(join(outDir, 'work.jsonl'), 'utf8'))
      .trim()
      .split('\n')
      .map(
        (line) =>
          JSON.parse(line) as {
            stage: string;
            step: string;
            id: string;
            finished: boolean;
            why?: string;
          },
      )
      .filter((o) => o.stage === stage);

  describe.each([plan])('$arm', ({ arm, ids, prepare, solve, spoil }) => {
    const { first, second, third } = ids;
    const name = (id: string) => id.replaceAll(/[^\w-]+/g, '-');
    const run = (
      script: ScriptedAction[],
      options: Parameters<Stand['run']>[1] = {},
    ) => {
      let left = 1 + script.length;
      return stand.run([act(prepare), ...script], {
        arm,
        // The first session past the script ends the run: what comes after it proves nothing.
        outsideFailure: () => Promise.resolve(left-- > 0 ? null : 'no script'),
        ...options,
      });
    };
    const done = (id: string) => act(`${solve(id)}; echo '{"status":"done"}'`);
    const failed = (id: string) =>
      act(`${spoil(id)}; echo '{"status":"done"}'`);
    const blocked = act(`echo '{"status":"blocked","summary":"no plate"}'`);
    const look = act('cat work/results.md');

    test(
      'goes from start to end: the tasks in order, by Haiku, between two sessions of Sonnet',
      async () => {
        const played = await run([
          done(first),
          done(second),
          done(third),
          look,
          act('true'),
          act('true'),
        ]);
        expect(steps(played)).toEqual([
          'build-prepare',
          `build-work-${name(first)}`,
          `build-work-${name(second)}`,
          `build-work-${name(third)}`,
          'build-second-look',
          'change-prepare',
          'change-second-look',
        ]);
        const long = { model: SONNET, reasoningEffort: 'medium' };
        const work = { model: HAIKU, timeoutMs: LIMITS.workSessionMs };
        expect(played.requests).toMatchObject([
          long,
          work,
          work,
          work,
          long,
          long,
          long,
        ]);
        expect(played.requests[1]!.reasoningEffort).toBeUndefined();
        const prompts = PROVISIONAL_PROMPTS[arm];
        expect(played.requests[0]!.prompt).toBe(prompts.build.prepare);
        expect(played.requests[1]!.prompt).toContain(prompts.build.work);
        expect(played.requests[4]!.prompt).toContain(prompts.build.secondLook);
        expect(played.requests[4]!.prompt).toContain('work/results.md');
        const results = await played.said('build-second-look');
        for (const id of Object.values(ids))
          expect(results).toContain(`## ${id}: finished`);
        const record = recordOf(played);
        expect(record.arm).toBe(arm);
        expect(record.sessions.map((s) => s.step)).toEqual([
          'prepare',
          'work',
          'work',
          'work',
          'second-look',
          'prepare',
          'second-look',
        ]);
      },
      CLI_TEST_TIMEOUT_MS * 2,
    );

    test.each([
      ['says that it failed', `echo '{"status":"failed"}'`],
      ['says nothing that can be read', 'echo I am done'],
      ['ends in error', 'exit 1'],
      ['is cut by its limit', 'sleep 20'],
    ])(
      'the check runs when the session %s, and decides',
      async (_, end) => {
        const played = await run([act(`${solve(first)}; ${end}`)], {
          limits: { ...LIMITS, workSessionMs: 1500 },
        });
        expect((await outcomes(played))[0]).toMatchObject({
          id: first,
          finished: true,
        });
        expect(steps(played)[2]).toBe(`build-work-${name(second)}`);
      },
      CLI_TEST_TIMEOUT_MS * 2,
    );

    test(
      'a failed check gives one correction, with its output, and no more',
      async () => {
        const played = await run([
          failed(first),
          done(first),
          failed(second),
          failed(second),
          done(third),
          look,
        ]);
        expect(steps(played).slice(1, 6)).toEqual([
          `build-work-${name(first)}`,
          `build-work-${name(first)}`,
          `build-work-${name(second)}`,
          `build-work-${name(second)}`,
          `build-work-${name(third)}`,
        ]);
        const [, once, again] = played.requests;
        expect(once!.prompt).not.toContain('spoiled');
        expect(again!.prompt).toContain('Previous attempt failure');
        expect(again!.prompt).toContain('spoiled');
        const results = await played.said('build-second-look');
        expect(results).toContain(`## ${first}: finished`);
        expect(results).toContain(
          `## ${second}: unfinished (the check failed)`,
        );
        expect(results).toContain('spoiled');
      },
      CLI_TEST_TIMEOUT_MS * 2,
    );

    test(
      '"blocked" gives no correction, and what depends on it waits, both until after the second look',
      async () => {
        const played = await run([
          blocked,
          done(third),
          look,
          done(first),
          done(second),
        ]);
        expect(steps(played).slice(0, 6)).toEqual([
          'build-prepare',
          `build-work-${name(first)}`,
          `build-work-${name(third)}`,
          'build-second-look',
          `build-redo-${name(first)}`,
          `build-redo-${name(second)}`,
        ]);
        const results = await played.said('build-second-look');
        expect(results).toContain(
          `## ${first}: unfinished (returned by the model)`,
        );
        expect(results).toContain('no plate');
        expect(results).toContain(
          `## ${second}: unfinished (it depends on unfinished work: ${first})`,
        );
        const redone = (await outcomes(played)).filter(
          (o) => o.step === 'redo',
        );
        expect(redone.map((o) => [o.id, o.finished])).toEqual([
          [first, true],
          [second, true],
        ]);
      },
      CLI_TEST_TIMEOUT_MS * 2,
    );

    test(
      'what is unfinished after the redo stays so, and the run goes on to its end',
      async () => {
        const played = await run([
          failed(first),
          failed(first),
          done(third),
          look,
          failed(first),
          failed(first),
          act('true'),
          blocked,
          act('true'),
          blocked,
        ]);
        expect(steps(played)).toEqual([
          'build-prepare',
          `build-work-${name(first)}`,
          `build-work-${name(first)}`,
          `build-work-${name(third)}`,
          'build-second-look',
          `build-redo-${name(first)}`,
          `build-redo-${name(first)}`,
          'change-prepare',
          // A stage starts with what the one before it left unfinished.
          `change-work-${name(first)}`,
          'change-second-look',
          `change-redo-${name(first)}`,
        ]);
        expect(
          (await outcomes(played, 'change')).map((o) => o.finished),
        ).toEqual([false, false, false, false]);
        expect(recordOf(played).sessions).toHaveLength(11);
        expect(await readdir(played.outDir)).toContain('change');
      },
      CLI_TEST_TIMEOUT_MS * 2,
    );

    test(
      'a finished task runs again when the second look, or the plan of the change, lists it',
      async () => {
        const played = await run([
          done(first),
          done(second),
          done(third),
          act(`printf -- '- ${third}\\n' > work/redo.txt`),
          done(third),
          act(`echo '${first}' > work/redo.txt`),
          done(first),
          act('ls work'),
        ]);
        expect(steps(played).slice(4)).toEqual([
          'build-second-look',
          `build-redo-${name(third)}`,
          'change-prepare',
          `change-work-${name(first)}`,
          // The list is used once.
          'change-second-look',
        ]);
        expect(await played.said('change-second-look')).not.toContain(
          'redo.txt',
        );
      },
      CLI_TEST_TIMEOUT_MS * 2,
    );

    test(
      'without time left no session starts, and the tasks say so',
      async () => {
        const played = await run([act('sleep 20')], {
          limits: { ...LIMITS, stageMs: { build: 4000, change: 1 } },
        });
        expect(steps(played)).toEqual([
          'build-prepare',
          `build-work-${name(first)}`,
        ]);
        expect(
          (await outcomes(played)).find((o) => o.id === third),
        ).toMatchObject({ finished: false, why: 'the stage has no time left' });
      },
      CLI_TEST_TIMEOUT_MS * 2,
    );

    test(
      'what Haiku writes outside its place does not stay',
      async () => {
        const played = await run([
          act(
            `${solve(first)}; echo x > new.md; echo x > work/new.md; for f in package.json src/contract.ts work/*; do echo x > $f; done; rm node_modules; mv work gone; echo end`,
          ),
        ]);
        const at = (id: string) => {
          const request = played.requests.find((r) => r.id.endsWith(id))!;
          return join(played.outDir, 'sessions', request.id, 'project');
        };
        const [before, after] = [
          at('build-prepare'),
          at(`build-work-${name(first)}`),
        ];
        const list = async (folder: string) =>
          (await readdir(folder, { recursive: true, withFileTypes: true }))
            .filter((entry) => !entry.isDirectory())
            .map((entry) =>
              join(entry.parentPath, entry.name).slice(folder.length + 1),
            )
            .sort();
        const kept = await list(before);
        const now = await list(after);
        expect(now).toEqual(expect.arrayContaining(kept));
        expect(
          now.filter(
            (path) => !kept.includes(path) && !path.startsWith('src/'),
          ),
        ).toEqual([]);
        for (const path of ['package.json', 'src/contract.ts'])
          expect(await readFile(join(after, path), 'utf8')).toBe(
            await readFile(join(before, path), 'utf8'),
          );
        expect((await outcomes(played))[0]).toMatchObject({ finished: true });
      },
      CLI_TEST_TIMEOUT_MS * 2,
    );
  });

  describe('P', () => {
    const { first, second } = PLAN_IDS;
    const good = (id: string) => act(plan.solve(id));
    test(
      'the typecheck is part of the check, on a copy of the project',
      async () => {
        const played = await stand.run(
          [
            act(
              write(
                'work/01-first.md',
                'depends:\ncheck: touch src/made-by-the-check; echo checked',
              ),
            ),
            act(`echo 'export const n: number = "";' > src/n.ts`),
            act(`echo 'export const n: number = 1;' > src/n.ts`),
            act('ls src'),
          ],
          { arm: 'P' },
        );
        expect(played.requests[2]!.prompt).toContain('TS2322');
        expect(played.requests[2]!.prompt).toContain('checked');
        expect((await outcomes(played))[0]!.finished).toBe(true);
        expect(await played.said('build-second-look')).toBe(
          'contract.ts\nn.ts\n',
        );
      },
      CLI_TEST_TIMEOUT_MS,
    );
    test(
      'the text of the task goes to Haiku, and a task whose text changed is new work',
      async () => {
        const played = await stand.run(
          [
            act(planFile(first, '')),
            good(first),
            act(planFile(second, '01') + `echo 'More.' >> work/${first}.md`),
            good(first),
            good(second),
          ],
          { arm: 'P' },
        );
        expect(played.requests[1]!.prompt).toContain(`# ${first}\ndepends:`);
        expect(steps(played).slice(2, 5)).toEqual([
          'build-second-look',
          `build-redo-${first}`,
          `build-redo-${second}`,
        ]);
        expect(played.requests[3]!.prompt).toContain('More.');
      },
      CLI_TEST_TIMEOUT_MS,
    );
    test(
      'a task whose file is too long to be a prompt does not run, and says so',
      async () => {
        const played = await stand.run(
          [act('mkdir -p work; yes long | head -c 200000 > work/01-first.md')],
          { arm: 'P' },
        );
        expect(steps(played)[1]).toBe('build-second-look');
        expect((await outcomes(played))[0]).toMatchObject({
          finished: false,
          why: 'its file cannot be read',
        });
      },
      CLI_TEST_TIMEOUT_MS,
    );
    test(
      'tasks that depend on each other, or on one that does not exist, wait',
      async () => {
        const played = await stand.run(
          [
            act(
              planFile(first, second) +
                planFile(second, first) +
                planFile('03-lost', '09-none'),
            ),
          ],
          { arm: 'P' },
        );
        expect(steps(played)).not.toContain(`build-work-${first}`);
        const why = (await outcomes(played))
          .filter((o) => o.step === 'work')
          .map((o) => `${o.id}: ${o.why}`);
        expect(why).toEqual([
          // What waits for itself is known only when nothing else is left.
          '03-lost: it depends on unfinished work: 09-none',
          `${first}: it depends on unfinished work: ${second}`,
          `${second}: it depends on unfinished work: ${first}`,
        ]);
      },
      CLI_TEST_TIMEOUT_MS,
    );
    test(
      'the record says how much of the final code came from Sonnet, and what each session cost',
      async () => {
        const body = (name: string, lines: number) =>
          `export function ${name}() {\n${'  console.log(1);\n'.repeat(lines)}}`;
        const spent = (model: string) => ({ usage: usage(model, 100) });
        const played = await stand.run(
          [
            act(
              write('src/shared.ts', body('shared', 1)) +
                write('work/01-first.md', 'depends:\ncheck: true'),
              spent(SONNET),
            ),
            act(write('src/first.ts', body('first', 3)), spent(HAIKU)),
          ],
          { arm: 'P' },
        );
        const record = recordOf(played);
        expect(record).toMatchObject({ arm: 'P', sonnetShare: 0.25 });
        expect(record.sessions.slice(0, 2)).toMatchObject([
          { model: 'sonnet', costUsd: 0.003, cutByTime: false },
          { model: 'haiku', cutByTime: false },
        ]);
        expect(record.sessions[1]!.costUsd).toBeCloseTo(0.00015, 10);
      },
      CLI_TEST_TIMEOUT_MS,
    );
  });
});
