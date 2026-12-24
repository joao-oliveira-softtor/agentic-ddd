import { afterAll, expect, spyOn, test } from 'bun:test';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { CLI_TEST_TIMEOUT_MS } from '../../test/helpers/timeouts';
import { packet } from '../compiler/packet';
import { main } from './main';

const ROOT = resolve(import.meta.dir, '../..');
const dirs: string[] = [];
afterAll(async () => {
  for (const dir of dirs) await rm(dir, { recursive: true, force: true });
});

const TEXT = `module shop

value Reason "Why." {
  code: string min 1 "Reason code"
}

entity Cart "A cart." {
  states open | closed
  static open(id: string): Cart "Opens a cart."
  close(reason: Reason) "Closes the cart." {
    open -> closed
    rule reason-known "The reason is known."
      example given "an open cart" when "closed with code X9" then "it is refused"
    rule cart-not-empty "The cart is not empty."
      example given "an empty cart" when "closed" then "it is refused"
  }
}
`;
const HEADING = '## Business text';

/** A project whose code `generate` wrote from `text`; `write` changes the text and `config` the module entry. */
async function project(text: string) {
  await mkdir(join(ROOT, '.tmp'), { recursive: true });
  const dir = await mkdtemp(join(ROOT, '.tmp', 'text-packet-'));
  dirs.push(dir);
  await mkdir(join(dir, 'shop'));
  const write = (content: string) =>
    writeFile(join(dir, 'shop/shop.agentic'), content);
  const config = async (name: string, module: string) => {
    const path = join(dir, name);
    await writeFile(path, `export default { modules: [${module}] };\n`);
    return path;
  };
  await write(text);
  const configPath = await config(
    'agentic.config.ts',
    `{ name: 'shop', path: 'shop', text: 'shop.agentic' }`,
  );
  const log = spyOn(console, 'log').mockImplementation(() => {});
  try {
    expect(await main(['generate', '--config', configPath])).toBe(0);
  } finally {
    log.mockRestore();
  }
  return { dir, write, config, configPath };
}
const hashOf = (text: string) => /--spec-hash ([a-f0-9]{64})/.exec(text)![1];
const item = 'method:Cart.close';

test(
  'the packet of a text module shows the rules as written, an example changed alone and the value fields, with the same specHash',
  async () => {
    const { write, configPath } = await project(TEXT);
    const before = await packet({ configPath, item });
    const [, section] = before.split(HEADING) as [string, string];
    expect(section).toContain('code: string min 1 "Reason code"');
    expect(section).toContain('when "closed with code X9"');
    expect(section.indexOf('rule reason-known')).toBeGreaterThan(0);
    expect(section.indexOf('rule cart-not-empty')).toBeGreaterThan(
      section.indexOf('rule reason-known'),
    );

    await write(TEXT.replace('code X9', 'code X10'));
    const after = await packet({ configPath, item });
    expect(after).toBe(before.replace('code X9', 'code X10'));
    expect(hashOf(after)).toBe(hashOf(before)!);
  },
  CLI_TEST_TIMEOUT_MS,
);

test(
  'the same code without `text` gives the packet without the section, byte for byte',
  async () => {
    const { config, configPath } = await project(TEXT);
    const withText = await packet({ configPath, item });
    const plainPath = await config(
      'plain.config.ts',
      `{ name: 'shop', path: 'shop' }`,
    );
    const plain = await packet({ configPath: plainPath, item });
    expect(plain).toBe(
      withText
        .slice(0, withText.indexOf(HEADING) - 1)
        .replace('agentic.config.ts', 'plain.config.ts'),
    );
  },
  CLI_TEST_TIMEOUT_MS,
);

test(
  'the data of the entity is in the packet of the entity and of each method, with what the code does not check',
  async () => {
    const { configPath } = await project(
      TEXT.replace('  static open', '  data { total: number min 0 }\n  static open'),
    );
    const { configPath: plain } = await project(TEXT);
    for (const id of ['entity:Cart', item]) {
      const text = await packet({ configPath, item: id });
      expect(text).toContain('data { total: number min 0 }');
      expect(text).toContain('No code checks `min`, `integer` or `values`');
      expect(text).toContain('created by a `static` method');
      const without = await packet({ configPath: plain, item: id });
      expect(without).not.toContain('No code checks');
      expect(hashOf(text)).toBe(hashOf(without));
    }
  },
  CLI_TEST_TIMEOUT_MS,
);

test(
  'a text that differs from the code, or is invalid, gives no packet',
  async () => {
    const { write, configPath } = await project(TEXT);
    await write(TEXT.replace('The cart is not empty.', 'The cart has items.'));
    await expect(packet({ configPath, item })).rejects.toThrow('[lang.drift]');
    await write('module shop\nentity');
    await expect(packet({ configPath, item })).rejects.toThrow('[lang.syntax]');
  },
  CLI_TEST_TIMEOUT_MS,
);

test.each([
  ['a parameter', 'close(reason: Reason)', 'close(reason: Reason, by: string)'],
  ['a return type', 'close(reason: Reason)', 'close(reason: Reason): string'],
  ['a value field', 'code: string', 'level: number\n  code: string'],
])(
  'a text where only %s differs from the code gives no packet, as in compile',
  async (_, from, to) => {
    const { write, configPath } = await project(TEXT);
    await write(TEXT.replace(from, to));
    await expect(packet({ configPath, item })).rejects.toThrow('[lang.drift]');
  },
  CLI_TEST_TIMEOUT_MS,
);

test(
  'code the text cannot say is a warning on stderr, as in compile, and the packet comes out',
  async () => {
    const { dir, configPath } = await project(TEXT);
    const path = join(dir, 'shop/domain/reason.ts');
    const code = await readFile(path, 'utf8');
    expect(code).toContain('code: string');
    await writeFile(path, code.replace('code: string', "code: 'a' | 'b'"));
    const warn = spyOn(console, 'warn').mockImplementation(() => {});
    const out = spyOn(process.stdout, 'write').mockImplementation(() => true);
    try {
      expect(await main(['packet', item, '--config', configPath])).toBe(0);
      expect(warn.mock.calls).toEqual([
        [
          "warning: field code of value Reason is not compared with the text: the text cannot say `'a' | 'b'`; check it by hand",
        ],
      ]);
      expect(out.mock.calls.join('')).toContain(HEADING);
      expect(out.mock.calls.join('')).not.toContain('warning:');
    } finally {
      warn.mockRestore();
      out.mockRestore();
    }
  },
  CLI_TEST_TIMEOUT_MS,
);

test(
  'with an open proposal whose criterion has the old example, the packet says that the text wins',
  async () => {
    const { write, configPath } = await project(TEXT);
    const log = spyOn(console, 'log').mockImplementation(() => {});
    const error = spyOn(console, 'error').mockImplementation(() => {});
    try {
      await main([
        'compile',
        '--draft-change',
        'first',
        '--config',
        configPath,
      ]);
    } finally {
      log.mockRestore();
      error.mockRestore();
    }
    await write(
      TEXT.replace(
        'closed with code X9" then "it is refused"',
        'closed with code X9" then "it is accepted with a warning"',
      ),
    );
    const [before, section] = (await packet({ configPath, item })).split(
      HEADING,
    ) as [string, string];
    expect(before).toContain('When: closed with code X9\nThen: it is refused');
    expect(section).toContain('then "it is accepted with a warning"');
    expect(section).toContain(
      'Where an acceptance criterion differs from this text, the text is right.',
    );
  },
  CLI_TEST_TIMEOUT_MS,
);
