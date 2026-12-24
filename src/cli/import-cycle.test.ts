import { afterAll, describe, expect, test } from 'bun:test';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import ts from 'typescript';
import { CLI_TEST_TIMEOUT_MS } from '../../test/helpers/timeouts';

const ROOT = resolve(import.meta.dir, '../..');
const dirs: string[] = [];
afterAll(() => Promise.all(dirs.map((d) => rm(d, { recursive: true, force: true }))));

async function run(...args: string[]) {
  // A process each: one process would keep the classes it imported before.
  const child = Bun.spawn([process.execPath, ...args], {
    cwd: ROOT,
    stdout: 'pipe',
    stderr: 'pipe',
  });
  const [out, err, code] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  return { code, out: out + err };
}

async function project(source: string) {
  await mkdir(join(ROOT, '.tmp'), { recursive: true });
  const dir = await mkdtemp(join(ROOT, '.tmp', 'cycle-'));
  dirs.push(dir);
  await mkdir(join(dir, 'm'));
  const config = join(dir, 'agentic.config.ts');
  await writeFile(
    config,
    "export default { modules: [{ name: 'm', path: 'm', text: 'm.agentic' }] };\n",
  );
  const text = (s: string) => writeFile(join(dir, 'm/m.agentic'), s);
  await text(source);
  const at = (file: string) => join(dir, 'm', file);
  return {
    text,
    at,
    cli: (...args: string[]) => run('src/cli/main.ts', ...args, '--config', config),
    read: (file: string) => readFile(at(file), 'utf8'),
    edit: async (file: string, change: (s: string) => string) =>
      writeFile(at(file), change(await readFile(at(file), 'utf8'))),
    /** The first file a program imports decides which class is there when. */
    loadsFrom: (file: string) => run('-e', `await import(${JSON.stringify(at(file))})`),
  };
}
type Project = Awaited<ReturnType<typeof project>>;

const options = ts.convertCompilerOptionsFromJson(
  ts.readConfigFile(join(ROOT, 'tsconfig.json'), (f) => ts.sys.readFile(f)).config.compilerOptions,
  ROOT,
).options;
const typeErrors = (paths: string[]) =>
  ts
    .getPreEmitDiagnostics(ts.createProgram(paths, options))
    .map((d) => ts.flattenDiagnosticMessageText(d.messageText, '\n'));

/** A body for the only method called `method` in the file. */
const write = (p: Project, file: string, method: string, body: string) =>
  p.edit(file, (s) =>
    s.replace(
      new RegExp(`(  ${method}\\([^{]*\\{\\n    )return notImplemented\\(\\);`),
      (_, head: string) => head + body,
    ),
  );

async function expectSound(p: Project, files: string[]) {
  for (const file of files)
    expect(await p.loadsFrom(file)).toEqual({ code: 0, out: '' });
  expect((await p.cli('generate')).out).toContain('nothing to generate');
  const checked = (await p.cli('compile', '--check')).out;
  expect(checked).not.toContain('before initialization');
  expect(checked).not.toContain('lang.drift');
  expect(checked).not.toContain('not compared');
  expect(typeErrors(files.map(p.at))).toEqual([]);
}

const A = 'domain/alpha.ts';
const B = 'domain/beta.ts';
const C = 'domain/gamma.ts';
const both = (a: string, b: string) => `module m

entity Alpha "A." {
${a}
}

entity Beta "B." {
${b}
}
`;
const STATIC = (name: string) => `  static make(id: string): ${name} "Makes."\n`;
const ONE_SIDE = both(
  `${STATIC('Alpha')}  go() "Goes." { uses Beta.make }`,
  `${STATIC('Beta')}  take(a: Alpha) "Takes." { uses Alpha.make }`,
);

