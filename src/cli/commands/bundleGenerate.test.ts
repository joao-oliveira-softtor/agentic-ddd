import { afterAll, describe, expect, spyOn, test } from 'bun:test';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  SETTLE_TEXT,
  SHOP_TEXT,
  shopRepo,
} from '../../../test/helpers/shop-repo';
import { runCandidateCli, defaultCliEntry } from '../../compiler/bundle/candidate';
import { existsSync } from 'node:fs';
import { appendFragment } from '../../compiler/lang/check';
import { bundleGenerateCommand } from './bundleGenerate';

const dirs: string[] = [];
afterAll(async () => {
  for (const d of dirs) await rm(d, { recursive: true, force: true });
});

describe('bundleGenerateCommand', () => {
  test('writes what generate would write for the text of the module, or a coded refusal', async () => {
    const repo = await shopRepo(undefined, 'gen-cmd-', SHOP_TEXT);
    dirs.push(repo.root);
    const scratch = await mkdtemp(join(tmpdir(), 'gen-cmd-out-'));
    dirs.push(scratch);
    await writeFile(
      join(repo.root, 'src/shop/shop.agentic'),
      appendFragment(SHOP_TEXT, SETTLE_TEXT()),
    );
    const config = join(repo.root, 'agentic.config.ts');
    const out = join(scratch, 'gen.json');
    const run = (module: string) =>
      bundleGenerateCommand([
        '--config',
        config,
        '--module',
        module,
        '--out',
        out,
      ]);

    expect(await run('shop')).toBe(0);
    const result = JSON.parse(await readFile(out, 'utf8'));
    expect(Object.keys(result).sort()).toEqual([
      'changed',
      'remove',
      'removed',
      'write',
    ]);
    expect(result.remove).toEqual([]);
    expect(result.write.map((f: { path: string }) => f.path)).toContain(
      'src/shop/application/settle-order.ts',
    );

    // The output is created, never written through.
    expect(await run('shop').catch((e: unknown) => e)).toBeInstanceOf(Error);
    await rm(out);
    expect(await run('nope')).toBe(0);
    expect(JSON.parse(await readFile(out, 'utf8')).error.code).toBe(
      'bundle.module-unknown',
    );
  }, 60_000);

  test('a refusal of the generator is the coded error in --out, not a crash', async () => {
    const repo = await shopRepo(undefined, 'gen-refuse-', SHOP_TEXT);
    dirs.push(repo.root);
    const scratch = await mkdtemp(join(tmpdir(), 'gen-refuse-out-'));
    dirs.push(scratch);
    // pay_order is implemented in the code and gone from the text: generate does not delete work.
    const file = join(repo.root, 'src/shop/application/pay-order.ts');
    await writeFile(
      file,
      (await readFile(file, 'utf8')).replace('notImplemented()', '({})'),
    );
    await writeFile(
      join(repo.root, 'src/shop/shop.agentic'),
      SHOP_TEXT.slice(0, SHOP_TEXT.indexOf('usecase pay_order')),
    );
    const out = join(scratch, 'refuse.json');
    expect(
      await bundleGenerateCommand([
        '--config',
        join(repo.root, 'agentic.config.ts'),
        '--module',
        'shop',
        '--out',
        out,
      ]),
    ).toBe(0);
    expect(JSON.parse(await readFile(out, 'utf8')).error.code).toBe('lang.remove-implemented');
  }, 60_000);

  // Attack 5: the value goes in argv as one element, never to a shell and never as an option.
  test.each(['--out', '-x', 'a b'])('attack 5: --module %p is a value, not an option or shell text', async (name) => {
    const repo = await shopRepo(undefined, 'gen-inj-', SHOP_TEXT);
    dirs.push(repo.root);
    const scratch = await mkdtemp(join(tmpdir(), 'gen-inj-out-'));
    dirs.push(scratch);
    const out = join(scratch, 'out.json');
    const pwned = join(scratch, 'pwned-264');
    const value = name === 'a b' ? `a b; touch ${pwned}` : name;
    const call = runCandidateCli(
      repo.root,
      defaultCliEntry(),
      ['bundle-generate', '--config', join(repo.root, 'agentic.config.ts'), '--module', value, '--out', out],
      60_000,
      'generation',
    ).then(
      () => 'ran',
      (e: { code: string; message: string }) => `${e.code}: ${e.message}`,
    );
    const outcome = await call;
    expect(existsSync(pwned)).toBe(false);
    if (name === '--out') {
      // parseArgs refuses a value that looks like an option: nothing is written, nobody's --out is replaced.
      expect(outcome).toContain('bundle.compile-failed');
      expect(outcome).toContain('requires a value');
      expect(existsSync(out)).toBe(false);
    } else {
      expect(outcome).toBe('ran');
      expect(JSON.parse(await readFile(out, 'utf8')).error.code).toBe('bundle.module-unknown');
    }
  }, 120_000);

  test('exits 1 and names the one error of the project when it does not analyze, writing nothing', async () => {
    const repo = await shopRepo(undefined, 'gen-bad-', SHOP_TEXT);
    dirs.push(repo.root);
    const scratch = await mkdtemp(join(tmpdir(), 'gen-bad-out-'));
    dirs.push(scratch);
    // The same use case declared twice: the project does not analyze (before any text is looked at).
    const dup = join(repo.root, 'src/shop/application/pay-order.ts');
    await writeFile(join(repo.root, 'src/shop/application/pay-order-copy.ts'), await readFile(dup, 'utf8'));
    const out = join(scratch, 'bad.json');
    const lines: string[] = [];
    const spy = spyOn(console, 'error').mockImplementation((m: unknown) => {
      lines.push(String(m));
    });
    try {
      expect(
        await bundleGenerateCommand(['--config', join(repo.root, 'agentic.config.ts'), '--module', 'shop', '--out', out]),
      ).toBe(1);
    } finally {
      spy.mockRestore();
    }
    expect(lines).toHaveLength(1);
    expect(lines[0]).toStartWith('src/shop/application/pay-order-copy.ts:11: duplicate ID usecase:pay_order');
    expect(existsSync(out)).toBe(false);
  }, 60_000);

  test('exits 2 when an argument is missing', async () => {
    expect(await bundleGenerateCommand(['--config', 'a.ts'])).toBe(2);
  });
});
