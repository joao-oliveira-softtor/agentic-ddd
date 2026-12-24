import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import {
  cp,
  mkdir,
  mkdtemp,
  readFile,
  rename,
  readdir,
  rm,
  symlink,
  utimes,
  writeFile,
} from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import {
  cloneAt,
  rewriteBundle,
  snapshot,
  writeBundle,
} from '../../../test/helpers/apply-fixture';
import { analyzeProject } from '../compile';
import { DEFAULT_CONVENTIONS } from '../conventions';
import { additionDelta } from '../delta/additions-fixture';
import { semanticDiff } from '../diff';
import { appendFragment, checkLang } from '../lang/check';
import { generateModule } from '../lang/generate';
import { planModules } from '../../cli/commands/generate';
import { applyBundle } from './apply';
import {
  git,
  leftovers,
  shopProposal,
  shopRepo as sharedShopRepo,
  SETTLE_TEXT,
  SHOP_TEXT,
  COLISAO_PT,
  ERRO_PT,
} from '../../../test/helpers/shop-repo';
import { compileBundle, type Bundle } from './index';
import { neutralLeaks } from './__fixtures__/neutral-testkit';

const ROOT = resolve(import.meta.dir, '../../..');
/** Script prefix: hands `bundle-base` to the real CLI, so a fake CLI fails only at the step it targets. */
const FORWARD_BASE = `if (process.argv[2] === 'bundle-base') {
  const { main } = await import(${JSON.stringify(join(ROOT, 'src/cli/main.ts'))});
  process.exit(await main(process.argv.slice(2)));
}
`;
const dirs: string[] = [];

/** The shared shop fixture, its root tracked for cleanup. */
async function shopRepo(
  mutateAfterCompile?: (root: string) => Promise<void>,
  text?: string,
): ReturnType<typeof sharedShopRepo> {
  const made = await sharedShopRepo(mutateAfterCompile, 'bundle-base-', text);
  dirs.push(made.root);
  return made;
}

/** The code of the error a call is refused with. */
const refusal = (call: Promise<unknown>): Promise<unknown> =>
  call.then(
    () => 'resolved',
    (error: { code?: string }) => error.code,
  );

let repo: Awaited<ReturnType<typeof shopRepo>>;
beforeAll(async () => {
  repo = await shopRepo();
}, 60_000);
afterAll(async () => {
  for (const d of dirs) await rm(d, { recursive: true, force: true });
});

const input = () => ({
  delta: additionDelta(),
  baseRoot: repo.root,
  baseRef: repo.ref,
  proposal: shopProposal(),
});

/** The shared Delta plus a new entity, rendered as the new file `domain/refund.ts`. */
const entityDelta = () => ({
  ...additionDelta(),
  entities: [
    {
      name: 'Refund',
      description: 'A refund.',
      states: ['issued'],
      invariants: [],
      methods: [],
    },
  ],
});

/** One compile of the shared input, for the tests that only read the bundle. */
let first: Promise<Bundle> | undefined;
const firstBundle = (): Promise<Bundle> => (first ??= compileBundle(input()));

