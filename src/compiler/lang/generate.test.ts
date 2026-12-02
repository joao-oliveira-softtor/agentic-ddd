import { describe, expect, test } from 'bun:test';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DEFAULT_CONVENTIONS } from '../config';
import { checkLang } from './check';
import { SHOP_MONEY } from './__fixtures__/shop';
import { EMPTY_IR } from '../diff';
import { generateModule, loadModuleText } from './generate';
import type { IR } from '../../contracts/ir';

const module = { name: 'shop', path: 'shop', text: 'shop.agentic' };

function checked(source: string) {
  const r = checkLang(source, { file: 'shop/shop.agentic' });
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return r;
}

function generate(codeIR: IR, files = new Map<string, string>()) {
  return generateModule({
    module,
    text: checked(SHOP_MONEY),
    codeIR,
    files,
    allowRemove: false,
    conventions: DEFAULT_CONVENTIONS,
  });
}

const codeOf = (fn: () => unknown): unknown => {
  try {
    fn();
  } catch (error) {
    return (error as { code?: string }).code;
  }
  return undefined;
};

describe('generateModule', () => {
  test('writes every file of a text module with no code, under the module folder', () => {
    const result = generate(EMPTY_IR);
    const paths = result.write.map((w) => w.path);
    expect(paths).toContain('shop/operators/cart.operator.ts');
    expect(paths.every((p) => p.startsWith('shop/'))).toBe(true);
    expect(result.remove).toEqual([]);
    expect(result.changed.length).toBeGreaterThan(0);
  });

  test('writes nothing when the code already equals the text', () => {
    const result = generate(checked(SHOP_MONEY).ir);
    expect(result.write).toEqual([]);
    expect(result.changed).toEqual([]);
  });

  test('refuses an added item whose file already exists', () => {
    const first = generate(EMPTY_IR);
    const files = new Map(first.write.map((w) => [w.path, w.content]));
    expect(codeOf(() => generate(EMPTY_IR, files))).toBe(
      'lang.generate-unsupported',
    );
  });

  test('refuses when any rendered file exists, writing no subset', () => {
    const first = generate(EMPTY_IR);
    const one = first.write[0]!;
    expect(
      codeOf(() => generate(EMPTY_IR, new Map([[one.path, one.content]]))),
    ).toBe('lang.generate-unsupported');
  });

  test('refuses when an unchanged item lives in a file with another name', () => {
    const code = checked(SHOP_MONEY).ir;
    const text = checked(
      SHOP_MONEY + '\nentity Extra "Extra." {\n  states on\n}\n',
    );
    const run = () =>
      generateModule({
        module,
        text,
        codeIR: code,
        files: new Map([['shop/domain/cart-entity.ts', 'export {};']]),
        allowRemove: false,
        conventions: DEFAULT_CONVENTIONS,
      });
    expect(codeOf(run)).toBe('lang.generate-unsupported');
  });

  test('compares file names ignoring case', () => {
    const files = new Map([['shop/domain/CART.ts', 'export {};']]);
    expect(codeOf(() => generate(EMPTY_IR, files))).toBe(
      'lang.generate-unsupported',
    );
  });

  test('writes nothing, and does not refuse, when the code equals the text and its files exist', () => {
    const first = generate(EMPTY_IR);
    const files = new Map(first.write.map((w) => [w.path, w.content]));
    expect(generate(checked(SHOP_MONEY).ir, files).write).toEqual([]);
  });

  test('refuses a single added item whose file exists', () => {
    const text = checked(
      'module shop\n\nentity Extra "Extra." {\n  states on\n}\n',
    );
    const run = () =>
      generateModule({
        module,
        text,
        codeIR: EMPTY_IR,
        files: new Map([['shop/domain/extra.ts', 'export {};']]),
        allowRemove: false,
        conventions: DEFAULT_CONVENTIONS,
      });
    expect(codeOf(run)).toBe('lang.generate-unsupported');
  });

  test('refuses a removed item (code has more than the text)', () => {
    const more = checked(
      SHOP_MONEY + '\nentity Extra "Extra." {\n  states on\n}\n',
    ).ir;
    expect(codeOf(() => generate(more))).toBe('lang.generate-unsupported');
  });

  test('refuses a modified item (code differs from the text)', () => {
    const other = checked(
      SHOP_MONEY.replace('states open | closed', 'states open | closed | gone'),
    ).ir;
    expect(codeOf(() => generate(other))).toBe('lang.generate-unsupported');
  });
});

describe('loadModuleText', () => {
  async function load(source: string, name = 'shop') {
    const root = await mkdtemp(join(tmpdir(), 'lang-text-'));
    try {
      await mkdir(join(root, 'shop'));
      await writeFile(join(root, 'shop/shop.agentic'), source);
      return await loadModuleText(root, { ...module, name });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  }

  test('returns the checked text of <module.path>/<text>', async () => {
    const r = await load(SHOP_MONEY);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.ir.modules[0]!.path).toBe('shop');
  });

  test('refuses a text whose module is not the config name', async () => {
    const r = await load(SHOP_MONEY.replace('module shop', 'module loja'));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors[0]!.code).toBe('lang.module-mismatch');
  });

  test('passes the language errors through', async () => {
    const r = await load('module shop\nwat');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors[0]!.code).toBe('lang.syntax');
  });

  test('a missing file is lang.file-unreadable', async () => {
    const root = await mkdtemp(join(tmpdir(), 'lang-text-'));
    try {
      const r = await loadModuleText(root, module);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.errors[0]!.code).toBe('lang.file-unreadable');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
