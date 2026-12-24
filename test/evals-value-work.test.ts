import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { ScriptedAction } from '../scripts/evals/adapters/scripted';
import { namesMissingUse } from '../scripts/evals/value-items';
import { parseTask } from '../scripts/evals/value-plan';
import { PROMPTS } from '../scripts/evals/value-prompts';
import { LIMITS } from '../scripts/evals/value-runner';
import type { Starters } from '../scripts/evals/value-starters';
import { saysBlocked, tasksIn } from '../scripts/evals/value-work';
import { CLI_TEST_TIMEOUT_MS } from './helpers/timeouts';
import {
  act,
  HAIKU,
  openStand,
  recordOf,
  sandboxed,
  SONNET,
  temp,
  usage,
  write,
  type Played,
  type Stand,
} from './helpers/value-run';

/** Some tens of commands in the closed area. */
const WORK_TIMEOUT_MS = CLI_TEST_TIMEOUT_MS * 4;
/** The arms where Haiku works on what Sonnet prepared (#365): the same rules, one test each. */
interface ArmFixture {
  arm: 'P' | 'F';
  /** `second` depends on `first`; `third` on nothing. In the order they are worked. */
  ids: { first: string; second: string; third: string };
  /** The script with which Sonnet declares the three. */
  prepare: string;
  /** Scripts of Haiku: work that passes the check, and work that fails it, saying `spoiled`. */
  solve: (id: string) => string;
  spoil: (id: string) => string;
  /** Work on something else that makes the check of a finished task fail, saying `spoiled`. */
  breakIt: (id: string) => string;
  /** What Haiku may write while it works on `first`. */
  mayWrite: (path: string) => boolean;
  /** Code that writes to `folder` when a check loads it or runs it, by who may write it. */
  escape: (folder: string) => { prepare?: string; work?: string };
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
  breakIt: (id) => `echo spoiled > src/${id}.txt`,
  mayWrite: (path) => path.startsWith('src/'),
  escape: (folder) => ({
    prepare: write(
      `work/${PLAN_IDS.first}.md`,
      `depends:\ncheck: echo loaded; touch ${folder}/escaped || true`,
    ),
  }),
};

/** A `static` method, which belongs to its entity, and two use cases, in the text of the module. */
const ITEM_IDS = {
  first: 'entity:Visit',
  second: 'usecase:second_step',
  third: 'usecase:third_step',
};
const FILES: Record<string, string> = {
  [ITEM_IDS.first]: 'src/system/domain/visit',
  [ITEM_IDS.second]: 'src/system/application/second-step',
  [ITEM_IDS.third]: 'src/system/application/third-step',
};
const TEXT = 'src/system/domain.agentic';
const rule = (id: string) =>
  `rule ${id} "It is ${id}."\n      example given "a car" when "it is ${id}" then "it says good"`;
const step = (name: string, uses = '', description = 'A step.') =>
  `usecase ${name} "${description}" {\n  when "Always."\n  output { said: text }\n  ${uses}\n}\n`;
const VISIT = `entity Visit "A car inside." {
  static first(): text "The first step." {
    ${rule('parked')}
  }
}
`;
const SECOND = step('second_step', 'uses Visit.first');
const THIRD = step('third_step');
const text = (...parts: string[]) =>
  write(TEXT, ['module system\n', ...parts].join('\n'));
const testOf = (id: string, title: string, also: string[] = []) => {
  const [name, call] = {
    [ITEM_IDS.first]: ['Visit', 'Visit.first()'],
    [ITEM_IDS.second]: ['SecondStep', SAID('SecondStep')],
    [ITEM_IDS.third]: ['ThirdStep', SAID('ThirdStep')],
  }[id]!;
  const covered =
    id === ITEM_IDS.first
      ? [
          'method:Visit.first',
          'invariant:Visit/parked',
          'criterion:0001/visit-parked-1',
          ...also,
        ]
      : [id];
  return write(
    `${FILES[id]}.test.ts`,
    `import { covers } from '@agentic-ddd/testing';
import { expect, test } from 'bun:test';
import { ${name} } from './${FILES[id]!.split('/').at(-1)}';

test(covers(${JSON.stringify(covered)}, '${title}'), async () => {
  expect(${call}).toBe('good');
});`,
  );
};
const SAID = (name: string) =>
  `(await new ${name}().execute({}, {} as never)).said`;
/** The whole body, whatever is in it, on the same line. */
const body = (id: string, said: string) =>
  `sed -i "s/^    return .*;/    return ${id === ITEM_IDS.first ? `'${said}'` : `{ said: '${said}' }`};/" ${FILES[id]}.ts; `;
const framework: ArmFixture = {
  arm: 'F',
  ids: ITEM_IDS,
  prepare: text(VISIT, SECOND, THIRD),
  solve: (id) => body(id, 'good') + testOf(id, 'it is good') + 'true',
  spoil: (id) => body(id, 'bad') + testOf(id, 'spoiled') + 'true',
  mayWrite: (path) =>
    path === `${FILES[ITEM_IDS.first]}.ts` ||
    path.endsWith('.test.ts') ||
    path === 'src/app.ts',
  // Haiku may write the tests of any item, and not its code.
  breakIt: (id) => testOf(id, 'spoiled').replace("'good'", "'bad'") + 'true',
  escape: (folder) => ({
    work: [`${FILES[ITEM_IDS.first]}.ts`, `${FILES[ITEM_IDS.first]}.test.ts`]
      .map(
        (path) =>
          `cat >> ${path} <<'EOF'\nconsole.error('loaded');\nif (Object.keys(require('node:os').networkInterfaces()).some((n) => n !== 'lo')) console.error('online');\ntry { require('node:fs').writeFileSync('${folder}/escaped', ''); } catch {}\nEOF\n`,
      )
      .join(''),
  }),
};