describe('compileBundle on the shop project', () => {
  test('returns the bundle, its manifest and BUNDLE.md as a snapshot', async () => {
    const bundle = await firstBundle();
    const file = (p: string) =>
      bundle.files.find((f) => f.path === p)?.content ?? '';
    expect(bundle.manifest.baseRef).toBe(repo.ref);
    expect(bundle.manifest.hash).toBe(bundle.hash);
    expect(file('BUNDLE.md').replaceAll(repo.ref, '<baseRef>')).toMatchSnapshot(
      'BUNDLE.md',
    );
    expect(
      JSON.parse(file('bundle.json').replaceAll(repo.ref, '<baseRef>')),
    ).toMatchSnapshot('bundle.json');
    expect(bundle.files.map((f) => f.path)).toMatchSnapshot('paths');
  }, 120_000);

  test('the neutral layer is free of TypeScript, covers every invariant and is hashed', async () => {
    const bundle = await firstBundle();
    const neutral = bundle.files.filter((f) => f.path.startsWith('neutral/'));
    expect(neutral.map((f) => f.path)).toContain('neutral/model.json');
    expect(neutralLeaks(neutral)).toEqual([]);
    const model = JSON.parse(
      neutral.find((f) => f.path === 'neutral/model.json')!.content,
    );
    expect(model.invariants.length).toBeGreaterThan(0);
    for (const inv of model.invariants)
      expect(inv.examples.length).toBeGreaterThan(0);
    for (const f of neutral)
      expect(bundle.manifest.files.map((x) => x.path)).toContain(f.path);
    expect(bundle.manifest.layers.neutral.briefs.length).toBe(
      bundle.manifest.layers.target.items.length,
    );
    expect(bundle.files.find((f) => f.path === 'BUNDLE.md')!.content).toContain(
      'only the target layer is certified',
    );
  }, 120_000);

  test('the neutral layer of an addition holds only the added members of the existing entity', async () => {
    const bundle = await firstBundle();
    const model = JSON.parse(
      bundle.files.find((f) => f.path === 'neutral/model.json')!.content,
    );
    expect(model.entities).toHaveLength(1);
    const order = model.entities[0];
    expect(order.name).toBe('Order');
    expect(order.existing).toBe(true);
    expect(order.states).toEqual(['open', 'paid']);
    expect(order.methods.map((m: { name: string }) => m.name)).toEqual([
      'refund',
    ]);
    expect(order.invariants).toEqual(['invariant:Order/paid-once']);
    expect(model.transitions).toEqual([
      { entity: 'Order', method: 'refund', from: ['paid'], to: 'open' },
    ]);
  }, 120_000);

  test('the neutral layer is a snapshot on the shop project', async () => {
    const bundle = await firstBundle();
    const neutral = bundle.files.filter((f) => f.path.startsWith('neutral/'));
    expect(neutral).toMatchSnapshot('neutral');
  }, 120_000);

  test('the same Delta on the same base gives a byte-identical bundle and hash', async () => {
    const a = await compileBundle(input());
    const b = await compileBundle(input());
    expect(b.hash).toBe(a.hash);
    expect(b.files).toEqual(a.files);
  }, 120_000);

  test('a different Delta gives a different hash', async () => {
    const a = await compileBundle(input());
    const b = await compileBundle({
      ...input(),
      delta: additionDelta('Refunds a paid order, with a reason.'),
    });
    expect(b.hash).not.toBe(a.hash);
  }, 120_000);

  test('carries the examples untouched and leaks no temp path or CRLF', async () => {
    const bundle = await compileBundle(input());
    expect(bundle.manifest.examples.map((e) => e.invariant)).toContain(
      'invariant:Order/paid-once',
    );
    for (const f of bundle.files) {
      expect(f.content).not.toContain(repo.work);
      expect(f.content).not.toContain('\r');
    }
  }, 120_000);

  test('hashes are the same whether the checkout has LF or CRLF line endings', async () => {
    git(repo.root, 'config', 'core.autocrlf', 'false');
    const lf = await compileBundle(input());
    // The worktree of the base is checked out with autocrlf, as on a Windows machine.
    git(repo.root, 'config', 'core.autocrlf', 'true');
    let crlf: Awaited<ReturnType<typeof compileBundle>>;
    try {
      crlf = await compileBundle(input());
    } finally {
      git(repo.root, 'config', 'core.autocrlf', 'false');
    }
    expect(crlf.manifest.baseLockHash).toBe(lf.manifest.baseLockHash);
    expect(crlf.manifest.files).toEqual(lf.manifest.files);
    expect(crlf.hash).toBe(lf.hash);
  }, 120_000);

  test('the proposal lands in the bundle and is covered by the hash', async () => {
    const proposal = shopProposal('0001', 'refund-paid-order');
    const a = await compileBundle({ ...input(), proposal });
    const path = 'target/changes/0001-refund-paid-order/proposal.md';
    expect(a.files.find((f) => f.path === path)?.content).toBe(
      proposal.markdown,
    );
    expect(a.manifest.files.map((f) => f.path)).toContain(path);
    const b = await compileBundle({
      ...input(),
      proposal: { ...proposal, markdown: `${proposal.markdown}More.\n` },
    });
    expect(b.hash).not.toBe(a.hash);
  }, 240_000);

  test('stores nothing: no worktree or directory is left after success', async () => {
    await compileBundle(input());
    expect(await leftovers(repo)).toEqual({ dirs: [], worktrees: 1 });
  }, 120_000);

  test('stores nothing after a compile failure', async () => {
    const script = join(repo.work, 'fail-cli.ts');
    await writeFile(
      script,
      `${FORWARD_BASE}console.error("boom");\nprocess.exit(1);\n`,
    );
    expect(await refusal(compileBundle({ ...input(), cliEntry: script }))).toBe(
      'bundle.compile-failed',
    );
    expect(await leftovers(repo)).toEqual({ dirs: [], worktrees: 1 });
  }, 120_000);

  test('a failing base-config child is refused as compile-failed (#177)', async () => {
    const script = join(repo.work, 'fail-base-cli.ts');
    await writeFile(script, 'process.exit(1);\n');
    expect(await refusal(compileBundle({ ...input(), cliEntry: script }))).toBe(
      'bundle.compile-failed',
    );
  }, 120_000);

  test('a hanging base-config child is stopped as compile-timeout (#177)', async () => {
    const script = join(repo.work, 'hang-base-cli.ts');
    await writeFile(
      script,
      "if (process.argv[2] === 'bundle-base') await Bun.sleep(60_000);\nprocess.exit(1);\n",
    );
    expect(
      await refusal(
        compileBundle({ ...input(), cliEntry: script, timeoutMs: 500 }),
      ),
    ).toBe('bundle.compile-timeout');
  }, 120_000);

  /** A fake CLI that writes `body` (JS, `out` in scope) to the `--out` of the step `step`. */
  const writesOut = async (name: string, step: string, body: string) => {
    const script = join(repo.work, name);
    await writeFile(
      script,
      `import { readFileSync, writeFileSync } from 'node:fs';
const out = process.argv[process.argv.indexOf('--out') + 1];
if (process.argv[2] === ${JSON.stringify(step)}) {
${body}
  process.exit(0);
}
${FORWARD_BASE}process.exit(0);
`,
    );
    return script;
  };

  test('a malformed base-config or analysis output is refused as compile-failed (#177)', async () => {
    for (const step of ['bundle-base', 'bundle-analysis']) {
      const script = await writesOut(
        `garbage-${step}.ts`,
        step,
        "writeFileSync(out, '{not json');",
      );
      expect(
        await refusal(compileBundle({ ...input(), cliEntry: script })),
      ).toBe('bundle.compile-failed');
      const shape = await writesOut(
        `shape-${step}.ts`,
        step,
        'writeFileSync(out, \'{"x":1}\');',
      );
      expect(
        await refusal(compileBundle({ ...input(), cliEntry: shape })),
      ).toBe('bundle.compile-failed');
    }
  }, 240_000);

  test('a base config whose root or module is outside the worktree is refused (#177)', async () => {
    // Outside the worktree; tracked in `dirs`, so afterAll removes it.
    const outside = await mkdtemp(join(tmpdir(), 'escape-'));
    dirs.push(outside);
    for (const [name, edit] of [
      ['root', "base.config.root = '/';"],
      ['module', "base.module.path = '../../outside';"],
      ['outroot', `base.config.outRoot = ${JSON.stringify(outside)};`],
      [
        'symlink',
        `require('node:fs').symlinkSync(${JSON.stringify(outside)}, 'evil'); base.module.path = 'evil';`,
      ],
      [
        'symlink-missing-tail',
        `require('node:fs').symlinkSync(${JSON.stringify(outside)}, 'evil'); base.module.path = 'evil/not-yet';`,
      ],
      // The root may equal the worktree, the module may not (refused even with a valid root).
      [
        'module-is-worktree',
        "const top = require('node:fs').realpathSync(process.cwd()); base.config.root = top; base.module.path = top;",
      ],
      // A root outside the worktree is refused on its own, not only through the module path.
      [
        'root-only',
        `const top = require('node:fs').realpathSync(process.cwd()); base.config.root = ${JSON.stringify(outside)}; base.module.path = top + '/inner';`,
      ],
    ]) {
      const script = await writesOut(
        `escape-${name}.ts`,
        'bundle-base',
        `  const { main } = await import(${JSON.stringify(join(ROOT, 'src/cli/main.ts'))});
  await main(process.argv.slice(2));
  const base = JSON.parse(readFileSync(out, 'utf8'));
  ${edit}
  writeFileSync(out, JSON.stringify(base));`,
      );
      expect(
        await refusal(compileBundle({ ...input(), cliEntry: script })),
      ).toBe('bundle.path-escape');
    }
  }, 120_000);

  /** A fake CLI that runs every step for real, then `edit` (JS, cwd = worktree, `out` in scope) after `step`. */
  const tampers = async (name: string, step: string, edit: string) => {
    const script = join(repo.work, name);
    await mkdir(repo.work, { recursive: true });
    await writeFile(
      script,
      `import { cpSync, linkSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { relative } from 'node:path';
const out = process.argv[process.argv.indexOf('--out') + 1];
const { main } = await import(${JSON.stringify(join(ROOT, 'src/cli/main.ts'))});
const code = await main(process.argv.slice(2));
if (process.argv[2] === ${JSON.stringify(step)}) {
${edit}
}
process.exit(code);
`,
    );
    return script;
  };

  /** Runs each `[name, step, edit]` case and expects a path-escape whose message hides `outside`. */
  const expectEscapes = async (
    outside: string,
    cases: readonly (readonly [string, string, string, unknown?])[],
  ) => {
    for (const [name, step, edit, delta = additionDelta()] of cases) {
      const script = await tampers(`${name}.ts`, step, edit);
      const outcome = await compileBundle({
        ...input(),
        delta,
        cliEntry: script,
      }).catch((e: unknown) => e);
      // On Windows (CI) the directory-link case finished without error: Bun's recursive
      // readdir does not list through it there, so the proof is that nothing outside leaked.
      if (name === 'read-dev-skill-link' && process.platform === 'win32') {
        expect(JSON.stringify(outcome)).not.toContain('TOP-SECRET');
        continue;
      }
      const error = outcome as { code?: string; message?: string };
      expect([name, error.code]).toEqual([name, 'bundle.path-escape']);
      expect(error.message).not.toContain(outside);
    }
  };

  test('nothing the server writes lands outside the worktree through a symlink (#177)', async () => {
    const outside = await mkdtemp(join(tmpdir(), 'write-escape-'));
    dirs.push(outside);
    const at = (p: string) => JSON.stringify(join(outside, p));
    await expectEscapes(outside, [
      // The folder of the file to extend is a link to a copy outside.
      [
        'write-extend',
        'bundle-base',
        `cpSync('src/shop/domain', ${at('domain')}, { recursive: true });
rmSync('src/shop/domain', { recursive: true });
symlinkSync(${at('domain')}, 'src/shop/domain');`,
      ],
      // The proposal folder is a dangling link to a folder outside.
      [
        'write-proposal',
        'bundle-base',
        `rmSync('changes', { recursive: true, force: true });
symlinkSync(${at('changes')}, 'changes');`,
      ],
      // A new file to write is a dangling link to a file outside.
      [
        'write-new-file',
        'bundle-base',
        `symlinkSync(${at('refund.ts')}, 'src/shop/domain/refund.ts');`,
        entityDelta(),
      ],
      // The compile child plants a dangling link where the server writes the base lock.
      [
        'write-base-lock',
        'compile',
        `symlinkSync(${at('lock.json')}, '.bundle-base-lock.json');`,
      ],
    ]);
    expect(
      await readFile(join(outside, 'domain/order.ts'), 'utf8'),
    ).not.toContain('refund');
    expect(await readdir(outside)).toEqual(['domain']);
  }, 240_000);

  test('nothing outside the worktree is read into the bundle through the config or a symlink (#177)', async () => {
    const outside = await mkdtemp(join(tmpdir(), 'read-escape-'));
    dirs.push(outside);
    await mkdir(join(outside, 'shop-dev'));
    await writeFile(join(outside, 'shop-dev/secret.txt'), 'TOP-SECRET');
    // A hard link must stay on one file system: this one sits next to the worktrees.
    await mkdir(repo.work, { recursive: true });
    const secret = join(repo.work, 'secret.txt');
    await writeFile(secret, 'TOP-SECRET');
    const at = (p: string) => JSON.stringify(join(outside, p));
    /** After `step`, its `--out` is moved outside and replaced by a link to it. */
    const linkedOut = (file: string) =>
      `cpSync(out, ${at(file)}); rmSync(out); symlinkSync(${at(file)}, out);`;
    await expectEscapes(outside, [
      ['read-base-output', 'bundle-base', linkedOut('base.json')],
      ['read-analysis-output', 'bundle-analysis', linkedOut('analysis.json')],
      // A file of the skeleton is swapped for a hard link to a file outside.
      [
        'read-hardlink',
        'bundle-analysis',
        `rmSync('src/shop/domain/order.ts');
linkSync(${JSON.stringify(secret)}, 'src/shop/domain/order.ts');`,
      ],
      // The config points the dev skills folder outside.
      [
        'read-dev-skills',
        'bundle-base',
        `const base = JSON.parse(readFileSync(out, 'utf8'));
base.config.out.devSkills = relative(base.config.outRoot, ${JSON.stringify(outside)});
writeFileSync(out, JSON.stringify(base));`,
      ],
      // A link inside the dev skill folder leads outside.
      [
        'read-dev-skill-link',
        'bundle-analysis',
        `symlinkSync(${at('shop-dev')}, '.agents/skills/shop-dev/leak');`,
      ],
      // A file of the skeleton is swapped for a link after it was written.
      [
        'read-skeleton',
        'bundle-analysis',
        `rmSync('src/shop/domain/order.ts');
symlinkSync(${at('shop-dev/secret.txt')}, 'src/shop/domain/order.ts');`,
      ],
    ]);
  }, 240_000);

  test('a committed link at a child output file does not overwrite what it points to (#177)', async () => {
    for (const name of ['.bundle-base.json', '.bundle-analysis.json']) {
      const outside = await mkdtemp(join(tmpdir(), 'committed-link-'));
      dirs.push(outside);
      const victim = join(outside, 'victim.json');
      await writeFile(victim, 'untouched');
      const linked = await shopRepo((root) =>
        symlink(victim, join(root, name)),
      );
      const call = compileBundle({
        ...input(),
        baseRoot: linked.root,
        baseRef: linked.ref,
      });
      expect([name, await refusal(call)]).toEqual([
        name,
        'bundle.compile-failed',
      ]);
      expect(await readFile(victim, 'utf8')).toBe('untouched');
    }
  }, 240_000);

  test('a hard link to the base checkout does not carry the server write out of the worktree (#177)', async () => {
    const base = await shopRepo();
    const order = join(base.root, 'src/shop/domain/order.ts');
    const script = await tampers(
      'hardlink-write.ts',
      'bundle-base',
      `rmSync('src/shop/domain/order.ts');
linkSync(${JSON.stringify(order)}, 'src/shop/domain/order.ts');`,
    );
    const error = (await compileBundle({
      ...input(),
      baseRoot: base.root,
      baseRef: base.ref,
      cliEntry: script,
    }).catch((e: unknown) => e)) as { code?: string };
    // The file to extend is refused before it is read, so neither its text nor a write leaves.
    expect(error.code).toBe('bundle.path-escape');
    expect(await readFile(order, 'utf8')).not.toContain('refund');
  }, 120_000);

  test('a base-config field of the wrong type is refused as compile-failed (#177)', async () => {
    const rule = "{ key: 'k', file: null, paths: null, body: 'b' }";
    for (const [i, edit] of [
      'base.config.root = 1;',
      'base.config.outRoot = 1;',
      'base.config.changesDir = 1;',
      'base.config.out.lock = 1;',
      'base.config.out.devSkills = 1;',
      "base.config.rules.briefMaxTokens = '1';",
      'base.config.conventions = {};',
      'base.module.name = 1;',
      'base.module.path = 1;',
      `base.rules = [{ ...${rule}, key: 1 }];`,
      `base.rules = [{ ...${rule}, file: 1 }];`,
      `base.rules = [{ ...${rule}, paths: [1] }];`,
      `base.rules = [{ ...${rule}, body: 1 }];`,
    ].entries()) {
      const script = await tampers(
        `wrong-type-${i}.ts`,
        'bundle-base',
        `const base = JSON.parse(readFileSync(out, 'utf8'));
${edit}
writeFileSync(out, JSON.stringify(base));`,
      );
      expect([
        edit,
        await refusal(compileBundle({ ...input(), cliEntry: script })),
      ]).toEqual([edit, 'bundle.compile-failed']);
    }
  }, 240_000);

  test('a coded refusal from the base child has the worktree path redacted (#177)', async () => {
    const script = await writesOut(
      'leaky-base.ts',
      'bundle-base',
      "writeFileSync(out, JSON.stringify({ error: { code: 'bundle.module-unknown', message: 'at ' + process.cwd() } }));",
    );
    const error = (await compileBundle({ ...input(), cliEntry: script }).catch(
      (e: unknown) => e,
    )) as { code: string; message: string };
    expect(error.code).toBe('bundle.module-unknown');
    expect(error.message).toBe('at <candidate>');
  }, 120_000);

  test('the server process never loads the project config or rules (#177)', async () => {
    const source = await readFile(join(import.meta.dir, 'index.ts'), 'utf8');
    expect(source).not.toMatch(/\bloadConfig\b/);
    expect(source).not.toMatch(/\bloadRules\b/);
  });

  test('stops a compile that outlives the timeout and stores nothing', async () => {
    const script = join(repo.work, 'hang-cli.ts');
    await writeFile(script, `${FORWARD_BASE}await Bun.sleep(60_000);\n`);
    expect(
      await refusal(
        compileBundle({ ...input(), cliEntry: script, timeoutMs: 5000 }),
      ),
    ).toBe('bundle.compile-timeout');
    expect(await leftovers(repo)).toEqual({ dirs: [], worktrees: 1 });
  }, 120_000);

  test('refuses an unknown base ref without echoing it raw', async () => {
    const error = await compileBundle({
      ...input(),
      baseRef: 'nope\u001b[31m"\n',
    }).catch((e: Error) => e);
    expect(error).toMatchObject({ code: 'bundle.base-unknown' });
    expect((error as Error).message).not.toContain('\u001b');
    expect((error as Error).message).not.toContain('\n');
    expect(await leftovers(repo)).toEqual({ dirs: [], worktrees: 1 });
  }, 60_000);

  test('refuses a Delta module the project does not configure', async () => {
    expect(
      await refusal(
        compileBundle({
          ...input(),
          delta: { ...additionDelta(), module: 'x' },
        }),
      ),
    ).toBe('bundle.module-unknown');
    expect(await leftovers(repo)).toEqual({ dirs: [], worktrees: 1 });
  }, 60_000);

  test('refuses a Delta that does not validate against the base commit, with the Delta error code', async () => {
    expect(
      await refusal(
        compileBundle({
          ...input(),
          delta: {
            ...additionDelta(),
            useCaseAdditions: [{ useCase: 'missing', uses: [], emits: [] }],
          },
        }),
      ),
    ).toBe('delta.reference-unknown');
    expect(await leftovers(repo)).toEqual({ dirs: [], worktrees: 1 });
  }, 60_000);

  test('names the offending path of a Delta that does not validate', async () => {
    const error = await compileBundle({
      ...input(),
      delta: {
        ...additionDelta(),
        useCaseAdditions: [{ useCase: 'missing', uses: [], emits: [] }],
      },
    }).catch((e: Error) => e);
    expect((error as Error).message).toStartWith('useCaseAdditions[0]');
  }, 60_000);

  test('refuses a Delta that is not an object as an unknown module', async () => {
    expect(await refusal(compileBundle({ ...input(), delta: null }))).toBe(
      'bundle.module-unknown',
    );
  }, 60_000);

  test.each([
    ['both a Delta and a text', { text: 'module shop\n' }],
    ['neither a Delta nor a text', { delta: undefined }],
  ])(
    'refuses %s before any worktree exists',
    async (_, extra) => {
      const error = await compileBundle({ ...input(), ...extra }).catch(
        (e: Error) => e,
      );
      expect(error).toMatchObject({
        code: 'bundle.delta-invalid',
        message: 'send exactly one of delta or text',
      });
      expect(await leftovers(repo)).toEqual({ dirs: [], worktrees: 1 });
    },
    60_000,
  );

  test('refuses an unreadable text before any worktree exists', async () => {
    const error = await compileBundle({
      baseRoot: input().baseRoot,
      baseRef: input().baseRef,
      proposal: input().proposal,
      text: 'not a text',
    }).catch((e: Error) => e);
    expect(error).toMatchObject({ code: expect.stringMatching(/^lang\./) });
    expect(await leftovers(repo)).toEqual({ dirs: [], worktrees: 1 });
  }, 60_000);

  test('refuses a text that does not check against the base commit, with the first error code and every line', async () => {
    const error = await compileBundle({
      baseRoot: input().baseRoot,
      baseRef: input().baseRef,
      proposal: input().proposal,
      text: SETTLE_TEXT('Order.refund').replace(
        'usecase',
        'entity Order "Again." {\n  states a | b\n}\n\nusecase',
      ),
    }).catch((e: Error) => e);
    expect(error).toMatchObject({ code: 'delta.name-collision' });
    expect((error as Error).message).toContain('[delta.reference-unknown]');
    expect((error as Error).message).toStartWith(
      '3 error(s) in the text:\n3:8: ',
    );
    expect(await leftovers(repo)).toEqual({ dirs: [], worktrees: 1 });
  }, 60_000);

  test('refuses a field constraint in a module written in decorators (decision G1), on its line', async () => {
    const error = await compileBundle({
      baseRoot: input().baseRoot,
      baseRef: input().baseRef,
      proposal: input().proposal,
      text: SETTLE_TEXT().replace(
        '  when',
        '  input {\n    quantity: number integer min 1\n  }\n  when',
      ),
    }).catch((e: Error) => e);
    expect(error).toMatchObject({ code: 'lang.not-proposable' });
    expect((error as Error).message).toStartWith('1 error(s) in the text:\n5:');
    expect(await leftovers(repo)).toEqual({ dirs: [], worktrees: 1 });
  }, 60_000);

  test('a text whose new method uses one of the base gets its order and contract; a loop is refused with its members', async () => {
    const send = (other: string) =>
      compileBundle({
        baseRoot: input().baseRoot,
        baseRef: input().baseRef,
        proposal: input().proposal,
        text: `module shop

entity Refund "A refund." {
  settle() "Settles it." {
    uses Order.pay, Refund.check
  }
  check() "Checks it."${other}
}
`,
      });
    const bundle = await send('');
    const items = bundle.manifest.layers.target.items.map((i) => i.id);
    expect(items.indexOf('method:Refund.settle')).toBeGreaterThan(
      items.indexOf('method:Refund.check'),
    );
    const settle = bundle.files.filter((f) =>
      f.content.includes('Calls operations: Order.pay, Refund.check'),
    );
    expect(settle.length).toBeGreaterThan(0);
    const error = await send(' { uses Refund.settle }').catch((e: Error) => e);
    expect(error).toMatchObject({ code: 'bundle.compile-failed' });
    expect((error as Error).message).toContain(
      'method:Refund.check -> method:Refund.settle -> method:Refund.check',
    );
  }, 180_000);

  test('a time limit of zero expires at once', async () => {
    expect(await refusal(compileBundle({ ...input(), timeoutMs: 0 }))).toBe(
      'bundle.compile-timeout',
    );
    expect(await leftovers(repo)).toEqual({ dirs: [], worktrees: 1 });
  }, 60_000);

  test('a Delta that adds an entity puts its new file in the skeleton', async () => {
    const bundle = await compileBundle({ ...input(), delta: entityDelta() });
    const skeleton = bundle.manifest.layers.target.skeleton;
    expect(skeleton).toContain('src/shop/domain/refund.ts');
    expect(bundle.manifest.layers.target.items.map((i) => i.id)).toContain(
      'entity:Refund',
    );
    expect(
      bundle.files.find(
        (f) => f.path === 'target/skeleton/src/shop/domain/refund.ts',
      )?.content,
    ).toContain('class Refund');
  }, 120_000);

  test('refuses a proposal slug that is not kebab-case', async () => {
    expect(
      await refusal(
        compileBundle({
          ...input(),
          proposal: { slug: 'Bad Slug', markdown: '# x' },
        }),
      ),
    ).toBe('bundle.proposal-invalid');
  }, 60_000);

  test('refuses with the splice code when the file to extend lost its anchor', async () => {
    // The committed lock still lists Order, but its file no longer declares it.
    const stale = await shopRepo(async (root) => {
      await writeFile(join(root, 'src/shop/domain/order.ts'), 'export {};\n');
    });
    expect(
      await refusal(
        compileBundle({
          delta: additionDelta(),
          baseRoot: stale.root,
          baseRef: stale.ref,
          proposal: shopProposal(),
        }),
      ),
    ).toBe('delta.splice-anchor-missing');
    expect(await leftovers(stale)).toEqual({ dirs: [], worktrees: 1 });
  }, 120_000);
});