describe('entities that import each other load', () => {
  test(
    '`references` in both directions',
    async () => {
      const p = await project(
        both('  references Beta\n  go(b: Beta): Beta "Goes."', '  references Alpha\n  go(a: Alpha) "Goes."'),
      );
      expect((await p.cli('generate')).code).toBe(0);
      expect(await p.read(A)).toContain('go(b: BetaType): BetaType {');
      await expectSound(p, [A, B]);
    },
    CLI_TEST_TIMEOUT_MS,
  );

  test(
    'each takes the other and uses its static method, with the bodies written, and a use case over both',
    async () => {
      const p = await project(
        `${both(
          `${STATIC('Alpha')}  go(b: Beta) "Goes." { uses Beta.make }`,
          `${STATIC('Beta')}  take(a: Alpha) "Takes." { uses Alpha.make }`,
        )}
usecase run_all "Runs." {
  when "Always."
  uses Alpha.make, Beta.take
}
`,
      );
      expect((await p.cli('generate')).code).toBe(0);
      await write(p, A, 'go', "void [b, Beta.make('1')];");
      await write(p, B, 'take', "void [a, Alpha.make('1')];");
      await p.edit('application/run-all.ts', (s) =>
        s.replace('return notImplemented();', "Alpha.make('1'); return Promise.resolve({});"),
      );
      await expectSound(p, [A, B, 'application/run-all.ts']);
    },
    CLI_TEST_TIMEOUT_MS,
  );

  test(
    'one side takes the other: also after its body is written, and after code of an older generate',
    async () => {
      const p = await project(ONE_SIDE);
      expect((await p.cli('generate')).code).toBe(0);
      await write(p, A, 'go', "void Beta.make('1');");
      await write(p, B, 'take', "void [a, Alpha.make('1')]; // by hand");
      await expectSound(p, [A, B]);

      const now = await p.read(B);
      const older = now.replace(', type Alpha as AlphaType', '').replace('a: AlphaType', 'a: Alpha');
      expect(older).not.toContain('AlphaType');
      await p.edit(B, () => older);
      expect((await p.loadsFrom(A)).out).toContain('before initialization');
      const mended = await p.cli('generate');
      expect(mended.code).toBe(0);
      expect(mended.out).toContain('wrote m/domain/beta.ts (it is in an import cycle');
      expect(await p.read(B)).toBe(now);

      // The text without `uses`: the imports, and so the cycle, are still in the code.
      await p.edit(B, () => older);
      await p.text(ONE_SIDE.replaceAll(/ \{ uses \w+\.make \}/g, ''));
      expect((await p.cli('generate')).code).toBe(0);
      expect(await p.read(B)).toContain('// by hand');
      await expectSound(p, [A, B]);
    },
    CLI_TEST_TIMEOUT_MS,
  );

  test(
    'three entities in a circle, and a signature that changes later',
    async () => {
      const step = (name: string, uses: string) =>
        `entity ${name} "E." {\n${STATIC(name)}  go(x: ${uses}): ${uses} "Goes." { uses ${uses}.make }\n}\n`;
      const circle = `module m\n${step('Alpha', 'Beta')}${step('Beta', 'Gamma')}${step('Gamma', 'Alpha')}`;
      const p = await project(circle);
      expect((await p.cli('generate')).code).toBe(0);
      const bodies = [[A, 'Beta'], [B, 'Gamma'], [C, 'Alpha']] as const;
      for (const [file, other] of bodies)
        await write(p, file, 'go', `return x ?? ${other}.make('1');`);
      await expectSound(p, [A, B, C]);
      await p.text(circle.replace('go(x: Beta): Beta', 'go(x: Beta, y?: Gamma): Beta'));
      expect((await p.cli('generate')).code).toBe(0);
      expect(await p.read(A)).toContain('go(x: BetaType, y?: Gamma): BetaType {');
      expect(await p.read(A)).toContain("return x ?? Beta.make('1');");
      await expectSound(p, [A, B, C]);
    },
    CLI_TEST_TIMEOUT_MS,
  );
});
