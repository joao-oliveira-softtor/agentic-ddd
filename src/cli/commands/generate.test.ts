import { afterEach, describe, expect, mock, spyOn, test } from 'bun:test';
import { existsSync } from 'node:fs';
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { analyzeProject } from '../../compiler/compile';
import { semanticDiff } from '../../compiler/diff';
import { checkLang } from '../../compiler/lang/check';
import { SHOP_MONEY } from '../../compiler/lang/__fixtures__/shop';
import { main } from '../main';

const ROOT = resolve(import.meta.dir, '../../..');

function capture() {
  const out: string[] = [];
  const err: string[] = [];
  spyOn(console, 'log').mockImplementation(
    (...a) => void out.push(a.join(' ')),
  );
  spyOn(console, 'error').mockImplementation(
    (...a) => void err.push(a.join(' ')),
  );
  return { out: () => out.join('\n'), err: () => err.join('\n') };
}

const dirs: string[] = [];

async function project(options: {
  name?: string;
  text?: string;
  source?: string;
  withText?: boolean;
}): Promise<string> {
  await mkdir(join(ROOT, '.tmp'), { recursive: true });
  const dir = await mkdtemp(join(ROOT, '.tmp', 'gen-'));
  dirs.push(dir);
  await mkdir(join(dir, 'shop'));
  await writeFile(join(dir, 'shop/shop.agentic'), options.source ?? SHOP_MONEY);
  const text =
    options.withText === false
      ? ''
      : `, text: '${options.text ?? 'shop.agentic'}'`;
  await writeFile(
    join(dir, 'agentic.config.ts'),
    `import { defineConfig } from '@agentic-ddd/compiler';
export default defineConfig({ modules: [{ name: '${options.name ?? 'shop'}', path: 'shop'${text} }] });
`,
  );
  return dir;
}

const generate = (dir: string, ...rest: string[]) =>
  main(['generate', '--config', join(dir, 'agentic.config.ts'), ...rest]);

describe('generate command', () => {
  afterEach(async () => {
    mock.restore();
    for (const d of dirs.splice(0))
      await rm(d, { recursive: true, force: true });
  });

  test('writes the module, round trips to an empty diff, and compile accepts it', async () => {
    const dir = await project({});
    const io = capture();
    expect(await generate(dir)).toBe(0);
    expect(io.out()).toContain('shop/operators/cart.operator.ts');
    expect(io.out()).toContain(
      'next: bun run agentic compile --draft-change shop-from-text',
    );
    const configPath = join(dir, 'agentic.config.ts');
    const { ir, errors } = await analyzeProject({ configPath });
    expect(errors).toEqual([]);
    const text = checkLang(SHOP_MONEY, { file: 'shop/shop.agentic' });
    if (!text.ok) throw new Error('text');
    expect(semanticDiff(ir, text.ir)).toEqual([]);
    expect(await readFile(join(dir, 'shop/shop.agentic'), 'utf8')).toBe(
      SHOP_MONEY,
    );
  });

  test('a second run over the generated code writes nothing and exits 0', async () => {
    const dir = await project({});
    capture();
    expect(await generate(dir)).toBe(0);
    mock.restore();
    const io = capture();
    expect(await generate(dir)).toBe(0);
    expect(io.out()).toContain('nothing to generate');
  });

  test('a text whose module is not the config name exits 1 with lang.module-mismatch', async () => {
    const dir = await project({
      name: 'shop',
      source: SHOP_MONEY.replace('module shop', 'module loja'),
    });
    const io = capture();
    expect(await generate(dir)).toBe(1);
    expect(io.err()).toContain('lang.module-mismatch');
  });

  test('a text error exits 1 with the lang code', async () => {
    const dir = await project({ source: 'module shop\nwat' });
    const io = capture();
    expect(await generate(dir)).toBe(1);
    expect(io.err()).toContain('lang.syntax');
  });

  test('a text outside the module folder exits 1 with lang.text-outside-module', async () => {
    const dir = await project({ text: '../x.agentic' });
    const io = capture();
    expect(await generate(dir)).toBe(1);
    expect(io.err()).toContain('lang.text-outside-module');
  });

  test('a rendered file that already exists exits 1 and writes nothing', async () => {
    const dir = await project({});
    await mkdir(join(dir, 'shop/domain'), { recursive: true });
    await writeFile(join(dir, 'shop/domain/cart.ts'), 'export {};\n');
    const io = capture();
    expect(await generate(dir)).toBe(1);
    expect(io.err()).toContain('lang.generate-unsupported');
    expect(existsSync(join(dir, 'shop/operators'))).toBe(false);
  });

  test('a second module with a text error exits 1 and the first module is not written', async () => {
    const dir = await project({});
    await mkdir(join(dir, 'other'));
    await writeFile(join(dir, 'other/other.agentic'), 'module other\nwat');
    await writeFile(
      join(dir, 'agentic.config.ts'),
      `import { defineConfig } from '@agentic-ddd/compiler';
export default defineConfig({ modules: [{ name: 'shop', path: 'shop', text: 'shop.agentic' }, { name: 'other', path: 'other', text: 'other.agentic' }] });
`,
    );
    const io = capture();
    expect(await generate(dir)).toBe(1);
    expect(io.err()).toContain('lang.syntax');
    expect(existsSync(join(dir, 'shop/operators'))).toBe(false);
  });

  test('a folder of the module linked outside the project exits 1 with bundle.path-escape and writes nothing', async () => {
    const dir = await project({});
    const outside = await mkdtemp(join(tmpdir(), 'gen-outside-'));
    dirs.push(outside);
    await symlink(outside, join(dir, 'shop/domain'), 'junction');
    const io = capture();
    expect(await generate(dir)).toBe(1);
    expect(io.err()).toContain('bundle.path-escape');
    expect(await readdir(outside)).toEqual([]);
    expect(existsSync(join(dir, 'shop/operators'))).toBe(false);
  });

  test('--module ghost exits 2', async () => {
    const dir = await project({});
    const io = capture();
    expect(await generate(dir, '--module', 'ghost')).toBe(2);
    expect(io.err()).toContain('ghost');
  });

  test('no module with text exits 2', async () => {
    const dir = await project({ withText: false });
    const io = capture();
    expect(await generate(dir)).toBe(2);
    expect(io.err()).toContain('no module declares `text`');
  });

  test('compile --draft-change then compile accept the generated code', async () => {
    const dir = await project({});
    capture();
    expect(await generate(dir)).toBe(0);
    const config = join(dir, 'agentic.config.ts');
    expect(
      await main([
        'compile',
        '--config',
        config,
        '--draft-change',
        'shop-from-text',
      ]),
    ).toBe(0);
    expect(await main(['compile', '--config', config])).toBe(0);
  }, 60_000);
});