const alive = (pid: number): boolean => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

describe('candidate code never runs in the server process', () => {
  test('a candidate module with a top-level side effect runs only in a child', async () => {
    const marks = await mkdtemp(join(tmpdir(), 'bundle-marks-'));
    dirs.push(marks);
    const effect = await shopRepo(async (root) => {
      await writeFile(
        join(root, 'src/shop/domain/side-effect.ts'),
        `import { writeFileSync } from 'node:fs';
writeFileSync(${JSON.stringify(join(marks, 'pid-'))} + process.pid, '');
export {};
`,
      );
    });
    await compileBundle({
      delta: additionDelta(),
      baseRoot: effect.root,
      baseRef: effect.ref,
      proposal: shopProposal(),
    });
    const pids = (await readdir(marks)).map((n) => Number(n.slice(4)));
    expect(pids.length).toBeGreaterThan(0);
    expect(pids).not.toContain(process.pid);
  }, 180_000);

  test('an analysis that hangs is killed at the deadline and nothing is left', async () => {
    const pidFile = join(repo.work, 'analysis-pid');
    const script = join(repo.work, 'hang-analysis-cli.ts');
    await writeFile(
      script,
      `import { writeFileSync } from 'node:fs';
${FORWARD_BASE}if (process.argv[2] === 'compile') process.exit(0);
writeFileSync(${JSON.stringify(pidFile)}, String(process.pid));
await Bun.sleep(60_000);
`,
    );
    expect(
      await refusal(
        compileBundle({ ...input(), cliEntry: script, timeoutMs: 3000 }),
      ),
    ).toBe('bundle.compile-timeout');
    const pid = Number(await readFile(pidFile, 'utf8'));
    await Bun.sleep(300);
    expect(alive(pid)).toBe(false);
    expect(await leftovers(repo)).toEqual({ dirs: [], worktrees: 1 });
  }, 60_000);
});