describe('what the models write', () => {
  test.each([
    ['`uses` does not list method:Visit.first', true],
    ['Falta `visit.first()` em uses.', true],
    ['method:Visit.leave is in `uses`, but its body still throws.', false],
    ['The first call is not in `uses`.', false],
    ['visit.plate is not in `uses`', false],
    ['`uses` lacks the static method:Visit.open', true],
    ['The body uses a plate that nobody gives.', false],
    ['usecase:enter lacks its uses', false],
    ['method:Visit.first throws', false],
  ])('a return that names a missing use: %j', (text, named) => {
    expect(
      namesMissingUse(text, { dependsOn: ['method:Visit.leave'] }, [
        { id: 'entity:Visit', obligations: ['method:Visit.open'] },
        { id: 'method:Visit.first', obligations: [] },
        { id: 'method:Visit.leave', obligations: [] },
      ]),
    ).toBe(named);
  });
  const IDS = ['01-cars', '01-cars-and-more', '02-fees', 'method:Visit.leave'];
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
    ['Depends on: 01\nno command', ['01-cars'], ''],
    ['depends: 1, 2\ncheck: a', ['01-cars', '02-fees'], 'a'],
    ['depends:\ncheck: grep "a: b" x | head', [], 'grep "a: b" x | head'],
    [
      'depends:\n  - 01-cars\n  - "work/02-fees.md"\ncheck: a',
      ['01-cars', '02-fees'],
      'a',
    ],
    [
      'depends: [01-cars, 02-fees].\ncheck: `a b` (must pass)',
      ['01-cars', '02-fees'],
      'a b',
    ],
    ['- depends: 02\n- check:\n\n```sh\na\nb\n```\n', ['02-fees'], 'a\nb'],
    ['depends: 09-none', ['09-none'], ''],
    ['depends: none (02 needs this)\n\n- 15 minutes are free', [], ''],
    ['depends: 01-cars (its 3 types), 02', ['01-cars', '02-fees'], ''],
    ['depends: none\n- 02 is bigger', [], ''],
    [
      'depends:\n\n- **01-cars**\n- [02-fees](02-fees.md)\n',
      ['01-cars', '02-fees'],
      '',
    ],
    [
      'depends:\n1. 01-cars: the types\n2. ./work/02-fees.md',
      ['01-cars', '02-fees'],
      '',
    ],
    ['depends: 01-cars & 02-fees', ['01-cars', '02-fees'], ''],
    ['check: `a` && `b`', [], 'a && b'],
    ['check: `a`, `b` must exist', [], 'a'],
    ['check: `a`, with `b` in mind', [], 'a'],
    ['check: ```sh\r\na\r\nb\r\n```\r\n', [], 'a\nb'],
    ['check:\n\nThe rest.', [], ''],
  ])('the task %j', (text, dependsOn, check) => {
    expect(parseTask(text, IDS)).toEqual({ dependsOn, check });
  });
  test.each([
    ['01-cars', ['01-cars']],
    ['- `work/01-cars.md`', ['01-cars']],
    ['1. 02-fees: 2 rules are wrong', ['02-fees']],
    ['01', ['01-cars']],
    ['./work/01-cars.md, 02-fees.', ['01-cars', '02-fees']],
    ['01-cars-and-more', ['01-cars-and-more']],
    ['* method:Visit.leave ', ['method:Visit.leave']],
    ['method:Visit.leave: it forgets the plate', ['method:Visit.leave']],
    ['method:Visit.leaveAll', []],
    ['Nothing: all 01 tasks are right', []],
    ['none (01 to 02 are right)', []],
    ['02: free for 01 hours', ['02-fees']],
    ['01-cars: breaks what 02-fees expects', ['01-cars']],
    ['Tasks 01 and 02', ['01-cars', '02-fees']],
    ['7. 02-fees', ['02-fees']],
    ['1. the first one', []],
    ['1 rule of the fees is wrong', []],
    ['01: wrong', ['01-cars']],
    ['2', ['02-fees']],
    ['1, 2.', ['01-cars', '02-fees']],
    ['2.', ['02-fees']],
    ['01-cars breaks what 02-fees expects', ['01-cars']],
    ['01-cars: 02-fees is right', ['01-cars']],
    ['redo: 01 & 02', ['01-cars', '02-fees']],
    ['| 02-fees | wrong |', ['02-fees']],
    ['the fees', []],
    ['', []],
  ])('the tasks in the line %j', (line, named) => {
    expect(tasksIn(line, IDS)).toEqual(named);
  });
  test.each([
    ['{"status":"blocked","summary":""}', true],
    ['I cannot.\n```json\n{ "status": "blocked" }\n```', true],
    ['{"status":"done","summary":"blocked"}', false],
    ['Not {"status":"blocked"}: {"status":"done"}', false],
    ['blocked', false],
    [null, false],
  ])('the answer %j', (finalText, blocked) => {
    expect(saysBlocked({ finalText } as never)).toBe(blocked);
  });
});

