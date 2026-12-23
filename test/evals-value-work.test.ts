import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { ScriptedAction } from '../scripts/evals/adapters/scripted';
import { namesMissingUse } from '../scripts/evals/value-items';
import { parseTask } from '../scripts/evals/value-plan';
import { PROMPTS } from '../scripts/evals/value-prompts';
import { LIMITS } from '../scripts/evals/value-runner';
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
  /** Prepares code that writes to `folder` when a check loads it or runs it. */
  escape: (folder: string) => string;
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
  escape: (folder) =>
    write(
      `work/${PLAN_IDS.first}.md`,
      `depends:\ncheck: echo loaded; touch ${folder}/escaped || true`,
    ),
};

/** One method and two use cases, in the framework. */
const ITEM_IDS = {
  first: 'method:Visit.first',
  second: 'usecase:second_step',
  third: 'usecase:third_step',
};
const FILES: Record<string, string> = {
  [ITEM_IDS.first]: 'src/parking/domain/visit',
  [ITEM_IDS.second]: 'src/parking/application/second',
  [ITEM_IDS.third]: 'src/parking/application/third',
};
const useCase = (id: string, uses: string) => {
  const name = id.split(':')[1]!;
  return write(
    `${FILES[id]}.ts`,
    `import { notImplemented, type UseCase } from '@agentic-ddd/core';
import { AgentUseCase } from '@agentic-ddd/decorators';
import { z } from 'zod';

const input = z.object({});
const output = z.object({ said: z.string() });
@AgentUseCase({ name: '${name}', description: 'A step.', whenToUse: 'Always.', whenNotToUse: 'Never.', input, output, uses: [${uses}], emits: [] })
export class ${name.replace('_step', 'Step')} implements UseCase<z.infer<typeof input>, z.infer<typeof output>> {
  execute(): Promise<z.infer<typeof output>> {
    return notImplemented();
  }
}`,
  );
};
const COMPILE = 'bun run agentic compile; ';
/** The typecheck includes the framework and takes seconds; one test keeps it. */
const NO_TYPECHECK = `sed -i "s/typecheck: .*] }/typecheck: ['true'] }/" agentic.config.ts; `;
const criterion = (id: string, covers: string) =>
  `  - id: ${id}\n    covers: ["${covers}"]\n    given: a car\n    when: it is ${id}\n    then: it says good\n`;
const proposal = (change: string, modified: string, criteria: string) =>
  write(
    `changes/${change}/proposal.md`,
    `---
id: "${change.slice(0, 4)}"
title: Steps
status: proposed
origin: proposal-first
delta:
  added: [${modified ? '' : ['entity:Visit', ...Object.values(ITEM_IDS)].map((id) => `"${id}"`).join(', ')}]
  modified: [${modified}]
  removed: []
acceptance:
${criteria}---

## Motivo

The test.`,
  );
const DECLARED =
  `sed -i "s#modules: \\[\\]#modules: [{ name: 'parking', path: 'src/parking' }]#" agentic.config.ts; ` +
  proposal('0001-steps', '', criterion('parked', ITEM_IDS.first)) +
  write(
    `${FILES[ITEM_IDS.first]}.ts`,
    `import { AggregateRoot, notImplemented } from '@agentic-ddd/core';
import { AgentEntity, AgentMethod } from '@agentic-ddd/decorators';

@AgentEntity({ description: 'A car inside the car park.' })
export class Visit extends AggregateRoot<string> {
  constructor(id: string) {
    super(id);
  }
  @AgentMethod({ description: 'The first step.' })
  first(): string {
    return notImplemented();
  }
}`,
  ) +
  write(
    'src/parking/domain/entity.test.ts',
    `import { covers } from '@agentic-ddd/testing';
import { expect, test } from 'bun:test';
import { Visit } from './visit';

test(covers(['entity:Visit'], 'a visit has an id'), () => {
  expect(new Visit('x').id).toBe('x');
});`,
  );
const testOf = (id: string, title: string) => {
  const file = FILES[id]!.split('/').at(-1)!;
  const [name, call] =
    id === ITEM_IDS.first
      ? ['Visit', "new Visit('x').first()"]
      : [`${file}Step`, `(await new ${file}Step().execute()).said`];
  return write(
    `${FILES[id]}.test.ts`,
    `import { covers } from '@agentic-ddd/testing';
import { expect, test } from 'bun:test';
import { ${name} } from './${file}';

test(covers(['${id}'${id === ITEM_IDS.first ? ", 'criterion:0001/parked'" : ''}], '${title}'), async () => {
  expect(${call}).toBe('good');
});`,
  );
};
/** The whole body, whatever is in it, on the same line. */
const body = (id: string, said: string) =>
  `sed -i "s/^    return .*;/    return ${id === ITEM_IDS.first ? `'${said}'` : `Promise.resolve({ said: '${said}' })`};/" ${FILES[id]}.ts; `;