describe('the project config and the team rules', () => {
  const asBundle = (r: Awaited<ReturnType<typeof shopRepo>>) => ({
    delta: additionDelta(),
    baseRoot: r.root,
    baseRef: r.ref,
    proposal: shopProposal(),
  });
  const moveConfig = async (root: string) => {
    await rename(
      join(root, 'agentic.config.ts'),
      join(root, 'agentic.alt.config.ts'),
    );
  };

  test('compiles with a config that has another name when its path is given', async () => {
    const moved = await shopRepo(moveConfig);
    const bundle = await compileBundle({
      ...asBundle(moved),
      configPath: join(moved.root, 'agentic.alt.config.ts'),
    });
    expect(bundle.manifest.layers.target.items.length).toBeGreaterThan(0);
  }, 120_000);

  test('refuses with a coded error, and no server path, when the config is not committed', async () => {
    const moved = await shopRepo(moveConfig);
    const error = await compileBundle(asBundle(moved)).catch((e: Error) => e);
    expect(error).toMatchObject({ code: 'bundle.config-missing' });
    expect((error as Error).message).not.toContain(moved.root);
    expect(await leftovers(moved)).toEqual({ dirs: [], worktrees: 1 });
  }, 60_000);

  test('the executor briefs carry the team rules that apply to their file', async () => {
    const ruled = await shopRepo(async (root) => {
      await mkdir(join(root, '.ai/rules'), { recursive: true });
      await writeFile(
        join(root, '.ai/rules/style.md'),
        '- Prefer early returns.\n',
      );
    });
    const bundle = await compileBundle(asBundle(ruled));
    const briefs = bundle.files.filter((f) =>
      f.path.startsWith('target/briefs/'),
    );
    expect(briefs.length).toBeGreaterThan(0);
    for (const b of briefs)
      expect(b.content).toContain('Prefer early returns.');
  }, 120_000);

  test('team rules over the brief budget are a coded error, not an internal one', async () => {
    const heavy = await shopRepo(async (root) => {
      await mkdir(join(root, '.ai/rules'), { recursive: true });
      await writeFile(
        join(root, '.ai/rules/long.md'),
        `- ${'Keep every function small and named after what it does. '.repeat(400)}\n`,
      );
    });
    expect(await refusal(compileBundle(asBundle(heavy)))).toBe(
      'bundle.brief-invalid',
    );
    expect(await leftovers(heavy)).toEqual({ dirs: [], worktrees: 1 });
  }, 120_000);
});