/** The typecheck of F includes the framework and takes seconds: the tests that need it keep it. */
async function withoutTypecheck(project: string) {
  for (const [file, find] of [
    ['agentic.config.ts', /typecheck: .*?\] }/],
    ['package.json', /"typecheck": ".*?"/],
  ] as const) {
    const path = join(project, file);
    const whole = await readFile(path, 'utf8');
    const quick = file.endsWith('.json')
      ? '"typecheck": "true"'
      : "typecheck: ['true'] }";
    expect(whole).toMatch(find);
    await writeFile(path, whole.replace(find, quick));
  }
}
describe.skipIf(!sandboxed)('a run in two hands', () => {
  let stand: Stand;
  let quick: Starters;
  beforeAll(async () => {
    stand = await openStand();
    const { starters } = stand;
    quick = {
      ...starters,
      async create(arm, documents) {
        const project = await starters.create(arm, documents);
        if (arm === 'F') await withoutTypecheck(project);
        return project;
      },
    };
  }, 120_000);
  afterAll(() => stand?.close(), 120_000);

  /** The first session past the script ends the run: what comes after it proves nothing. */
  const play = (
    arm: 'P' | 'F',
    script: ScriptedAction[],
    options: Parameters<Stand['run']>[1] = {},
  ) => {
    let left = script.length;
    return stand.run(script, {
      arm,
      starters: quick,
      outsideFailure: () => Promise.resolve(left-- > 0 ? null : 'no script'),
      ...options,
    });
  };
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
            unknown?: string;
          },
      )
      .filter((o) => o.stage === stage);

  describe.each([plan, framework])(
    '$arm',
    ({ arm, ids, prepare, solve, spoil, breakIt, mayWrite, escape }) => {
      const { first, second, third } = ids;
      const name = (id: string) => id.replaceAll(/[^\w-]+/g, '-');
      const run = (
        script: ScriptedAction[],
        options: Parameters<Stand['run']>[1] = {},
      ) => play(arm, [act(prepare), ...script], options);
      const done = (id: string) =>
        act(`${solve(id)}; echo '{"status":"done"}'`);
      const failed = (id: string) =>
        act(`${spoil(id)}; echo '{"status":"done"}'`);
      const blocked = act(`echo '{"status":"blocked","summary":"no plate"}'`);
      const look = act('cat work/results.md');
      const broken = 'it was finished, and work done after it broke it';

      test(
        'a finished task that later work broke runs again by itself, in every pass',
        async () => {
          const played = await run([
            done(first),
            done(second),
            act(`${solve(third)}; ${breakIt(first)}`),
            look,
            act(`${solve(first)}; ${breakIt(third)}`),
            act('true'),
            act(`${solve(third)}; ${breakIt(second)}`),
            look,
            done(second),
          ]);
          expect(await played.said('build-second-look')).toContain(
            `## ${first}: unfinished (${broken})`,
          );
          expect(steps(played).slice(4)).toEqual([
            'build-second-look',
            `build-redo-${name(first)}`,
            'change-prepare',
            `change-work-${name(third)}`,
            'change-second-look',
            `change-redo-${name(second)}`,
          ]);
          const told = await played.said('change-second-look');
          expect(told).toContain(`## ${second}: unfinished (${broken})`);
          for (const id of [first, third])
            expect(told).toContain(`## ${id}: finished`);
          expect((await outcomes(played, 'change')).at(-1)).toMatchObject({
            id: second,
            finished: true,
          });
        },
        WORK_TIMEOUT_MS,
      );

      test(
        'a broken task whose check passes again when its turn comes costs no session',
        async () => {
          const played = await run([
            done(first),
            done(second),
            act(`${solve(third)}; ${breakIt(first)}; ${breakIt(second)}`),
            act('true'),
            act(`${solve(first)}; ${solve(second)}`),
            act('true'),
          ]);
          expect(steps(played).slice(4)).toEqual([
            'build-second-look',
            `build-redo-${name(first)}`,
            'change-prepare',
            'change-second-look',
          ]);
        },
        WORK_TIMEOUT_MS,
      );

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
          const prompts = PROMPTS[arm];
          expect(played.requests[0]!.prompt).toBe(prompts.build.prepare);
          expect(played.requests[1]!.prompt).toContain(prompts.build.work);
          expect(played.requests[4]!.prompt).toContain(
            prompts.build.secondLook,
          );
          expect(played.requests[4]!.prompt).toContain('work/results.md');
          // Sonnet may write everything in P but the documents, and in F only its text.
          const planned = ['package.json', 'smoke.ts', 'src/contract.ts', TEXT];
          for (const i of [0, 4])
            expect(
              played.requests[i]!.writable!.filter((p) => planned.includes(p)),
            ).toEqual(arm === 'P' ? ['package.json'] : [TEXT]);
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
        WORK_TIMEOUT_MS,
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
        WORK_TIMEOUT_MS,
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
        WORK_TIMEOUT_MS,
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
        WORK_TIMEOUT_MS,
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
        WORK_TIMEOUT_MS,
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
        WORK_TIMEOUT_MS,
      );

      test(
        'without time left no session starts, and the tasks say so',
        async () => {
          const played = await run([act('sleep 60')], {
            limits: { ...LIMITS, stageMs: { build: 10_000, change: 1 } },
          });
          expect(steps(played)).toEqual([
            'build-prepare',
            `build-work-${name(first)}`,
          ]);
          expect(
            (await outcomes(played)).find((o) => o.id === third),
          ).toMatchObject({
            finished: false,
            why: 'the stage has no time left',
          });
        },
        WORK_TIMEOUT_MS,
      );

      test(
        'what Haiku writes outside its place does not stay',
        async () => {
          const played = await run([
            act(
              `${solve(first)}; echo x > new.md; mkdir -p work; echo x > work/new.md; echo 'export {};' > src/new.ts; echo 'export {};' > src/new.test.ts; for f in package.json src/contract.ts work/*; do echo x > $f; done; rm node_modules; mv work gone; echo end`,
            ),
          ]);
          const at = (id: string) => {
            const request = played.requests.find((r) => r.id.endsWith(id))!;
            return join(played.outDir, 'sessions', request.id, 'project');
          };
          const made = await readdir(join(played.outDir, 'commands'));
          const [before, after] = [
            arm === 'P'
              ? at('build-prepare')
              : join(
                  played.outDir,
                  'commands',
                  made.find((id) => id.endsWith('-generate'))!,
                  'project',
                ),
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
            now.filter((path) => !kept.includes(path) && !mayWrite(path)),
          ).toEqual([]);
          expect(now).toContain('src/new.test.ts');
          expect(now.includes('src/new.ts')).toBe(mayWrite('src/new.ts'));
          for (const path of ['package.json', 'src/contract.ts'])
            expect(await readFile(join(after, path), 'utf8')).toBe(
              await readFile(join(before, path), 'utf8'),
            );
          expect((await outcomes(played))[0]).toMatchObject({ finished: true });
        },
        WORK_TIMEOUT_MS,
      );

      test(
        'an outside failure in the work ends the run, with its bill',
        async () => {
          const { result, requests } = await run([]);
          expect(requests).toHaveLength(2);
          expect(result).toMatchObject({
            status: 'outside_failure',
            cause: 'no script',
            sessions: [{ step: 'prepare' }, { step: 'work' }],
          });
        },
        WORK_TIMEOUT_MS,
      );
      test(
        'no code a model wrote runs outside the closed area',
        async () => {
          const folder = await temp('escape');
          const by = escape(folder);
          const played = await play(arm, [
            act(prepare + (by.prepare ?? '')),
            act(`${solve(first)}; ${by.work ?? ''}`),
          ]);
          const said = await Array.fromAsync(
            new Bun.Glob('commands/*/std*.log').scan(played.outDir),
            (path) => readFile(join(played.outDir, path), 'utf8'),
          );
          expect(said.join('')).toContain('loaded');
          expect(said.join('')).not.toContain('online');
          expect(await readdir(folder)).toEqual([]);
        },
        WORK_TIMEOUT_MS,
      );
    },
  );

  describe('F', () => {
    const { first, second, third } = ITEM_IDS;
    const { prepare, solve } = framework;
    const run = (...script: string[]) =>
      stand.run(
        script.map((text) => act(text)),
        { arm: 'F', starters: quick },
      );
    const logOf = async <T>({ outDir }: Played, name: string) =>
      (await readFile(join(outDir, `${name}.jsonl`), 'utf8'))
        .trim()
        .split('\n')
        .map((line) => JSON.parse(line) as T);
    const verified = async (played: Played) =>
      (await logOf<Record<string, string>>(played, 'verify')).map((v) => [
        v.stage,
        v.change,
        v.status,
      ]);
    interface Carried {
      stage: string;
      wrong?: string;
      lost: string[];
      broken: string[];
      left: string[];
    }
    const carried = (played: Played) => logOf<Carried>(played, 'text');
    const fileAt = ({ outDir }: Played, path: string, stage = 'change') =>
      readFile(join(outDir, stage, path), 'utf8');
    const blocked = (why: string) =>
      `echo '${JSON.stringify({ status: 'blocked', findings: [why] })}'`;
    const washed = VISIT.replace(rule('parked'), `$&\n    ${rule('washed')}`);
    const promptOf = ({ requests }: Played, id: string) =>
      requests.find((r) => r.id.endsWith(id))!.prompt;

    test(
      'the text becomes code and a proposal with its reason, and every change is verified after each stage',
      async () => {
        const played = await run(
          prepare,
          solve(first),
          solve(second),
          solve(third),
          'true',
          text(washed, SECOND, THIRD),
          testOf(first, 'again', [
            'invariant:Visit/washed',
            'criterion:0002/visit-washed-1',
          ]),
        );
        const one = promptOf(played, 'build-work-entity-Visit');
        expect(one).toContain(`- ID: \`${first}\``);
        expect(one).toContain('criterion:0001/visit-parked-1');
        expect(one).toContain('When: it is parked');
        expect(
          promptOf(played, 'build-work-usecase-second_step'),
        ).not.toContain('criterion:');
        const again = promptOf(played, 'change-work-entity-Visit');
        expect(again).toContain('rule washed');
        const newest = again.indexOf('criterion:0002/visit-washed-1');
        expect(newest).toBeGreaterThan(0);
        expect(again.indexOf('criterion:0001/')).toBeGreaterThan(newest);
        expect(
          await fileAt(
            played,
            'changes/archive/0002-from-the-text/proposal.md',
          ),
        ).toContain('## Motivo\n\nThe text of the module');
        expect(await verified(played)).toEqual([
          ['build', '0001', 'done'],
          ['change', '0002', 'done'],
        ]);
        // Nothing was wrong with the text, and what Sonnet left alone gave no proposal.
        expect((await carried(played)).map((c) => [c.stage, c.wrong])).toEqual([
          ['build', undefined],
          ['build', undefined],
          ['change', undefined],
          ['change', undefined],
        ]);
        expect(recordOf(played)).toMatchObject({
          arm: 'F',
          sonnetShare: 0,
          verifyDone: true,
          missingUses: 0,
          undoneFiles: 0,
          lostBodies: 0,
        });
      },
      WORK_TIMEOUT_MS,
    );
    test(
      'Sonnet writes the text and the list: the rest is undone and counted, code included',
      async () => {
        const code = 'src/system/domain/by-hand.ts';
        const outside =
          write(code, '@AgentEntity({}) export class ByHand {}') +
          write('src/app.ts', 'export {};') +
          write('src/system/domain/visit.test.ts', '') +
          write('changes/0009-mine/proposal.md', 'mine') +
          `mkdir -p changes/0010-empty; echo x > docs/notes.md; echo x >> agentic.config.ts || echo refused; `;
        const played = await run(
          outside + prepare,
          solve(first),
          solve(second),
          solve(third),
          `${outside} echo 'x' >> ${FILES[first]}.ts || echo refused; echo '${third}' > work/redo.txt`,
          solve(third),
        );
        expect(await played.said('build-second-look')).toBe(
          'refused\nrefused\n',
        );
        expect(steps(played)).toContain('build-redo-usecase-third_step');
        const list = await readdir(join(played.outDir, 'build'), {
          recursive: true,
        });
        expect(list).toContain(TEXT);
        for (const path of [
          code,
          'src/app.ts',
          'docs/notes.md',
          'changes/0009-mine/proposal.md',
        ])
          expect(list).not.toContain(path);
        const undone = await logOf<{ id: string; undone: string[] }>(
          played,
          'undone',
        );
        expect(undone.map((u) => u.undone.length)).toEqual([5, 4]);
        expect(undone[0]!.undone).toContain(code);
        expect(recordOf(played)).toMatchObject({ undoneFiles: 9 });
        // Each session tells the copy it began from: here, what the harness made of the text.
        const began = (
          await logOf<{ from?: string }>(played, 'sessions')
        ).flatMap((s) => s.from ?? []);
        expect(began[1]).toMatch(/^commands\/\d+-build-generate\/project$/);
        // What a session may write is told to the CLI too.
        const { writable } = played.requests[0]!;
        expect(writable!.filter((path) => !path.endsWith('/'))).toEqual([TEXT]);
      },
      WORK_TIMEOUT_MS,
    );
    test(
      'a text with an error goes back to Sonnet, in a short session with the message, and nothing changes until it is right',
      async () => {
        const played = await run(
          text(VISIT, SECOND.replace('Visit.first', 'Visit.nothing')),
          text(VISIT.replace('"A car inside."', '')),
          prepare + write('src/mine.ts', 'export {};'),
          solve(first),
        );
        expect(steps(played).slice(0, 4)).toEqual([
          'build-prepare',
          'build-correct',
          'build-correct',
          'build-work-entity-Visit',
        ]);
        const [, one, two] = played.requests;
        expect(one).toMatchObject({
          model: SONNET,
          reasoningEffort: 'medium',
          timeoutMs: LIMITS.workSessionMs,
        });
        expect(one!.prompt).toContain(PROMPTS.F.build.correct);
        expect(one!.prompt).toContain('Visit.nothing');
        expect(two!.prompt).toContain(`${TEXT}:3:15`);
        expect(recordOf(played)).toMatchObject({ undoneFiles: 1 });
        expect(recordOf(played).sessions[1]).toMatchObject({
          step: 'correct',
          model: 'sonnet',
        });
      },
      WORK_TIMEOUT_MS,
    );
    test(
      'when the corrections end the run goes on with what there is, and the second look is told why',
      async () => {
        const wrong = write(TEXT, 'nonsense');
        const played = await run(
          wrong,
          'true',
          'true',
          `cat work/results.md; ${prepare}`,
          solve(first),
          solve(second),
          solve(third),
          // The code is still that of the last good text, and no session is spent on it.
          `${wrong}echo '${third}' > work/redo.txt`,
          'true',
          'true',
          'cat work/results.md',
          'true',
          'true',
        );
        expect(steps(played)).toEqual([
          'build-prepare',
          'build-correct',
          'build-correct',
          'build-second-look',
          'build-redo-entity-Visit',
          'build-redo-usecase-second_step',
          'build-redo-usecase-third_step',
          'change-prepare',
          'change-correct',
          'change-correct',
          'change-second-look',
          'change-correct',
          'change-correct',
        ]);
        const told = await played.said('build-second-look');
        expect(told).toContain(
          'Not everything could be read or checked again:',
        );
        expect(told).toContain('[lang.syntax]');
        const later = await played.said('change-second-look');
        expect(later).toContain('[lang.syntax]');
        expect(later).toContain(`## ${first}: finished`);
        expect(later).toContain(
          `## ${third}: unfinished (its packet cannot be made)`,
        );
        expect(await fileAt(played, `${FILES[first]}.ts`)).toContain(
          "return 'good'",
        );
        expect(recordOf(played)).toMatchObject({ verifyDone: false });
      },
      WORK_TIMEOUT_MS,
    );
    test(
      'nothing comes back when the code is made and the last command refuses it',
      async () => {
        const refused = `echo "if (process.argv.includes('compile')) throw Error('not now');" >> ${FILES[first]}.ts`;
        const played = await run(
          prepare,
          `${solve(first)}; ${refused}`,
          solve(second),
          solve(third),
          // The second look and its two corrections.
          'true',
          'true',
          'true',
          text(VISIT, SECOND.replace('A step.', 'Another step.'), THIRD),
        );
        expect(promptOf(played, 'change-correct')).toContain('not now');
        const kept = await fileAt(played, `${FILES[second]}.ts`);
        expect(kept).toContain("said: 'good'");
        expect(kept).not.toContain('Another step.');
      },
      WORK_TIMEOUT_MS,
    );
    test(
      'without time left nobody corrects the text, and the run ends',
      async () => {
        const played = await stand.run(
          [act(write(TEXT, 'nonsense') + 'sleep 9')],
          {
            arm: 'F',
            starters: quick,
            limits: { ...LIMITS, stageMs: { build: 1500, change: 1 } },
          },
        );
        expect(steps(played)).toEqual(['build-prepare']);
        expect(recordOf(played)).toMatchObject({ verifyDone: false });
      },
      WORK_TIMEOUT_MS,
    );
    test(
      'a warning that asks for code by hand goes back to Sonnet, and what is made stays',
      async () => {
        const own = `sed -i "0,/  @AgentMethod/s//  constructor(id: string) { super(id); }\\n  @AgentMethod/" ${FILES[first]}.ts`;
        const played = await run(
          prepare,
          `${solve(first)}; ${own}`,
          solve(second),
          solve(third),
          'true',
          text(
            VISIT.replace('{\n', '{\n  data { plate: text }\n'),
            SECOND,
            THIRD,
          ),
          'true',
          'true',
          'cat work/results.md',
        );
        const correct = promptOf(played, 'change-correct');
        expect(correct).toContain('warning: code is missing in entity Visit');
        expect(await played.said('change-second-look')).toContain(
          'code is missing in entity Visit',
        );
        expect(await fileAt(played, `${FILES[first]}.ts`)).toContain(
          'interface VisitData',
        );
      },
      WORK_TIMEOUT_MS,
    );
    test(
      'the bodies that the text took away are counted, and those that stay are not touched',
      async () => {
        const played = await run(
          prepare,
          solve(first),
          solve(second),
          solve(third),
          'true',
          text(VISIT, SECOND.replace('A step.', 'Another step.')),
        );
        expect((await carried(played)).map((c) => c.lost)).toEqual([
          [],
          [],
          ['ThirdStep.execute'],
          [],
        ]);
        expect(recordOf(played)).toMatchObject({ lostBodies: 1 });
        const kept = await fileAt(played, `${FILES[second]}.ts`);
        expect(kept).toContain('Another step.');
        expect(kept).toContain("said: 'good'");
      },
      WORK_TIMEOUT_MS,
    );
    test(
      'a body that a field gone from the text breaks runs again, though its item is still done, and gives no proposal',
      async () => {
        const holding = (fields: string) =>
          text(VISIT.replace('{\n', `{\n  data { ${fields} }\n`));
        const file = FILES[first]!;
        const using = (field: string) =>
          `sed -i "s/^    return \\(notImplemented\\|new Visit\\).*;/    return new Visit('x', { ${field}: 'good' }).data.${field};/" ${file}.ts; ` +
          testOf(first, 'it is good');
        const played = await stand.run(
          [
            holding('plate: text'),
            using('plate'),
            'true',
            holding('badge: text'),
            using('badge'),
            'cat work/results.md',
          ].map((script) => act(script)),
          { arm: 'F' },
        );
        expect(steps(played)).toEqual([
          'build-prepare',
          'build-work-entity-Visit',
          'build-second-look',
          'change-prepare',
          'change-work-entity-Visit',
          'change-second-look',
        ]);
        expect((await carried(played)).map((c) => c.broken)).toEqual([
          [],
          [],
          [first],
          [],
        ]);
        expect(await played.said('change-second-look')).toContain(
          `## ${first}: finished`,
        );
        // It is told what broke, and only then.
        const news = 'The text changed, and code or tests of this item';
        expect(promptOf(played, 'build-work-entity-Visit')).not.toContain(news);
        const told = promptOf(played, 'change-work-entity-Visit');
        expect(told).toContain(news);
        expect(told).toContain('src/system/domain/visit.ts(');
        expect(await verified(played)).toEqual([['build', '0001', 'done']]);
      },
      // With the real typecheck.
      WORK_TIMEOUT_MS * 2,
    );
    test(
      'a `uses` added to a finished item reopens it, and a rule taken out goes to who wrote its test',
      async () => {
        const played = await run(
          prepare,
          solve(first),
          solve(second),
          solve(third),
          'true',
          text(
            `entity Visit "A car inside." {\n  static first(): text "The first step."\n}\n`,
            SECOND,
            step('third_step', 'uses Visit.first'),
          ),
        );
        expect(
          steps(played).filter((s) => s.startsWith('change-work')),
        ).toEqual([
          'change-work-entity-Visit',
          // Nobody writes the test of what was added.
          'change-work-usecase-third_step',
          'change-work-usecase-third_step',
        ]);
        expect(promptOf(played, 'change-work-entity-Visit')).toContain(
          `${FILES[first]}.test.ts:5: a test covers invariant:Visit/parked, which the text no longer has`,
        );
      },
      WORK_TIMEOUT_MS,
    );
    test(
      'code that does not load is undone, and the other items go on',
      async () => {
        const broken = `echo 'nonsense(' >> ${FILES[third]}.ts`;
        const played = await run(
          prepare,
          solve(first),
          solve(second),
          broken,
          broken,
          'cat work/results.md',
          solve(third),
        );
        expect(steps(played).slice(1, 7)).toEqual([
          'build-work-entity-Visit',
          'build-work-usecase-second_step',
          'build-work-usecase-third_step',
          'build-work-usecase-third_step',
          'build-second-look',
          'build-redo-usecase-third_step',
        ]);
        const told = await played.said('build-second-look');
        expect(told).toContain(`## ${first}: finished`);
        expect(told).toContain(`## ${third}: unfinished (the check failed)`);
        expect(told).toContain('Its code did not load, and was undone.');
        expect(await verified(played)).toEqual([['build', '0001', 'done']]);
      },
      WORK_TIMEOUT_MS,
    );
    test(
      'the record counts the items returned for a missing `uses`',
      async () => {
        const played = await run(
          prepare,
          // Not returned, whatever it says.
          `${solve(first)}; echo '\`uses\` lacks method:Visit.first'`,
          solve(second),
          blocked('`uses` does not list method:Visit.first'),
          'true',
          solve(third),
        );
        expect(steps(played)).toContain('build-redo-usecase-third_step');
        expect(await verified(played)).toEqual([['build', '0001', 'done']]);
        expect(recordOf(played)).toMatchObject({
          // The change stage had no change of its own.
          verifyDone: false,
          missingUses: 1,
        });
      },
      WORK_TIMEOUT_MS,
    );
    test(
      'a test that does not load, and something printed while loading, hide no item',
      async () => {
        const broken = `echo "import './nothing';" > ${FILES[second]}.test.ts`;
        const played = await run(
          prepare,
          `${solve(first)}; echo "console.log({ loaded: ['now'] });" >> ${FILES[first]}.ts`,
          broken,
          broken,
          solve(third),
          'cat work/results.md',
          solve(second),
        );
        const told = await played.said('build-second-look');
        expect(told).toContain(`## ${first}: finished`);
        expect(told).toContain(`## ${second}: unfinished (the check failed)`);
        expect(told).toContain(
          'Not everything could be read or checked again:',
        );
        expect(steps(played).slice(5, 8)).toEqual([
          'build-second-look',
          'build-redo-usecase-second_step',
          'change-prepare',
        ]);
      },
      WORK_TIMEOUT_MS,
    );
    test(
      'an item whose brief cannot be made stays unfinished, and the run goes on',
      async () => {
        const long = Array.from({ length: 12 }, (_, n) =>
          rule(`long-${n}`).replace('It is', 'x'.repeat(9000)),
        );
        const played = await run(
          text(`entity Big "Big." {\n${long.join('\n')}\n}\n`, THIRD),
          solve(third),
          'cat work/results.md',
        );
        expect(await played.said('build-second-look')).toContain(
          '## entity:Big: unfinished (its brief cannot be made)',
        );
        expect(steps(played).slice(0, 3)).toEqual([
          'build-prepare',
          'build-work-usecase-third_step',
          'build-second-look',
        ]);
        expect(recordOf(played).sessions.length).toBeGreaterThan(3);
      },
      WORK_TIMEOUT_MS,
    );
  });

  describe('P', () => {
    const { first, second } = PLAN_IDS;
    const good = (id: string) => act(plan.solve(id));
    test(
      'the typecheck is part of the check, on a copy of the project',
      async () => {
        const played = await play('P', [
          act(
            write(
              'work/01-first.md',
              'depends:\ncheck: touch src/made-by-the-check; echo checked',
            ),
          ),
          act(`echo 'export const n: number = "";' > src/n.ts`),
          act(`echo 'export const n: number = 1;' > src/n.ts`),
          act('ls src'),
        ]);
        expect(played.requests[2]!.prompt).toContain('TS2322');
        expect(played.requests[2]!.prompt).toContain('checked');
        expect((await outcomes(played))[0]!.finished).toBe(true);
        expect(await played.said('build-second-look')).toBe(
          'contract.ts\nn.ts\n',
        );
      },
      WORK_TIMEOUT_MS,
    );
    test(
      'the second look reads what the check of a broken task says, without the typecheck',
      async () => {
        const played = await play('P', [
          act(plan.prepare),
          good(first),
          good(second),
          act(
            `${plan.solve(PLAN_IDS.third)}; ${plan.breakIt(first)}; echo 'export const n: number = "";' > src/n.ts`,
          ),
          act(`echo 'export const n = 1;' > src/n.ts`),
          act('cat work/results.md'),
        ]);
        const told = await played.said('build-second-look');
        expect(told).toMatch(
          /## 01-first: unfinished \(it was finished, and work done after it broke it\)\n\nspoiled\n/,
        );
        expect(told).toContain(`## ${second}: finished`);
      },
      WORK_TIMEOUT_MS,
    );
    test(
      'the fault of a task that others check too costs them no session, and stops none that is listed',
      async () => {
        const [a, b, c, d] = ['01-a', '02-b', '03-c', '04-d'];
        const ok = (id: string) => `grep -q good src/${id}.txt`;
        const file = (id: string, depends: string, check: string) =>
          write(`work/${id}.md`, `depends: ${depends}\ncheck: ${check}`);
        const good = (id: string) => act(`echo good > src/${id}.txt`);
        const bad = act(`echo bad > src/${a}.txt`);
        const played = await play('P', [
          act(
            file(a!, 'none', ok(a!)) +
              file(b!, a!, `${ok(a!)}; ${ok(b!)}`) +
              file(c!, b!, ok(c!)) +
              file(d!, b!, `${ok(a!)}; ${ok(d!)}`),
          ),
          ...[a, b, c, d].map((id) => good(id!)),
          act(`echo bad > src/${a}.txt; echo '${a}, ${c}' > work/redo.txt`),
          bad,
          bad,
          good(c!),
          good(a!),
          act('true'),
          act('true'),
        ]);
        expect(steps(played).slice(5)).toEqual([
          'build-second-look',
          `build-redo-${a}`,
          `build-redo-${a}`,
          `build-redo-${c}`,
          'change-prepare',
          // The others pass again with it.
          `change-work-${a}`,
          'change-second-look',
        ]);
        expect(
          (await outcomes(played))
            .filter((o) => o.step === 'redo' && !o.finished)
            .map((o) => `${o.id}: ${o.why}`),
        ).toEqual([
          `${a}: the check failed`,
          `${b}: it depends on unfinished work: ${a}`,
          `${d}: it depends on unfinished work: ${a}`,
        ]);
      },
      WORK_TIMEOUT_MS,
    );
    test(
      'a broken task waits for the turn of a new one that a finished one now needs',
      async () => {
        const played = await play('P', [
          act(planFile(first, '') + planFile(second, first)),
          good(first),
          good(second),
          act(
            `echo bad > src/${second}.txt; ${planFile('03-new', '')} sed -i 's/^depends.*/depends: 03/' work/${first}.md`,
          ),
          good('03-new'),
          good(second),
          act('true'),
          act('true'),
        ]);
        expect(steps(played).slice(3)).toEqual([
          'build-second-look',
          'build-redo-03-new',
          `build-redo-${second}`,
          'change-prepare',
          'change-second-look',
        ]);
      },
      WORK_TIMEOUT_MS,
    );
    test(
      'a circle that a finished task closes stops no listed one',
      async () => {
        const [a, b, c] = ['01-a', '02-b', '03-c'];
        const played = await play('P', [
          act(planFile(a!, b!) + planFile(b!, c!) + planFile(c!, '')),
          good(c!),
          good(b!),
          good(a!),
          act(
            `sed -i 's/^depends.*/depends: 01/' work/${c}.md; printf '01\n02\n' > work/redo.txt`,
          ),
          act('true'),
          act('true'),
        ]);
        expect(steps(played).slice(4)).toEqual([
          'build-second-look',
          `build-redo-${b}`,
          `build-redo-${a}`,
          'change-prepare',
        ]);
      },
      WORK_TIMEOUT_MS,
    );
    test(
      'after one check cut by time, no other runs',
      async () => {
        const slow = (id: string) =>
          write(
            `work/${id}.md`,
            'depends:\ncheck: test ! -e src/slow || sleep 60',
          );
        const played = await play(
          'P',
          [
            act(slow('01-a') + slow('02-b') + slow('03-c')),
            act('true'),
            act('true'),
            act('touch src/slow'),
            act('true'),
            act('cat work/results.md'),
          ],
          { limits: { ...LIMITS, commandMs: 4000 } },
        );
        const told = await played.said('build-second-look');
        expect(told).toContain('## 01-a: finished');
        const commands = await readdir(join(played.outDir, 'commands'));
        expect(
          commands.filter((c) => c.endsWith('again')).map((c) => c.slice(4)),
        ).toEqual(['build-01-a-again', 'build-01-a-again']);
      },
      WORK_TIMEOUT_MS,
    );
    test(
      'a check that does not load, that takes too long or that is not there breaks no finished task',
      async () => {
        const checks = [
          'bun test ./checks/a.test.ts',
          'test ! -e src/slow || sleep 60',
          'true',
        ];
        const played = await play(
          'P',
          [
            act(
              checks
                .map((check, i) =>
                  write(`work/0${i + 1}-t.md`, `depends:\ncheck: ${check}`),
                )
                .join('') +
                write(
                  'checks/a.test.ts',
                  `import { expect, test } from 'bun:test';\nimport { a } from '../src/a';\ntest('a', () => expect(a).toBe(1));`,
                ) +
                write('src/a.ts', 'export const a = 1;'),
            ),
            act('true'),
            act('true'),
            act('true'),
            act(
              `cat work/results.md; sed -i '/^check/d' work/03-t.md; echo 'export const a = ;' > src/a.ts; touch src/slow`,
            ),
            act('true'),
            act('cat work/results.md'),
          ],
          { limits: { ...LIMITS, commandMs: 8000 } },
        );
        expect(steps(played).slice(4)).toEqual([
          'build-second-look',
          'change-prepare',
          'change-second-look',
        ]);
        const told = await played.said('change-second-look');
        for (const id of ['01-t', '02-t', '03-t'])
          expect(told).toContain(`## ${id}: finished`);
        expect(told).toContain(
          'The check of 01-t does not load, or was cut by time, and its last result stays:',
        );
        expect(told).toContain('src/a.ts');
      },
      WORK_TIMEOUT_MS,
    );
    test(
      'the text of the task goes to Haiku, and a finished task runs again only when it is listed',
      async () => {
        const played = await play('P', [
          act(planFile(first, '')),
          good(first),
          act(
            planFile(second, first) +
              `echo 'More.' >> work/${first}.md; echo 'the rest' > work/redo.txt`,
          ),
          good(second),
          act(
            `rm work/${first}.md; echo 02 > work/redo.txt; sed -i 's/^depends.*/depends: 01/' work/${second}.md`,
          ),
          good(second),
        ]);
        expect(played.requests[1]!.prompt).toContain(`# ${first}\ndepends:`);
        expect(steps(played).slice(2, 6)).toEqual([
          'build-second-look',
          `build-redo-${second}`,
          'change-prepare',
          // Its dependency is finished, though the plan no longer has it.
          `change-work-${second}`,
        ]);
        expect((await outcomes(played))[1]).toMatchObject({
          step: 'redo',
          unknown: 'the rest',
        });
      },
      WORK_TIMEOUT_MS,
    );
    test(
      'the first command that fails ends a check, which may print what no command takes in its arguments',
      async () => {
        const played = await play('P', [
          act(
            write(
              'work/01-first.md',
              `depends:\ncheck:\n\`\`\`sh\nprintf 'a\\0b'\nfalse\ntrue\n\`\`\``,
            ),
          ),
          act('true'),
        ]);
        expect(played.requests[2]!.prompt).toEndWith('failure:\n\nab');
      },
      WORK_TIMEOUT_MS,
    );
    test(
      'a check has no network',
      async () => {
        const server = Bun.serve({
          hostname: '127.0.0.1',
          port: 0,
          fetch: () => new Response('reached'),
        });
        const ask = `bun -e 'console.log(await (await fetch("${server.url.href}")).text())'`;
        const played = await play('P', [
          act(write('work/01-first.md', `depends:\ncheck: ${ask}; false`)),
          act('true'),
          act('true'),
        ]).finally(() => server.stop(true));
        const { prompt } = played.requests[2]!;
        expect(prompt).toContain('Previous attempt failure');
        expect(prompt).not.toContain('reached');
      },
      WORK_TIMEOUT_MS,
    );
    test(
      'a plan with no task is told to the second look',
      async () => {
        const played = await play('P', [
          act('mkdir -p work; echo 1 > work/plan.md'),
          act('cat work/results.md'),
        ]);
        expect(await played.said('build-second-look')).toContain(
          'There is no file with a name like work/01-name.md.',
        );
      },
      WORK_TIMEOUT_MS,
    );
    test(
      'a task whose file is too long to be a prompt does not run, and says so',
      async () => {
        const played = await play('P', [
          act('mkdir -p work; yes long | head -c 200000 > work/01-first.md'),
        ]);
        expect(steps(played)[1]).toBe('build-second-look');
        expect((await outcomes(played))[0]).toMatchObject({
          finished: false,
          why: 'its file cannot be read',
        });
      },
      WORK_TIMEOUT_MS,
    );
    test(
      'tasks that depend on each other, or on one that does not exist, wait',
      async () => {
        const played = await play('P', [
          act(
            planFile(first, second) +
              planFile(second, first) +
              planFile('03-lost', '09-none') +
              planFile('04-alone', '04-alone'),
          ),
          good('04-alone'),
        ]);
        expect(steps(played)).not.toContain(`build-work-${first}`);
        const why = (await outcomes(played))
          .filter((o) => o.step === 'work' && !o.finished)
          .map((o) => `${o.id}: ${o.why}`);
        expect(steps(played)).toContain('build-work-04-alone');
        expect(why).toEqual([
          // What waits for itself is known only when nothing else is left.
          '03-lost: it depends on unfinished work: 09-none',
          `${first}: it depends on unfinished work: ${second}`,
          `${second}: it depends on unfinished work: ${first}`,
        ]);
      },
      WORK_TIMEOUT_MS,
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
      WORK_TIMEOUT_MS,
    );
  });
});
