import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { cp, mkdtemp, readdir, readFile, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createSkillsExample } from '../scripts/create-skills-example';
import { readTree, type TreeEntry } from '../scripts/evals/audit';
import { workspaceCommand } from '../scripts/evals/commands';
import type { PreparedSource } from '../scripts/evals/contracts';
import {
  createAttemptWorkspace,
  disposeWorkspace,
} from '../scripts/evals/isolation';
import { inForce, judgeSystem, parseRules } from '../scripts/evals/value-judge';
import { reply } from '../scripts/evals/value-reply';
import {
  loadDocuments,
  MODULE_TEXT,
  PACKAGES,
  prepareStarters,
  readOnlyFiles,
  type Arm,
  type ProjectDocuments,
  type Starters,
  writeFiles,
} from '../scripts/evals/value-starters';
import { frozenSource } from './helpers/evals';
import { CLI_TEST_TIMEOUT_MS } from './helpers/timeouts';

/** The projects the four arms of the value measurement start from (#363). */
const SAMPLE = join(import.meta.dir, '../evals/value-sample');
const ARMS: Arm[] = ['F', 'P', 'S', 'H'];
const OTHERS: Arm[] = ['P', 'S', 'H'];

const temps: string[] = [];
const temp = async (name: string) => {
  const dir = await mkdtemp(join(tmpdir(), `eval-starters-${name}-`));
  temps.push(dir);
  return dir;
};
let documents: ProjectDocuments;
beforeAll(async () => {
  documents = await loadDocuments(SAMPLE);
});
afterAll(async () => {
  for (const dir of temps) await rm(dir, { recursive: true, force: true });
});

describe('the documents of a project', () => {
  test('the build has nothing of the change', () => {
    const build = readOnlyFiles(documents, 'build');
    expect(Object.keys(build).sort()).toEqual([
      'docs/requirements.md',
      'smoke.json',
      'smoke.ts',
      'src/contract.ts',
    ]);
    expect(build['src/contract.ts']).toBe(documents.build.contract);
    expect(build['smoke.json']).toBe(documents.build.smoke);
    for (const text of Object.values(build)) {
      expect(text).not.toContain('BANNED');
      expect(text).not.toContain('Change request');
    }
  });
  test('the change adds the request and brings its contract and sample calls', () => {
    const build = readOnlyFiles(documents, 'build');
    const change = readOnlyFiles(documents, 'change');
    expect(change).toEqual({
      ...build,
      'docs/change.md': documents.change,
      'src/contract.ts': documents.final.contract,
      'smoke.json': documents.final.smoke,
    });
  });
  test.each([
    ['two sample calls', (calls: object[]) => calls.slice(1)],
    [
      'a call without its answer',
      (calls: object[]) =>
        calls.map((call) => ({ ...call, expect: undefined })),
    ],
  ])('%s are refused', async (_, change) => {
    const folder = await temp('documents');
    await cp(SAMPLE, folder, { recursive: true });
    const calls = JSON.parse(documents.final.smoke) as object[];
    await writeFiles(folder, {
      'final/smoke.json': JSON.stringify(change(calls)),
    });
    await expect(loadDocuments(folder)).rejects.toThrow();
  });
});