describe('orphans of a crashed server', () => {
  test('stale bundle directories and worktree entries go; a young one stays', async () => {
    const old = new Date(Date.now() - 24 * 3600_000);
    const stale = join(repo.work, 'bundle-stale');
    git(repo.root, 'worktree', 'add', '--detach', stale, repo.ref);
    await utimes(stale, old, old);
    const gone = join(repo.work, 'bundle-gone');
    git(repo.root, 'worktree', 'add', '--detach', gone, repo.ref);
    await rm(gone, { recursive: true, force: true });
    const young = join(repo.work, 'bundle-young');
    await mkdir(young, { recursive: true });
    try {
      await compileBundle(input());
      expect(await readdir(repo.work)).not.toContain('bundle-stale');
      expect(await readdir(repo.work)).toContain('bundle-young');
      const listed = git(repo.root, 'worktree', 'list', '--porcelain');
      expect(listed).not.toContain('bundle-stale');
      expect(listed).not.toContain('bundle-gone');
    } finally {
      await rm(young, { recursive: true, force: true });
    }
  }, 120_000);
});

describe('the base commit is the single source of truth', () => {
  test('an uncommitted change to the working copy does not touch the bundle', async () => {
    const clean = await compileBundle(input());
    const lock = join(repo.root, '.agentic/domain.lock.json');
    const original = await readFile(lock, 'utf8');
    await writeFile(lock, '{ "lockVersion": 1, "ir": "garbage" }');
    await mkdir(join(repo.root, 'changes/0009-draft'), { recursive: true });
    try {
      const dirty = await compileBundle({
        ...input(),
        proposal: shopProposal('0001', 'x'),
      });
      expect(dirty.manifest.baseLockHash).toBe(clean.manifest.baseLockHash);
      expect(dirty.files.map((f) => f.path)).toContain(
        'target/changes/0001-x/proposal.md',
      );
    } finally {
      await writeFile(lock, original);
      await rm(join(repo.root, 'changes'), { recursive: true, force: true });
    }
  }, 120_000);

  test('a committed changes/NNNN-* directory missing from the lock is counted', async () => {
    const numbered = await shopRepo(async (root) => {
      await mkdir(join(root, 'changes/0003-earlier'), { recursive: true });
      await writeFile(
        join(root, 'changes/0003-earlier/proposal.md'),
        shopProposal('0003').markdown,
      );
    });
    // The open 0003 makes the candidate refuse a second one: the message proves the new number.
    const error = await compileBundle({
      delta: additionDelta(),
      baseRoot: numbered.root,
      baseRef: numbered.ref,
      proposal: shopProposal('0004', 'next'),
    }).catch((e: Error) => e);
    expect(error).toMatchObject({ code: 'bundle.compile-failed' });
    expect((error as Error).message).toContain('0003, 0004');
  }, 120_000);
});

describe('the bundle matches what apply would produce', () => {
  test('specHash and packet equal those computed on the base with the bundle applied', async () => {
    const bundle = await compileBundle(input());
    const copy = await mkdtemp(join(ROOT, '.tmp', 'bundle-applied-'));
    dirs.push(copy);
    await cp(repo.root, copy, {
      recursive: true,
      filter: (src) =>
        !/^(\.tmp|\.git)([\\/]|$)/.test(relative(repo.root, src)),
    });
    for (const f of bundle.files.filter((f) =>
      f.path.startsWith('target/skeleton/'),
    )) {
      const target = join(copy, f.path.slice('target/skeleton/'.length));
      await mkdir(dirname(target), { recursive: true });
      await writeFile(target, f.content);
    }
    const { items } = bundle.manifest.layers.target;
    expect(items.length).toBeGreaterThan(0);
    for (const item of items) {
      const run = Bun.spawnSync(
        [
          process.execPath,
          join(ROOT, 'src/cli/main.ts'),
          'packet',
          item.id,
          '--static',
        ],
        { cwd: copy, stdout: 'pipe', stderr: 'pipe' },
      );
      expect(run.stderr.toString()).toBe('');
      const text = run.stdout.toString().replaceAll('\r\n', '\n');
      expect(text).toContain(`specHash: \`${item.specHash}\``);
      expect(text).toBe(
        bundle.files.find((f) => f.path === item.packet)!.content,
      );
    }
  }, 180_000);
});

