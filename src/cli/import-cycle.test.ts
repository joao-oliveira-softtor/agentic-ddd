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
      expect(await p.read(A)).toContain("go(b: import('./beta').Beta): import('./beta').Beta {");
      await expectSound(p, [A, B]);
      // A constructor by hand: the decorator of the class leaves its types too.
      await p.edit(A, (s) =>
        s.replace(
          'extends AggregateRoot<string> {',
          'extends AggregateRoot<string> {\n  constructor(id: string, b: Beta) {\n    super(id);\n    void b;\n  }\n',
        ),
      );
      expect((await p.loadsFrom(B)).out).toContain('before initialization');
      expect((await p.cli('generate')).code).toBe(0);
      expect(await p.read(A)).toContain("constructor(id: string, b: import('./beta').Beta) {");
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
      const older = now.replace("a: import('./alpha').Alpha", 'a: Alpha');
      expect(older).not.toBe(now);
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
      expect(await p.read(A)).toContain(
        "go(x: import('./beta').Beta, y?: Gamma): import('./beta').Beta {",
      );
      expect(await p.read(A)).toContain("return x ?? Beta.make('1');");
      await expectSound(p, [A, B, C]);
    },
    CLI_TEST_TIMEOUT_MS,
  );

  const pair = (go: string, take: string, more = '') =>
    `module m

entity Kind "K." {
${STATIC('Kind')}  take(p: Payment${take}) "Takes." { uses Payment.make }
}

entity Payment "P." {
${STATIC('Payment')}  go(${go}) "Goes." { uses Kind.make }
}
${more}`;
  const KIND = 'domain/kind.ts';
  const PAYMENT = 'domain/payment.ts';

  test(
    'a value named as the class plus `Type` comes later',
    async () => {
      const p = await project(pair('k: Kind', ''));
      expect((await p.cli('generate')).code).toBe(0);
      await p.text(
        pair('k: Kind', ', t: PaymentType', '\nvalue PaymentType "T." { code: text }\n').replace(
          'entity Kind "K." {',
          'entity Kind "K." {\n  contains PaymentType',
        ),
      );
      expect((await p.cli('generate')).code).toBe(0);
      expect(await p.read(KIND)).toContain(
        "take(p: import('./payment').Payment, t: PaymentType): void {",
      );
      await expectSound(p, [KIND, PAYMENT, 'domain/payment-type.ts']);
    },
    CLI_TEST_TIMEOUT_MS,
  );

  test(
    'an entity of the cycle renamed, also to the other name plus `Type`',
    async () => {
      const text = pair('k: Kind', '');
      const p = await project(text);
      expect((await p.cli('generate')).code).toBe(0);
      await write(p, PAYMENT, 'go', "void [k, Kind.make('1')];");
      await p.text(text.replaceAll('Kind', 'PaymentType'));
      const renamed = await p.cli('generate', '--rename', 'entity:Kind=entity:PaymentType');
      expect(renamed).toMatchObject({ code: 0 });
      const out = await p.read(PAYMENT);
      expect(out).toContain("go(k: import('./kind').PaymentType): void {");
      expect(out).toContain("void [k, PaymentType.make('1')];");
      await expectSound(p, [KIND, PAYMENT]);
    },
    CLI_TEST_TIMEOUT_MS,
  );

  test(
    'an entity of the cycle leaves the text',
    async () => {
      const p = await project(pair('k: Kind', ''));
      expect((await p.cli('generate')).code).toBe(0);
      await p.text(`module m

entity Payment "P." {
${STATIC('Payment')}  go(k: string) "Goes."
}
`);
      const removed = await p.cli('generate', '--allow-remove');
      expect(removed.code).toBe(0);
      expect(removed.out).not.toContain('warning');
      expect(await p.read(PAYMENT)).toContain('go(k: string): void {');
      expect(await p.read(PAYMENT)).not.toContain('Kind');
      await expectSound(p, [PAYMENT]);
    },
    CLI_TEST_TIMEOUT_MS,
  );

  test(
    '`--module` writes only that module, and says which other one may not load',
    async () => {
      const p = await project(ONE_SIDE);
      expect((await p.cli('generate')).code).toBe(0);
      await write(p, A, 'go', "void Beta.make('1');");
      await write(p, B, 'take', "void [a, Alpha.make('1')];");
      await p.edit(B, (s) => s.replace("import('./alpha').Alpha", 'Alpha'));
      const older = await p.read(B);
      await mkdir(p.at('../n'));
      await writeFile(p.at('../n/n.agentic'), 'module n\n\nentity Other "O." {\n  go() "Goes."\n}\n');
      await writeFile(
        p.at('../agentic.config.ts'),
        "export default { modules: [{ name: 'm', path: 'm', text: 'm.agentic' }, { name: 'n', path: 'n', text: 'n.agentic' }] };\n",
      );
      const other = await p.cli('generate', '--module', 'n');
      expect(other.code).not.toBe(0);
      expect(other.out).toContain(
        'hint: classes of module "m" import each other and may not load; run generate without --module',
      );
      expect((await p.cli('generate', '--module', 'ghost')).out).toContain('no module "ghost"');
      expect(await p.read(B)).toBe(older);
      expect((await p.cli('generate')).code).toBe(0);
      expect(await p.read(B)).toContain("take(a: import('./alpha').Alpha)");
    },
    CLI_TEST_TIMEOUT_MS,
  );
});