describe('smoke', () => {
  /** What `bun run smoke` says of a system, outside the closed area: the code is ours. */
  async function smoke(app: string, calls = documents.build.smoke) {
    const root = await temp('smoke');
    await writeFiles(root, {
      ...readOnlyFiles(documents, 'build'),
      'smoke.json': calls,
      'src/app.ts': app,
    });
    const run = Bun.spawnSync([process.execPath, 'smoke.ts'], { cwd: root });
    return {
      app: join(root, 'src/app.ts'),
      code: run.exitCode,
      said: run.stdout.toString() + run.stderr.toString(),
    };
  }
  const answering = (answer: string) =>
    `const op = () => (${answer});\nexport const createApp = () => ({ op });\n`;
  const expecting = (expected: unknown) =>
    JSON.stringify([{ call: 'op', input: {}, expect: expected }]);

  test(
    'the references pass their own sample calls, and the build fails those of the change',
    async () => {
      const app = (stage: string) =>
        readFile(join(SAMPLE, stage, 'src/app.ts'), 'utf8');
      const build = await smoke(await app('build'));
      expect(build.said.match(/^ok /gm)).toHaveLength(3);
      expect(build.code).toBe(0);
      const { smoke: calls } = documents.final;
      expect((await smoke(await app('final'), calls)).code).toBe(0);
      const old = await smoke(await app('build'), calls);
      expect(old.said).toContain('NOT AS EXPECTED leave');
      expect(old.code).toBe(1);
    },
    CLI_TEST_TIMEOUT_MS,
  );
  test.each([
    ['no createApp', 'export {};', 'createApp'],
    [
      'no operation',
      'export const createApp = () => ({});',
      'app[call] is not a function',
    ],
    ['no answer', answering('undefined'), 'NOT PLAIN DATA'],
    ['another answer', answering('{ ok: false }'), 'NOT AS EXPECTED'],
    ['a promise', answering('Promise.resolve({ ok: true })'), 'NOT PLAIN DATA'],
  ])(
    'a system with %s fails, and it says why',
    async (_, app, why) => {
      const { code, said } = await smoke(app, expecting({ ok: true }));
      expect(code).toBe(1);
      expect(said).toContain(why);
    },
    CLI_TEST_TIMEOUT_MS,
  );
  const same: [string, string][] = [
    ['a field that is undefined', '{ ok: true, value: undefined }'],
    ['nested data', '{ ok: true, value: [{ a: null, b: "x", c: 1.5 }] }'],
    ['a date', '{ ok: true, value: new Date(0) }'],
    ['an instance', '{ ok: true, value: new (class { a = 1 })() }'],
    ['an instance inside a list', '{ ok: true, value: [new Map()] }'],
    ['not a number', '{ ok: true, value: NaN }'],
    ['a function', '{ ok: true, value: () => 1 }'],
  ];
  test.each(same)(
    'it takes %s as the judge does',
    async (_, answer) => {
      const { app, said } = await smoke(
        answering(answer),
        expecting({ ok: true }),
      );
      const { createApp } = (await import(app)) as {
        createApp: () => Record<string, () => unknown>;
      };
      const judge = reply(createApp(), { id: '1', call: 'op', input: {} });
      expect(said.includes('NOT PLAIN DATA')).toBe('error' in judge);
    },
    CLI_TEST_TIMEOUT_MS,
  );
  test(
    'it compares what the judge would read: a negative zero is a zero',
    async () => {
      const app = answering('{ ok: true, value: { fee: -0 } }');
      const calls = expecting({ ok: true, value: { fee: 0 } });
      expect(await smoke(app, calls)).toMatchObject({ code: 0 });
    },
    CLI_TEST_TIMEOUT_MS,
  );
  test(
    'a system shared by two calls of createApp fails, as one that reads from the working folder',
    async () => {
      const app = await readFile(join(SAMPLE, 'build/src/app.ts'), 'utf8');
      const inside = '  const inside = new Map<string, number>();\n';
      const shared = await smoke(inside.trim() + app.replace(inside, ''));
      expect(shared.said).toContain('NOT AS EXPECTED enter');
      expect(shared.code).toBe(1);
      expect(shared.said).toContain('each one must start empty');
      const local = await smoke(
        `import { readFileSync } from 'node:fs';\nreadFileSync('smoke.json');\n${app}`,
      );
      expect(local.code).toBe(1);
    },
    CLI_TEST_TIMEOUT_MS,
  );
  test(
    'a system that createApp starts again passes, as one that keeps and changes its input',
    async () => {
      const app = await readFile(join(SAMPLE, 'build/src/app.ts'), 'utf8');
      const inside = '  const inside = new Map<string, number>();\n';
      const restarted = await smoke(
        'let inside = new Map<string, number>();\n' +
          app.replace(inside, '  inside = new Map();\n'),
      );
      expect(restarted).toMatchObject({ code: 0 });
      const keeps = `export const createApp = () => ({ op: (input) => { input.n = (input.n ?? 0) + 1; return { ok: true, value: input.n }; } });`;
      expect(
        await smoke(keeps, expecting({ ok: true, value: 1 })),
      ).toMatchObject({ code: 0 });
    },
    CLI_TEST_TIMEOUT_MS,
  );
});