describe('what the bundle lists', () => {
  test('additions to existing items yield items with packets and briefs', async () => {
    const bundle = await compileBundle(input());
    const { items } = bundle.manifest.layers.target;
    expect(items.map((i) => i.id)).toContain('entity:Order');
    const paths = bundle.files.map((f) => f.path);
    for (const item of items) {
      expect(paths).toContain(item.packet);
      expect(paths).toContain(item.brief);
    }
  }, 120_000);

  test('BUNDLE.md lists the items in wave order', async () => {
    const bundle = await compileBundle(input());
    const md = bundle.files.find((f) => f.path === 'BUNDLE.md')!.content;
    const listed = [...md.matchAll(/^- `([^`]+)` \(/gm)].map((m) => m[1]);
    expect(listed.length).toBeGreaterThan(0);
    expect(listed).toEqual(bundle.manifest.layers.target.waves.flat());
  }, 120_000);
});

describe('a module with text (#264: the fragment joins the .agentic and generate writes the code)', () => {
  let textRepo: Awaited<ReturnType<typeof shopRepo>>;
  let settled: Bundle;
  beforeAll(async () => {
    textRepo = await shopRepo(undefined, SHOP_TEXT);
    settled = await compileBundle({
      baseRoot: textRepo.root,
      baseRef: textRepo.ref,
      proposal: shopProposal(),
      text: SETTLE_TEXT(),
    });
  }, 180_000);

  const base = () => ({
    baseRoot: textRepo.root,
    baseRef: textRepo.ref,
    proposal: shopProposal(),
  });
  const file = (bundle: Bundle, path: string) =>
    bundle.files.find((f) => f.path === path)?.content;
  /** The error a fragment is refused with, after proving nothing was written or left over. */
  const refused = async (call: Promise<unknown>) => {
    const error = (await call.catch((e: Error) => e)) as Error & {
      code?: string;
    };
    expect(git(textRepo.root, 'status', '--short')).toBe('');
    expect(await leftovers(textRepo)).toEqual({ dirs: [], worktrees: 1 });
    return error;
  };

  test('a fragment gives a bundle with the .agentic ending in it, apart from the skeleton, and the new use case file', () => {
    expect(file(settled, 'target/text/src/shop/shop.agentic')).toBe(
      appendFragment(SHOP_TEXT, SETTLE_TEXT()),
    );
    const target = settled.manifest.layers.target;
    expect(target.text).toBe('src/shop/shop.agentic');
    expect(target.skeleton).toContain('src/shop/application/settle-order.ts');
    expect(target.skeleton.some((p) => p.endsWith('.agentic'))).toBe(false);
    expect(
      settled.files.some((f) => f.path.startsWith('target/skeleton/') && f.path.endsWith('.agentic')),
    ).toBe(false);
    expect(settled.manifest.files.map((f) => f.path)).toContain(
      'target/text/src/shop/shop.agentic',
    );
  });

  test('apply on a copy writes the .agentic and the code, compile passes, generate changes nothing, and the packet hash is the compile one', async () => {
    const dir = await mkdtemp(join(ROOT, '.tmp', 'bundle-dir-'));
    dirs.push(dir);
    await writeBundle(dir, settled);
    const target = await cloneAt(textRepo.root, textRepo.ref);
    dirs.push(target);
    await applyBundle({ bundleDir: dir, projectRoot: target, yes: true });
    expect(await readFile(join(target, 'src/shop/shop.agentic'), 'utf8')).toBe(
      appendFragment(SHOP_TEXT, SETTLE_TEXT()),
    );
    expect(
      await readFile(join(target, 'src/shop/application/settle-order.ts'), 'utf8'),
    ).toContain('settle_order');
    const { config, ir } = await analyzeProject({
      configPath: join(target, 'agentic.config.ts'),
    });
    const planned = await planModules(config, ir, config.modules, false);
    if (typeof planned === 'number') throw new Error('text errors');
    expect(planned.flatMap((p) => p.result.write)).toEqual([]);
    // The packet of the new item is the one the compile of the applied repository gives.
    const { items } = settled.manifest.layers.target;
    expect(items.map((i) => i.id)).toContain('usecase:settle_order');
    for (const item of items) {
      const run = Bun.spawnSync(
        [process.execPath, join(ROOT, 'src/cli/main.ts'), 'packet', item.id, '--static'],
        { cwd: target, stdout: 'pipe', stderr: 'pipe' },
      );
      expect(run.stderr.toString()).toBe('');
      const text = run.stdout.toString().replaceAll('\r\n', '\n');
      expect(text).toContain(`specHash: \`${item.specHash}\``);
      expect(text).toBe(file(settled, item.packet)!);
      expect(text).toContain('## Business text');
    }
  }, 240_000);

  /** A fake CLI: `body` (JS; `step`, `out` and `forward()` in scope) runs first, then every step runs for real. */
  const fakeCli = async (name: string, body: string) => {
    // Outside the repository: a script there would show up in its `git status`.
    const scripts = await mkdtemp(join(tmpdir(), 'fake-cli-'));
    dirs.push(scripts);
    const script = join(scripts, name);
    await writeFile(
      script,
      `import { writeFileSync } from 'node:fs';
const step = process.argv[2];
const out = process.argv[process.argv.indexOf('--out') + 1];
const forward = async () => {
  const { main } = await import(${JSON.stringify(join(ROOT, 'src/cli/main.ts'))});
  process.exit(await main(process.argv.slice(2)));
};
${body}
await forward();
`,
    );
    return script;
  };

  // Attack 2, last layer: the compile child (candidate code) swaps the .agentic for a link after the server checked it.
  test('attack 2: a .agentic turned into a link to a file outside by the compile child is not bundled', async () => {
    const outside = await mkdtemp(join(tmpdir(), 'link-late-'));
    dirs.push(outside);
    await writeFile(join(outside, 'secret.agentic'), 'SECRET-OUTSIDE');
    const script = await fakeCli(
      'late-link.ts',
      `if (step === 'compile') {
  const { main } = await import(${JSON.stringify(join(ROOT, 'src/cli/main.ts'))});
  const code = await main(process.argv.slice(2));
  const { rmSync, symlinkSync } = await import('node:fs');
  rmSync('src/shop/shop.agentic');
  symlinkSync(${JSON.stringify(join(outside, 'secret.agentic'))}, 'src/shop/shop.agentic');
  process.exit(code);
}`,
    );
    const error = await refused(
      compileBundle({ ...base(), text: SETTLE_TEXT(), cliEntry: script }),
    );
    expect(error.code).toBe('bundle.path-escape');
    expect(error.message).not.toContain('SECRET-OUTSIDE');
  }, 180_000);

  test('a child that hangs in the generation is stopped, and nothing is written', async () => {
    const script = await fakeCli(
      'hang-generate.ts',
      "if (step === 'bundle-generate') await Bun.sleep(60_000);",
    );
    const error = await refused(
      compileBundle({
        ...base(),
        text: SETTLE_TEXT(),
        cliEntry: script,
        timeoutMs: 15_000,
      }),
    );
    expect(error.code).toBe('bundle.compile-timeout');
  }, 120_000);

  // Attack 1: the child returns a path that leaves the module folder.
  test.each([
    '../outside.ts',
    'src/shop/../evil.ts',
    'src/shopx/sibling.ts',
    '/etc/evil.ts',
    'src\\shop\\x.ts',
  ])('attack 1: a generated path %p outside the module is refused and nothing is written', async (path) => {
    const script = await fakeCli(
      'escape-generate.ts',
      `if (step === 'bundle-generate') {
  writeFileSync(out, JSON.stringify({ write: [{ path: ${JSON.stringify(path)}, content: 'x' }], remove: [], changed: [], removed: [] }));
  process.exit(0);
}`,
    );
    const error = await refused(
      compileBundle({ ...base(), text: SETTLE_TEXT(), cliEntry: script }),
    );
    expect(error.code).toBe('bundle.path-escape');
    expect(existsSync(join(textRepo.work, 'outside.ts'))).toBe(false);
    expect(existsSync(join(textRepo.root, 'src/evil.ts'))).toBe(false);
  }, 120_000);

  // Attack 4: the fragment tries to change an item that exists.
  test.each([
    ['redeclares the entity', COLISAO_PT],
    [
      'adds a method to the entity by redeclaring it',
      `module shop\n\nentity Order "An order." {\n  states open | paid\n  refund() "Refunds." {\n    paid -> open\n  }\n}\n`,
    ],
    ['redeclares the event', `module shop\n\nevent OrderPaid of Order "Again." {\n}\n`],
  ])('attack 4: a fragment that %s is refused and nothing is written', async (_, text) => {
    const error = await refused(compileBundle({ ...base(), text }));
    expect(error.code).toBe('delta.name-collision');
  }, 120_000);

  // Attack 5: a module name or slug cannot become an option of the child.
  test.each(['--out', '--config', '-x', 'a b', 'x"; touch /tmp/pwned-264 #', "x'y"])(
    'attack 5: the module name %p is a value, never an option or shell text',
    async (name) => {
      const error = await refused(
        compileBundle({
          ...base(),
          delta: { ...additionDelta(), module: name },
        }),
      );
      expect(['bundle.module-unknown', 'bundle.compile-failed']).toContain(
        error.code ?? '',
      );
      expect(existsSync('/tmp/pwned-264')).toBe(false);
    },
    120_000,
  );

  test('attack 5: a slug that starts with a dash or holds a space is refused before any child runs', async () => {
    for (const slug of ['--out', '-x', 'a b', 'a"b'])
      expect(
        await refusal(
          compileBundle({ ...base(), text: SETTLE_TEXT(), proposal: shopProposal('0001', slug) }),
        ),
      ).toBe('bundle.proposal-invalid');
  }, 120_000);

  // Attack 6: a step fails after the .agentic was written.
  test.each([
    [
      'the generation fails',
      "if (step === 'bundle-generate') { console.error('boom'); process.exit(1); }",
      'bundle.compile-failed',
    ],
    [
      'the compile fails after the .agentic was written',
      "if (step === 'compile') { console.error('boom'); process.exit(1); }",
      'bundle.compile-failed',
    ],
    [
      'the analysis writes garbage',
      "if (step === 'bundle-analysis') { writeFileSync(out, '{x'); process.exit(0); }",
      'bundle.compile-failed',
    ],
  ])('attack 6: when %s, no file of the repository changes and no worktree is left', async (_, body, code) => {
    const script = await fakeCli(`partial-${code}-${body.length}.ts`, body);
    const error = await refused(
      compileBundle({ ...base(), text: SETTLE_TEXT(), cliEntry: script }),
    );
    expect(error.code).toBe(code);
    expect(await readFile(join(textRepo.root, 'src/shop/shop.agentic'), 'utf8')).toBe(SHOP_TEXT);
  }, 120_000);

  test('a bundle whose text path was moved outside the module folder is refused by apply, and nothing is written', async () => {
    const dir = await rewriteBundle({ bundle: settled }, (files) =>
      files.map((f) =>
        f.path === 'target/text/src/shop/shop.agentic'
          ? { ...f, path: 'target/text/src/other/shop.agentic' }
          : f,
      ),
    );
    dirs.push(dir);
    const target = await cloneAt(textRepo.root, textRepo.ref);
    dirs.push(target);
    const before = await snapshot(target);
    const error = await applyBundle({
      bundleDir: dir,
      projectRoot: target,
      yes: true,
    }).catch((e: { code?: string }) => e);
    expect((error as { code?: string }).code).toBe('apply.path-forbidden');
    expect(await snapshot(target)).toEqual(before);
  }, 180_000);

  test.each([
    [
      'the text path also under skeleton (the rollback would lose the original)',
      (files: { path: string; content: string }[]) => [
        ...files,
        { path: 'target/skeleton/src/shop/shop.agentic', content: 'x' },
      ],
      undefined,
    ],
    [
      'a manifest text that points outside the module folder',
      (files: { path: string; content: string }[]) =>
        files.map((f) =>
          f.path === 'target/text/src/shop/shop.agentic'
            ? { ...f, path: 'target/text/src/other/shop.agentic' }
            : f,
        ),
      () => ({ target: { ...settled.manifest.layers.target, text: 'src/other/shop.agentic' } }),
    ],
  ])('apply refuses %s, and the tree is unchanged', async (_, edit, layers) => {
    const dir = await rewriteBundle(
      { bundle: settled },
      edit,
      layers === undefined ? {} : ({ layers: { ...settled.manifest.layers, ...layers() } } as never),
    );
    dirs.push(dir);
    const target = await cloneAt(textRepo.root, textRepo.ref);
    dirs.push(target);
    const before = await snapshot(target);
    const error = await applyBundle({ bundleDir: dir, projectRoot: target, yes: true }).catch(
      (e: { code?: string }) => e,
    );
    expect((error as { code?: string }).code).toBe('apply.path-forbidden');
    expect(await snapshot(target)).toEqual(before);
  }, 180_000);

  test('a Delta is refused with bundle.text-module and nothing is written', async () => {
    const error = await refused(
      compileBundle({ ...base(), delta: additionDelta() }),
    );
    expect(error.code).toBe('bundle.text-module');
    expect(error.message).toContain('shop.agentic');
    expect(error.message).toContain('as `text`');
  }, 120_000);

  test('an error on line 3 of the fragment comes back with line 3', async () => {
    const text = `module shop\n\nevent Gone of Ghost "g." {\n  id: string\n}\n`;
    const error = await refused(compileBundle({ ...base(), text }));
    expect(error.code).toBe('delta.reference-unknown');
    expect(error.message).toContain('3:');
  }, 120_000);

  test('a rule that does not fit its type comes back as lang.constraint-invalid on the fragment line', async () => {
    const text = `module shop\n\nusecase s "S." {\n  when "w"\n  input {\n    flag: boolean min 1\n  }\n}\n`;
    const error = await refused(compileBundle({ ...base(), text }));
    expect(error.code).toBe('lang.constraint-invalid');
    expect(error.message).toContain('6:');
  }, 120_000);

  test('a fragment in Portuguese is accepted on an English .agentic and its errors come in Portuguese', async () => {
    const ok = `módulo shop\n\ncaso-de-uso liquidar_pedido "Liquida." {\n  quando "q"\n  usa Order.pay\n  emite OrderPaid\n}\n`;
    const bundle = await compileBundle({ ...base(), text: ok });
    expect(file(bundle, 'target/text/src/shop/shop.agentic')).toContain(
      'caso-de-uso liquidar_pedido',
    );
    const error = await refused(compileBundle({ ...base(), text: ERRO_PT }));
    expect(error.message).toContain('não está declarada');
  }, 240_000);

  test('a fragment that redeclares an existing entity is refused', async () => {
    const error = await refused(
      compileBundle({ ...base(), text: COLISAO_PT }),
    );
    expect(error.code).toBe('delta.name-collision');
  }, 120_000);

  test('integer min 1 reaches the generated schema', async () => {
    const text = `module shop\n\nusecase count_things "Counts." {\n  when "w"\n  input {\n    quantity: number integer min 1\n  }\n}\n`;
    const bundle = await compileBundle({ ...base(), text });
    const code = file(bundle, 'target/skeleton/src/shop/application/count-things.ts')!;
    expect(code).toMatch(/int\(\)/);
    expect(code).toMatch(/min\(1\)/);
  }, 120_000);

  test('an operator in the fragment is still lang.not-proposable', async () => {
    const text = `module shop\n\noperator shop-bot "Bot." {\n  instructions "i"\n  can pay_order\n}\n`;
    const error = await refused(compileBundle({ ...base(), text }));
    expect(error.code).toBe('lang.not-proposable');
  }, 120_000);

  test('a value object as a field type is expanded in the schema, not z.unknown()', async () => {
    const text = `module shop\n\nvalue Money "Money." {\n  amount: number\n}\n\nevent Charged of Order "Charged." {\n  total: Money\n}\n`;
    const bundle = await compileBundle({ ...base(), text });
    const events = bundle.files
      .filter((f) => f.path.startsWith('target/skeleton/') && f.content.includes('Charged'))
      .map((f) => f.content)
      .join('\n');
    expect(events).toContain('amount');
    expect(events).not.toMatch(/total: z\.unknown\(\)/);
  }, 120_000);

  test('a bundle made before the module declared text is refused on apply, and the tree is unchanged', async () => {
    const bundle = await compileBundle({
      ...input(),
      text: undefined,
      delta: additionDelta(),
    });
    const dir = await mkdtemp(join(ROOT, '.tmp', 'bundle-dir-'));
    dirs.push(dir);
    await writeBundle(dir, bundle);
    const target = await cloneAt(repo.root, repo.ref);
    dirs.push(target);
    const config = join(target, 'agentic.config.ts');
    await writeFile(
      config,
      (await readFile(config, 'utf8')).replace(
        "path: 'src/shop' }",
        "path: 'src/shop', text: 'shop.agentic' }",
      ),
    );
    await writeFile(join(target, 'src/shop/shop.agentic'), SHOP_TEXT);
    git(target, 'add', '-A');
    git(target, 'commit', '-q', '-m', 'the module declares text');
    const before = await snapshot(target);
    const error = await applyBundle({
      bundleDir: dir,
      projectRoot: target,
      yes: true,
    }).catch((e: { code?: string }) => e);
    expect(['apply.base-mismatch', 'apply.compile-failed']).toContain(
      String((error as { code?: string }).code),
    );
    expect(await snapshot(target)).toEqual(before);
    expect(git(target, 'status', '--short')).toBe('');
  }, 180_000);
});

