import { afterAll, describe, expect, test } from 'bun:test';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  SETTLE_TEXT,
  SHOP_TEXT,
  shopRepo,
} from '../../../test/helpers/shop-repo';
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

  test('exits 2 when an argument is missing', async () => {
    expect(await bundleGenerateCommand(['--config', 'a.ts'])).toBe(2);
  });
});