const framework: ArmFixture = {
  arm: 'F',
  ids: ITEM_IDS,
  prepare:
    DECLARED +
    useCase(ITEM_IDS.second, `'${ITEM_IDS.first}'`) +
    useCase(ITEM_IDS.third, '') +
    NO_TYPECHECK +
    COMPILE,
  solve: (id) => body(id, 'good') + testOf(id, 'it is good') + 'true',
  spoil: (id) => body(id, 'bad') + testOf(id, 'spoiled') + 'true',
  mayWrite: (path) =>
    path === `${FILES[ITEM_IDS.first]}.ts` || path.endsWith('.test.ts'),
  // Haiku may write the tests of any item, and not its code.
  breakIt: (id) => testOf(id, 'spoiled').replace("'good'", "'bad'") + 'true',
  escape: (folder) =>
    [
      'agentic.config.ts',
      `${FILES[ITEM_IDS.first]}.ts`,
      'src/parking/domain/entity.test.ts',
    ]
      .map(
        (path) =>
          `cat >> ${path} <<'EOF'\nconsole.error('loaded');\ntry { require('node:fs').writeFileSync('${folder}/escaped', ''); } catch {}\nEOF\n`,
      )
      .join('') + COMPILE,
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

describe.skipIf(!sandboxed)('a run in two hands', () => {
  let stand: Stand;
  beforeAll(async () => {
    stand = await openStand();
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
            act(`cat work/results.md; ${breakIt(third)}`),
            done(first),
            done(third),
            act(breakIt(second)),
            done(second),
            look,
          ]);
          expect(await played.said('build-second-look')).toContain(
            `## ${first}: unfinished (${broken})`,
          );
          expect(steps(played).slice(4)).toEqual([
            'build-second-look',
            `build-redo-${name(first)}`,
            `build-redo-${name(third)}`,
            'change-prepare',
            `change-work-${name(second)}`,
            'change-second-look',
          ]);
          const told = await played.said('change-second-look');
          for (const id of Object.values(ids))
            expect(told).toContain(`## ${id}: finished`);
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
          const played = await play(arm, [
            act(prepare + escape(folder)),
            done(first),
          ]);
          const said = await Array.fromAsync(
            new Bun.Glob('commands/*/std*.log').scan(played.outDir),
            (path) => readFile(join(played.outDir, path), 'utf8'),
          );
          expect(said.join('')).toContain('loaded');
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
        { arm: 'F' },
      );
    const verified = async ({ outDir }: Played) =>
      (await readFile(join(outDir, 'verify.jsonl'), 'utf8'))
        .trim()
        .split('\n')
        .map((line) => {
          const v = JSON.parse(line) as Record<string, string>;
          return [v.stage, v.change, v.status];
        });
    const blocked = (why: string) =>
      `echo '${JSON.stringify({ status: 'blocked', findings: [why] })}'`;

    test(
      'the packet goes to Haiku with the archived criteria, the newest first, and every change is verified after each stage',
      async () => {
        const played = await run(
          prepare,
          solve(first),
          solve(second),
          solve(third),
          'true',
          proposal(
            '0002-again',
            `"${first}"`,
            criterion('washed', first) +
              criterion('seen', first).replace(
                /then: .*/,
                'manual: true\n    then: ok',
              ),
          ) +
            `sed -i 's/The first step\\./The first step, again./' ${FILES[first]}.ts; echo '${first}' > work/redo.txt; ${COMPILE}`,
          `sed -i "s#'criterion:0001/parked'#'criterion:0001/parked', 'criterion:0002/washed'#" ${FILES[first]}.test.ts`,
        );
        const [, one, two] = played.requests;
        expect(one!.prompt).toContain(`- ID: \`${first}\``);
        expect(one!.prompt).toContain('criterion:0001/parked');
        expect(one!.prompt).toContain('When: it is parked');
        expect(two!.prompt).not.toContain('criterion:');
        const again = played.requests.find((r) =>
          r.id.endsWith('change-work-method-Visit-first'),
        )!.prompt;
        expect(again).toContain('The first step, again.');
        const newest = again.indexOf('criterion:0002/washed');
        expect(newest).toBeGreaterThan(0);
        expect(again.indexOf('criterion:0001/parked')).toBeGreaterThan(newest);
        expect(again).not.toContain('criterion:0002/seen');
        expect(await verified(played)).toEqual([
          ['build', '0001', 'done'],
          ['change', '0002', 'needs-human'],
        ]);
        expect(recordOf(played)).toMatchObject({
          arm: 'F',
          verifyDone: false,
          missingUses: 0,
        });
      },
      WORK_TIMEOUT_MS,
    );
    test(
      'the record counts the items returned for a missing `uses`, and says when the last change is done',
      async () => {
        const played = await run(
          prepare.replace(NO_TYPECHECK, ''),
          // Not returned, whatever it says.
          `${solve(first)}; echo '\`uses\` lacks method:Visit.first'`,
          solve(second),
          blocked('`uses` does not list method:Visit.first'),
          // Done by Sonnet, and still not checked: it runs again, as in P.
          solve(third),
          `sed -i '1i // One line more.' ${FILES[third]}.ts; ${solve(third)}`,
          proposal('0002-again', `"${first}"`, criterion('washed', first)) +
            `sed -i 's/The first step\\./The first step, again./' ${FILES[first]}.ts; ` +
            `sed -i "s#'criterion:0001/parked'#'criterion:0001/parked', 'criterion:0002/washed'#" ${FILES[first]}.test.ts; ` +
            COMPILE,
        );
        expect(steps(played)).toContain('build-redo-usecase-third_step');
        expect(await verified(played)).toEqual([
          ['build', '0001', 'done'],
          ['change', '0002', 'done'],
        ]);
        expect(recordOf(played)).toMatchObject({
          verifyDone: true,
          missingUses: 1,
        });
      },
      // The one with the real typecheck.
      WORK_TIMEOUT_MS * 2,
    );
    test(
      'a test that does not load, and something printed while loading, hide no item',
      async () => {
        const broken = `echo "import './nothing';" > ${FILES[second]}.test.ts`;
        const played = await run(
          prepare +
            `echo "console.log({ loaded: ['now'] });" >> ${FILES[first]}.ts`,
          solve(first),
          broken,
          broken,
          solve(third),
          'cat work/results.md',
          solve(second),
          `sed -i "s/return 'good';/return notImplemented();/" ${FILES[first]}.ts; ${broken}`,
          solve(first),
          solve(second),
        );
        const told = await played.said('build-second-look');
        expect(told).toContain(`## ${first}: finished`);
        expect(told).toContain(`## ${second}: unfinished (the check failed)`);
        expect(told).toContain(
          'Not everything could be read or checked again:',
        );
        expect(steps(played).slice(5, 9)).toEqual([
          'build-second-look',
          'build-redo-usecase-second_step',
          'change-prepare',
          // A body that is gone is work, though no test can tell.
          'change-work-method-Visit-first',
        ]);
        // The change stage had no change of its own.
        expect(await verified(played)).toEqual([['build', '0001', 'done']]);
        expect(recordOf(played)).toMatchObject({ verifyDone: false });
      },
      WORK_TIMEOUT_MS,
    );
    test(
      'an item whose packet cannot be made stays unfinished, and the second look is told why',
      async () => {
        const played = await run(
          prepare,
          solve(first),
          solve(second),
          solve(third),
          write('changes/0002-broken/proposal.md', 'no frontmatter') +
            `echo '${third}' > work/redo.txt`,
          'true',
          'cat work/results.md',
        );
        const told = await played.said('change-second-look');
        expect(told).toContain(`## ${first}: finished`);
        expect(told).toContain(
          `## ${third}: unfinished (its packet cannot be made)`,
        );
        expect(told).toContain('proposal.frontmatter-missing');
        expect(await verified(played)).toContainEqual([
          'build',
          '0002',
          'no report',
        ]);
      },
      WORK_TIMEOUT_MS,
    );
    test(
      'an item whose brief cannot be made stays unfinished, and the run goes on',
      async () => {
        const long = `sed -i "s/A step\\./$(head -c 110000 /dev/zero | tr '\\0' x)/" ${FILES[second]}.ts; `;
        const played = await run(
          prepare.replace(COMPILE, long + COMPILE),
          solve(first),
          solve(third),
          'cat work/results.md',
        );
        expect(await played.said('build-second-look')).toContain(
          `## ${second}: unfinished (its brief cannot be made)`,
        );
        expect(steps(played)).not.toContain('build-work-usecase-second_step');
        expect(recordOf(played).sessions.length).toBeGreaterThan(4);
      },
      WORK_TIMEOUT_MS,
    );
    test(
      'a project the framework cannot read has no items, and the second look is told why',
      async () => {
        const played = await run(
          `echo 'nonsense(' > agentic.config.ts`,
          `cat work/results.md`,
        );
        expect(steps(played)).toEqual([
          'build-prepare',
          'build-second-look',
          'change-prepare',
          'change-second-look',
        ]);
        const told = await played.said('build-second-look');
        expect(told).toContain(
          'Not everything could be read or checked again:',
        );
        expect(told).toContain('Unexpected end of file');
        expect(recordOf(played)).toMatchObject({ verifyDone: false });
      },
      CLI_TEST_TIMEOUT_MS,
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