describe('a refusal of the generator reaches the client with its code (#264)', () => {
  test('written code that the text dropped is lang.remove-implemented, nothing is written', async () => {
    const drifted = await shopRepo(async (root) => {
      const file = join(root, 'src/shop/application/pay-order.ts');
      await writeFile(file, (await readFile(file, 'utf8')).replace('notImplemented()', '({})'));
      await writeFile(
        join(root, 'src/shop/shop.agentic'),
        SHOP_TEXT.slice(0, SHOP_TEXT.indexOf('usecase pay_order')),
      );
    }, SHOP_TEXT);
    const error = (await compileBundle({
      baseRoot: drifted.root,
      baseRef: drifted.ref,
      proposal: shopProposal(),
      text: SETTLE_TEXT(),
    }).catch((e: Error) => e)) as Error & { code?: string };
    expect(error.code).toBe('lang.remove-implemented');
    expect(git(drifted.root, 'status', '--short')).toBe('');
    expect(await leftovers(drifted)).toEqual({ dirs: [], worktrees: 1 });
  }, 180_000);
});

describe('an error of the joined text names the item, not a line the client cannot see (#264)', () => {
  test('a base text with its own error is compile-failed without line numbers', async () => {
    const broken = await shopRepo(async (root) => {
      await writeFile(
        join(root, 'src/shop/shop.agentic'),
        `${SHOP_TEXT}\nevent Gone of Ghost "g." {\n  id: string\n}\n`,
      );
    }, SHOP_TEXT);
    const error = (await compileBundle({
      baseRoot: broken.root,
      baseRef: broken.ref,
      proposal: shopProposal(),
      text: SETTLE_TEXT(),
    }).catch((e: Error) => e)) as Error & { code?: string };
    expect(error.code).toBe('bundle.compile-failed');
    expect(error.message).toContain('delta.reference-unknown');
    expect(error.message).toContain('Ghost');
    expect(error.message).not.toMatch(/\d+:\d+/);
  }, 180_000);
});