const sandboxed = process.platform === 'linux' && Boolean(Bun.which('bwrap'));
describe.skipIf(!sandboxed)('the starters', () => {
  let source: PreparedSource;
  let cleanup: () => Promise<void>;
  let starters: Starters;
  const trees = {} as Record<Arm, Map<string, TreeEntry>>;
  const projects = {} as Record<Arm, string>;
  beforeAll(async () => {
    ({ source, cleanup } = await frozenSource());
    starters = await prepareStarters(source);
    for (const arm of ARMS) {
      projects[arm] = await starters.create(arm, documents);
      trees[arm] = await readTree(projects[arm]);
    }
  }, 120_000);
  afterAll(async () => {
    await starters?.dispose();
    await cleanup?.();
  });

  /** Runs a command in the closed area of an arm, over its starter and the given files. */
  async function inArea(
    arm: Arm,
    argv: readonly string[],
    files: Record<string, string> = {},
  ) {
    const workspace = await createAttemptWorkspace(
      starters.sourceOf(arm),
      projects[arm],
      'implementation',
    );
    try {
      await writeFiles(workspace.root, files);
      const { result } = await workspaceCommand(
        workspace,
        'command',
        argv,
        { outDir: '', real: false, signal: new AbortController().signal },
        await temp('evidence'),
      );
      return {
        code: result.exitCode,
        said: result.stdout + result.stderr,
        tree: await readTree(workspace.root),
      };
    } finally {
      await disposeWorkspace(workspace);
    }
  }

  test('P, S and H start from the same tree, which is the common starter and the documents', () => {
    for (const arm of OTHERS) expect(trees[arm]).toEqual(trees.P);
    expect([...trees.P.keys()]).toEqual([
      '.gitignore',
      'docs',
      'docs/requirements.md',
      'node_modules',
      'package.json',
      'smoke.json',
      'smoke.ts',
      'src',
      'src/contract.ts',
      'tsconfig.json',
    ]);
    for (const { content } of trees.P.values())
      expect(content).not.toMatch(/agentic|BANNED/i);
  });
  test(
    'F has the same files, and beyond them only what skills:example creates without its sample',
    async () => {
      const example = join(await temp('example'), 'project');
      await createSkillsExample(example);
      const sample = /^(app|changes|\.ai|AGENTS\.md)(\/|$)/;
      const layout = [...(await readTree(example))].filter(
        ([path]) => !sample.test(path),
      );
      // And the text of its one module, which says nothing yet.
      expect(trees.F.get(MODULE_TEXT)!.content).toBe('module system\n');
      const paths = new Set([
        ...trees.P.keys(),
        ...layout.map(([p]) => p),
        'src/system',
        MODULE_TEXT,
      ]);
      expect([...trees.F.keys()].sort()).toEqual([...paths].sort());

      const here = join(import.meta.dir, '..');
      const text = (path: string, tree = trees.F) =>
        tree.get(path)!.content.replaceAll(source.frameworkRoot, here);
      const own = ['package.json', 'tsconfig.json', 'node_modules'];
      for (const [path, entry] of trees.P)
        if (!own.includes(path)) expect(trees.F.get(path)).toEqual(entry);
      const changed: string[] = [];
      for (const [path, { kind, content }] of layout) {
        expect(trees.F.get(path)!.kind).toBe(kind);
        if (kind === 'file' && text(path) !== content) changed.push(path);
      }
      expect(changed).toEqual([
        'agentic.config.ts',
        'package.json',
        'tsconfig.json',
      ]);
      const inExample = new Map(layout);
      expect(text('agentic.config.ts')).toBe(
        inExample
          .get('agentic.config.ts')!
          .content.replace(
            "{ name: 'tasks', path: 'app' }",
            '{"name":"system","path":"src/system","text":"domain.agentic"}',
          ),
      );
      // The two shared files: the common ones, plus one entry of the example each.
      const json = (content: string) => JSON.parse(content);
      const theirs = {
        package: json(inExample.get('package.json')!.content),
        tsconfig: json(inExample.get('tsconfig.json')!.content),
      };
      const common = json(text('package.json', trees.P));
      expect(json(text('package.json'))).toEqual({
        ...common,
        scripts: { ...common.scripts, agentic: theirs.package.scripts.agentic },
      });
      const options = json(text('tsconfig.json', trees.P));
      expect(json(text('tsconfig.json'))).toEqual({
        ...options,
        compilerOptions: theirs.tsconfig.compilerOptions,
      });
      expect(theirs.tsconfig.compilerOptions).toEqual({
        ...options.compilerOptions,
        paths: theirs.tsconfig.compilerOptions.paths,
      });
    },
    CLI_TEST_TIMEOUT_MS,
  );
  test('the four have the same packages, and nothing else comes with them', async () => {
    const list = async (folder: string) =>
      (await readdir(folder, { recursive: true })).sort();
    const packages = join(source.frameworkRoot, 'node_modules');
    const expected = new Set(PACKAGES.map((name) => dirname(name)));
    expected.delete('.');
    for (const name of PACKAGES) {
      expected.add(name);
      for (const path of await list(join(packages, name)))
        expected.add(join(name, path));
    }
    for (const arm of ARMS)
      expect(await list(join(projects[arm], 'node_modules'))).toEqual(
        [...expected].sort(),
      );
    // The folder mounted in P, S and H is that one.
    const mounted = starters.sourceOf('P').frameworkRoot;
    expect(await readdir(mounted)).toEqual(['node_modules']);
    expect(await realpath(join(projects.P, 'node_modules'))).toBe(
      join(mounted, 'node_modules'),
    );
  });
  test(
    'the closed area of P, S and H has no file of the framework, and that of F has it',
    async () => {
      const look = [
        'sh',
        '-c',
        `pwd; ls -a / /tmp /home /home/eval; ls ${source.frameworkRoot}; find -L /tmp . -name '*gentic*'; ls node_modules/ node_modules/@types; grep -rIl -i 'agentic' -R /tmp . ; echo end`,
      ];
      for (const arm of OTHERS) {
        const { said } = await inArea(arm, look);
        expect(said).toContain('end\n');
        expect(said).toContain('zod');
        // The only mention is the refusal to list the folder that is not there.
        expect(said.replaceAll(source.frameworkRoot, 'X')).not.toMatch(
          /agentic|nestjs|skills/i,
        );
        expect(said).toMatch(/No such file/);
      }
      const { said } = await inArea('F', look);
      expect(said).toContain('./.agents/skills/agentic-ddd');
      expect(said).not.toContain('No such file');
    },
    CLI_TEST_TIMEOUT_MS * 4,
  );
  test.each(ARMS)(
    'smoke and typecheck run in the closed area of %s, and see a wrong system',
    async (arm) => {
      const app = await readFile(join(SAMPLE, 'build/src/app.ts'), 'utf8');
      const run = (script: string, files = {}) =>
        inArea(arm, ['bun', 'run', script], files);
      expect(await run('typecheck')).toMatchObject({ code: 0 });
      const missing = await run('smoke');
      expect(missing.code).toBe(1);
      expect(missing.said).toContain('src/app.ts');
      const files = {
        'src/app.ts': app,
        'src/zod.ts': `import { z } from 'zod';\nexport const plate = z.string().min(1);\n`,
        'src/plate.test.ts': `import { expect, test } from 'bun:test';\nimport { plate } from './zod';\ntest('a plate', () => expect(plate.safeParse('').success).toBe(false));\n`,
      };
      for (const script of ['typecheck', 'smoke', 'test'])
        expect(await run(script, files)).toMatchObject({ code: 0 });
      const wrong = {
        ...files,
        'src/wrong.ts': 'export const n: number = "";',
      };
      expect((await run('typecheck', wrong)).code).not.toBe(0);
    },
    CLI_TEST_TIMEOUT_MS * 2,
  );
  test(
    'with no text and no test yet F has nothing to do and no error, and its text becomes a project that works in the judge',
    async () => {
      const agentic = (command: string, files = {}) =>
        inArea('F', ['sh', '-c', `bun run --silent agentic ${command}`], files);
      expect(await agentic('next')).toMatchObject({ code: 0 });
      const status = await agentic('status --json 2>/dev/null');
      expect(status.code).toBe(0);
      expect(JSON.parse(status.said).items).toEqual([]);
      const written = {
        [MODULE_TEXT]: `module system

entity Visit "A car inside the car park." {
  data { plate: text }
  rule plate "A visit has a plate."
    example given "an empty plate" when "a visit starts" then "it is refused"
}
`,
      };
      const compiled = await agentic(
        'generate && bun run agentic compile --draft-change build',
        written,
      );
      expect(compiled).toMatchObject({ code: 0 });
      const made = [...compiled.tree.keys()];
      expect(made).toContain('.agents/skills/system-dev/SKILL.md');
      expect(made).toContain('changes/0001-build/proposal.md');
      const visit = 'src/system/domain/visit.ts';
      const files = {
        ...written,
        [visit]: compiled.tree.get(visit)!.content,
        'src/app.ts': `import { Visit } from './system/domain/visit';\nnew Visit('x', { plate: 'x' });\n${await readFile(join(SAMPLE, 'build/src/app.ts'), 'utf8')}`,
      };
      // Items and still no test: they are work, and not an error.
      const items = await agentic('status --json 2>/dev/null', files);
      expect(items.code).toBe(0);
      expect(JSON.parse(items.said).items).toHaveLength(1);

      const submission = await temp('submission');
      await writeFiles(submission, files);
      await cp(projects.F, submission, {
        recursive: true,
        force: false,
        verbatimSymlinks: true,
      });
      const rules = inForce(
        parseRules(await Bun.file(join(SAMPLE, 'cases.json')).json()),
        'build',
      );
      const score = await judgeSystem({
        submission,
        rules,
        readOnly: [starters.sourceOf('F').frameworkRoot],
        evidenceDir: await temp('evidence'),
        signal: new AbortController().signal,
      });
      expect(Object.values(score)).toEqual(rules.map(() => true));
    },
    CLI_TEST_TIMEOUT_MS * 2,
  );
});