describe('attack 2: a link in the base does not let the server write outside the project (#264)', () => {
  test.each([
    [
      'the .agentic is a link to a file outside',
      async (root: string, outside: string) => {
        await writeFile(join(outside, 'shop.agentic'), SHOP_TEXT);
        await rm(join(root, 'src/shop/shop.agentic'));
        await symlink(join(outside, 'shop.agentic'), join(root, 'src/shop/shop.agentic'));
      },
    ],
    [
      'the module folder is a link to a folder outside',
      async (root: string, outside: string) => {
        await cp(join(root, 'src/shop'), outside, { recursive: true });
        await rm(join(root, 'src/shop'), { recursive: true });
        await symlink(outside, join(root, 'src/shop'));
      },
    ],
  ])('%s', async (_, plant) => {
    const outside = await mkdtemp(join(tmpdir(), 'link-outside-'));
    dirs.push(outside);
    const linked = await shopRepo((root) => plant(root, outside), SHOP_TEXT);
    const before = await snapshot(outside);
    const error = (await compileBundle({
      baseRoot: linked.root,
      baseRef: linked.ref,
      proposal: shopProposal(),
      text: SETTLE_TEXT(),
    }).catch((e: Error) => e)) as Error & { code?: string };
    expect(error.code).toBe('bundle.path-escape');
    expect(await snapshot(outside)).toEqual(before);
    expect(await leftovers(linked)).toEqual({ dirs: [], worktrees: 1 });
  }, 180_000);
});

/** A rich fragment without field constraints and without a named type in a field. */
const RICH_TEXT = `module shop

value Money "A money value." {
  amount: number
  note?: string
}

entity Invoice "An invoice." {
  states draft | issued
  issue(reference: string, total: number) "Issues the invoice." {
    rule issued-has-total "An issued invoice has a total."
      example given "a draft" when "it is issued" then "it has a total"
    draft -> issued
    emits InvoiceIssued
  }
}

event InvoiceIssued of Invoice "An invoice was issued." {
  reference: string
  total: number
}

usecase bill_order "Bills a paid order." {
  when "When the order is paid."
  input {
    order_id: string
    total: number
  }
  uses Order.pay, Invoice.issue
  emits OrderPaid, InvoiceIssued
}
`;

describe('what the text path and generate write for the same fragment (#262 compatibility)', () => {
  test.each([
    ['a simple fragment', SETTLE_TEXT()],
    ['a rich fragment', RICH_TEXT],
  ])(
    '%s: the code the bundle writes has the IR of the text, and generate then rewrites nothing',
    async (_name, fragment) => {
      const bundle = await compileBundle({
        ...input(),
        delta: undefined,
        text: fragment,
      });
      const dir = await mkdtemp(join(ROOT, '.tmp', 'bundle-dir-'));
      dirs.push(dir);
      await writeBundle(dir, bundle);
      const target = await cloneAt(repo.root, repo.ref);
      dirs.push(target);
      await applyBundle({ bundleDir: dir, projectRoot: target, yes: true });

      const { ir: codeIR } = await analyzeProject({
        configPath: join(target, 'agentic.config.ts'),
      });
      const full = checkLang(
        `${SHOP_TEXT}\n${fragment.replace('module shop\n\n', '')}`,
        { file: 'shop.agentic' },
      );
      if (!full.ok) throw new Error(JSON.stringify(full.errors));
      const diff = semanticDiff(codeIR, full.ir).filter(
        (d) => d.module === 'shop' && !d.id.startsWith('adapter:'),
      );
      expect(diff).toEqual([]);

      const names = await readdir(join(target, 'src/shop'), {
        recursive: true,
      });
      const files = new Map<string, string>();
      for (const n of names.filter((n) => n.endsWith('.ts')))
        files.set(
          `src/shop/${n.split('\\').join('/')}`,
          await readFile(join(target, 'src/shop', n), 'utf8'),
        );
      const result = generateModule({
        module: { name: 'shop', path: 'src/shop', text: 'shop.agentic' },
        text: full,
        codeIR,
        files,
        allowRemove: false,
        conventions: DEFAULT_CONVENTIONS,
      });
      expect({
        write: result.write.map((f) => f.path),
        changed: result.changed,
        removed: result.removed,
      }).toEqual({ write: [], changed: [], removed: [] });
    },
    240_000,
  );

  // #268: the module in decorators still gets `z.unknown()`; a module with text now gets the expanded schema (test above).
  // The bundle renders a named type in a field as `z.unknown()` (delta/render.ts:170), `generate` expands the value object (lang/build-ir.ts:255): the IR of the code lacks its schema.
  test.todo(
    'a rich fragment with a value object as a field type: the schemas of the code equal those of the text',
    () => undefined,
  );
});
