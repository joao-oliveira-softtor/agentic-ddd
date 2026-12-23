import { afterEach, describe, expect, mock, spyOn, test } from 'bun:test';
import { existsSync } from 'node:fs';
import {
  cp,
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
import { MOTIVO_PLACEHOLDER } from '../../compiler/changes/proposal';
import { checkLang } from '../../compiler/lang/check';
import { SHOP_MONEY } from '../../compiler/lang/__fixtures__/shop';
import ts from 'typescript';
import { main } from '../main';
import { exitOf, resolveTargets, restoreFiles } from './generate';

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

function typeErrors(dir: string): string[] {
  const config = ts.getParsedCommandLineOfConfigFile(
    join(dir, 'tsconfig.json'),
    {},
    { ...ts.sys, onUnRecoverableConfigFileDiagnostic: () => {} },
  )!;
  const program = ts.createProgram(config.fileNames, config.options);
  return ts
    .getPreEmitDiagnostics(program)
    .map((d) => ts.flattenDiagnosticMessageText(d.messageText, '\n'));
}

const generate = (dir: string, ...rest: string[]) =>
  main(['generate', '--config', join(dir, 'agentic.config.ts'), ...rest]);

// Each run is a new process: the compile imports the module files, and one process keeps the first copy it read.
function fresh(dir: string, ...rest: string[]) {
  const r = Bun.spawnSync(
    [
      'bun',
      'src/cli/main.ts',
      'generate',
      '--config',
      join(dir, 'agentic.config.ts'),
      ...rest,
    ],
    { cwd: ROOT, stdout: 'pipe', stderr: 'pipe' },
  );
  return {
    code: r.exitCode,
    out: r.stdout.toString(),
    err: r.stderr.toString(),
  };
}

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

  test('a value object used only inside a schema is imported for its registration', async () => {
    const dir = await project({});
    capture();
    expect(await generate(dir)).toBe(0);
    const useCase = join(dir, 'shop/application/close-cart.ts');
    const code = await readFile(useCase, 'utf8');
    expect(code.split("import '../domain/money';").length - 1).toBe(1);
    // A new process: loading the file here would dirty the registry of the test run.
    const script = `
      import ${JSON.stringify(useCase)};
      import { defaultRegistry } from '@agentic-ddd/decorators';
      console.log(JSON.stringify(defaultRegistry.valueObjects.map((v) => v.target.name)));
    `;
    const proc = Bun.spawnSync(['bun', '-e', script], {
      cwd: dir,
      stdout: 'pipe',
      stderr: 'pipe',
    });
    expect(proc.stderr.toString()).toBe('');
    expect(JSON.parse(proc.stdout.toString())).toContain('Money');
  }, 60_000);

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

  test('a file the text would render that already exists gets the new classes appended', async () => {
    const dir = await project({});
    await mkdir(join(dir, 'shop/domain'), { recursive: true });
    await writeFile(join(dir, 'shop/domain/cart.ts'), 'export {};\n');
    capture();
    expect(await generate(dir)).toBe(0);
    const cart = await readFile(join(dir, 'shop/domain/cart.ts'), 'utf8');
    expect(cart).toStartWith('import');
    expect(cart).toContain('export {};');
    expect(cart).toContain('export class Cart');
    const again = fresh(dir);
    expect(again.err).toBe('');
    expect(again.code).toBe(0);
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

  // A project with no lock needs a proposal, with its reason, before --check can pass.
  async function generateThenCheck(dir: string) {
    const compile = (...rest: string[]) =>
      main(['compile', '--config', join(dir, 'agentic.config.ts'), ...rest]);
    const io = capture();
    expect(await generate(dir)).toBe(0);
    expect(await compile('--draft-change', 'from-text')).toBe(0);
    const proposal = join(dir, 'changes/0001-from-text/proposal.md');
    const draft = await readFile(proposal, 'utf8');
    await writeFile(
      proposal,
      draft.replace('## Motivo\n', '## Motivo\n\nFrom the text.\n'),
    );
    expect(await compile()).toBe(0);
    expect(await compile('--check')).toBe(0);
    expect(io.err()).not.toContain('lang.drift');
  }

  test('compile --check finds no drift for any ordered list of up to four start states (#283)', async () => {
    const states = ['a', 'b', 'c', 'd'];
    const lists = (rest: string[]): string[][] =>
      rest.flatMap((s) => [
        [s],
        ...lists(rest.filter((r) => r !== s)).map((l) => [s, ...l]),
      ]);
    const methods = lists(states).map(
      (from, i) => `  m${i}() "Moves." {\n    ${from.join(' | ')} -> a\n  }\n`,
    );
    expect(methods).toHaveLength(64);
    const source = `module shop\n\nentity Door "A door." {\n  states ${states.join(' | ')}\n\n${methods.join('\n')}}\n`;
    await generateThenCheck(await project({ source }));
  }, 60_000);

  test('orders generated from its text alone passes compile --check (#283)', async () => {
    const source = await readFile(
      join(ROOT, 'examples/orders/orders.agentic'),
      'utf8',
    );
    await generateThenCheck(await project({ name: 'orders', source }));
  }, 60_000);

  async function tsFiles(dir: string): Promise<Map<string, string>> {
    const out = new Map<string, string>();
    for (const n of await readdir(join(dir, 'shop'), { recursive: true }))
      if (n.endsWith('.ts'))
        out.set(
          n.split('\\').join('/'),
          await readFile(join(dir, 'shop', n), 'utf8'),
        );
    return out;
  }

  const edit = async (dir: string, file: string, from: string, to: string) => {
    const path = join(dir, file);
    const source = await readFile(path, 'utf8');
    expect(source).toContain(from);
    await writeFile(path, source.replace(from, to));
  };

  test('over code with hand-written bodies: new items added, generated regions replaced, bodies kept', async () => {
    const dir = await project({});
    expect(fresh(dir).code).toBe(0);
    await edit(
      dir,
      'shop/domain/cart.ts',
      "return notImplemented();\n  }\n\n  @AgentMethod({\n    description: 'Abre",
      "return undefined; // hand\n  }\n\n  get total(): number {\n    return 1;\n  }\n\n  @AgentMethod({\n    description: 'Abre",
    );
    await edit(
      dir,
      'shop/application/close-cart.ts',
      'return notImplemented();',
      "return { status: 'closed' as const }; // hand",
    );
    const text = SHOP_MONEY.replace(
      '"Fecha um carrinho."',
      '"Fecha um carrinho já pago."',
    )
      .replace(/  rule fechado-tem-itens[^\n]*\n[^\n]*\n\n/, '')
      .replace(
        '  close() "Fecha o carrinho."',
        '  reopen() "Reabre o carrinho."\n  close() "Fecha o carrinho."',
      );
    await writeFile(join(dir, 'shop/shop.agentic'), text);
    const io = fresh(dir);
    expect(io.err).toBe('');
    expect(io.code).toBe(0);
    expect(io.out).toContain('wrote shop/domain/cart.ts');
    const files = await tsFiles(dir);
    const cart = files.get('domain/cart.ts')!;
    expect(cart).toContain('return undefined; // hand');
    expect(cart).toContain('get total(): number');
    expect(cart).not.toContain('fechado-tem-itens');
    expect(cart).toMatch(/reopen\(\): void \{\n\s+return notImplemented\(\);/);
    const useCase = files.get('application/close-cart.ts')!;
    expect(useCase).toContain("status: 'closed' as const }; // hand");
    expect(useCase).toContain('Fecha um carrinho já pago.');
    const again = fresh(dir);
    expect(again.out).toContain('nothing to generate');
    expect(await tsFiles(dir)).toEqual(files);
    const configPath = join(dir, 'agentic.config.ts');
    const { ir, errors } = await analyzeProject({ configPath });
    expect(errors).toEqual([]);
    const checked = checkLang(text, { file: 'shop/shop.agentic' });
    if (!checked.ok) throw new Error('text');
    expect(semanticDiff(ir, checked.ir)).toEqual([]);
  }, 60_000);

  test('a parameter the body uses that the text renames: the signature follows, the body stays, and the hint is printed', async () => {
    const dir = await project({});
    expect(fresh(dir).code).toBe(0);
    await edit(
      dir,
      'shop/domain/cart.ts',
      'static open(id: string): Cart {\n    return notImplemented();',
      'static open(id: string): Cart {\n    return new Cart(id);',
    );
    await writeFile(
      join(dir, 'shop/shop.agentic'),
      SHOP_MONEY.replace('open(id: string)', 'open(key: string)'),
    );
    const io = fresh(dir);
    expect(io.code).toBe(0);
    expect(io.out).toContain('hint: method:Cart.open parameters changed');
    // The IR did not change, so a draft alone would be refused.
    expect(io.out).toContain('next: bun run agentic compile (with --draft-change');
    expect(
      await readFile(join(dir, 'shop/domain/cart.ts'), 'utf8'),
    ).toContain('static open(key: string): Cart {\n    return new Cart(id);');
    expect(fresh(dir).out).toContain('nothing to generate');
  }, 60_000);

  test('a changed payload field regenerates the event constant, and a second run changes nothing', async () => {
    const dir = await project({});
    expect(fresh(dir).code).toBe(0);
    await writeFile(
      join(dir, 'shop/shop.agentic'),
      SHOP_MONEY.replace(
        '  items: Money[]\n}\n\nusecase',
        '  items: Money[]\n  reason?: string\n}\n\nusecase',
      ),
    );
    expect(fresh(dir).code).toBe(0);
    const events = await readFile(
      join(dir, 'shop/domain/cart.events.ts'),
      'utf8',
    );
    expect(events).toContain('reason: z.string().optional()');
    expect(fresh(dir).out).toContain('nothing to generate');
    expect(
      await readFile(join(dir, 'shop/domain/cart.events.ts'), 'utf8'),
    ).toBe(events);
  }, 60_000);

  test('an operator whose limits were changed by hand exits 1 with lang.not-expressible', async () => {
    const dir = await project({});
    expect(fresh(dir).code).toBe(0);
    await edit(
      dir,
      'shop/operators/cart.operator.ts',
      "  name: 'cart-operator',",
      "  name: 'cart-operator',\n  limits: { maxSteps: 3, timeoutMs: 1000 },",
    );
    const io = fresh(dir);
    expect(io.code).toBe(1);
    expect(io.err).toContain('lang.not-expressible');
    expect(io.err).toContain('operator:cart-operator');
  }, 60_000);

  test('a module folder linked outside the project is never written through, even for a changed item', async () => {
    const dir = await project({});
    expect(fresh(dir).code).toBe(0);
    const outside = await mkdtemp(join(tmpdir(), 'gen-outside-'));
    dirs.push(outside);
    await cp(join(dir, 'shop/domain'), join(outside, 'domain'), {
      recursive: true,
    });
    await rm(join(dir, 'shop/domain'), { recursive: true });
    await symlink(
      join(outside, 'domain'),
      join(dir, 'shop/domain'),
      'junction',
    );
    const before = await readFile(join(outside, 'domain/cart.ts'));
    await writeFile(
      join(dir, 'shop/shop.agentic'),
      SHOP_MONEY.replace('"Um carrinho."', '"Outro carrinho."'),
    );
    expect(fresh(dir).code).toBe(1);
    expect(await readFile(join(outside, 'domain/cart.ts'))).toEqual(before);
  }, 60_000);

  test('when a second module is refused, the first module is not written', async () => {
    const dir = await project({});
    await mkdir(join(dir, 'other'));
    await writeFile(
      join(dir, 'other/other.agentic'),
      `module other

entity Thing "Uma coisa." {
  states on

  go() "Vai." {
    on -> on
  }
}

usecase run_thing "Roda." {
  when "Quando."
  uses Thing.go
}

operator run-operator "Opera." {
  instructions "Rode."
  can run_thing
}
`,
    );
    await writeFile(
      join(dir, 'agentic.config.ts'),
      `import { defineConfig } from '@agentic-ddd/compiler';
export default defineConfig({ modules: [{ name: 'shop', path: 'shop', text: 'shop.agentic' }, { name: 'other', path: 'other', text: 'other.agentic' }] });
`,
    );
    expect(fresh(dir).code).toBe(0);
    await edit(
      dir,
      'other/operators/run.operator.ts',
      "  name: 'run-operator',",
      "  name: 'run-operator',\n  limits: { maxSteps: 3, timeoutMs: 1000 },",
    );
    await writeFile(
      join(dir, 'shop/shop.agentic'),
      SHOP_MONEY.replace('"Um carrinho."', '"Outro carrinho."'),
    );
    const files = await tsFiles(dir);
    const io = fresh(dir);
    expect(io.code).toBe(1);
    expect(io.err).toContain('lang.not-expressible');
    expect(await tsFiles(dir)).toEqual(files);
  }, 60_000);

  const EXTRA =
    '\nentity Extra "Extra." {\n  states on\n  ping() "Pings."\n}\n';
  const EXTRA_FILE = 'shop/domain/extra.ts';
  const OTHER = `module other

entity Thing "Uma coisa." {
  states on

  go() "Vai." {
    on -> on
  }
}

usecase run_thing "Roda." {
  when "Quando."
  uses Thing.go
}

operator run-operator "Opera." {
  instructions "Rode."
  can run_thing
}
`;

  test('an item that left the text and is still a skeleton is deleted, and the next steps are printed', async () => {
    const dir = await project({ source: SHOP_MONEY + EXTRA });
    expect(fresh(dir).code).toBe(0);
    expect(existsSync(join(dir, EXTRA_FILE))).toBe(true);
    await writeFile(join(dir, 'shop/shop.agentic'), SHOP_MONEY);
    const io = fresh(dir);
    expect(io.err).toBe('');
    expect(io.code).toBe(0);
    expect(io.out).toContain(`removed ${EXTRA_FILE}`);
    expect(io.out).toContain(
      'then: bun run typecheck and bun run agentic verify <NNNN>; old ids fail there',
    );
    expect(existsSync(join(dir, EXTRA_FILE))).toBe(false);
    expect(fresh(dir).out).toContain('nothing to generate');
  }, 60_000);

  test('an implemented method is refused with exit 1 and nothing is written; --allow-remove removes it', async () => {
    const dir = await project({});
    expect(fresh(dir).code).toBe(0);
    await edit(
      dir,
      'shop/domain/cart.ts',
      'static open(id: string): Cart {\n    return notImplemented();',
      'static open(id: string): Cart {\n    return new Cart(id);',
    );
    await writeFile(
      join(dir, 'shop/shop.agentic'),
      SHOP_MONEY.replace(
        '  static open(id: string): Cart "Abre um carrinho."\n',
        '',
      ),
    );
    const before = await tsFiles(dir);
    const refused = fresh(dir);
    expect(refused.code).toBe(1);
    expect(refused.err).toContain('lang.remove-implemented');
    expect(refused.err).toContain('method:Cart.open');
    expect(await tsFiles(dir)).toEqual(before);
    expect(fresh(dir, '--allow-remove').code).toBe(0);
    expect(
      await readFile(join(dir, 'shop/domain/cart.ts'), 'utf8'),
    ).not.toContain('new Cart(id)');
  }, 60_000);

  test('an entity with a getter the text cannot say is refused; with --allow-remove its file goes', async () => {
    const dir = await project({ source: SHOP_MONEY + EXTRA });
    expect(fresh(dir).code).toBe(0);
    await edit(
      dir,
      EXTRA_FILE,
      'export class Extra extends AggregateRoot<string> {',
      'export class Extra extends AggregateRoot<string> {\n  get total(): number {\n    return 1;\n  }\n',
    );
    await writeFile(join(dir, 'shop/shop.agentic'), SHOP_MONEY);
    const before = await tsFiles(dir);
    const refused = fresh(dir);
    expect(refused.code).toBe(1);
    expect(refused.err).toContain('entity:Extra');
    expect(await tsFiles(dir)).toEqual(before);
    expect(fresh(dir, '--allow-remove').code).toBe(0);
    expect(existsSync(join(dir, EXTRA_FILE))).toBe(false);
  }, 60_000);

  test('a refusal in the second module leaves the first untouched, even for a removal', async () => {
    const dir = await project({ source: SHOP_MONEY + EXTRA });
    await mkdir(join(dir, 'other'));
    await writeFile(join(dir, 'other/other.agentic'), OTHER);
    await writeFile(
      join(dir, 'agentic.config.ts'),
      `import { defineConfig } from '@agentic-ddd/compiler';
export default defineConfig({ modules: [{ name: 'shop', path: 'shop', text: 'shop.agentic' }, { name: 'other', path: 'other', text: 'other.agentic' }] });
`,
    );
    expect(fresh(dir).code).toBe(0);
    await edit(
      dir,
      'other/domain/thing.ts',
      'return notImplemented();',
      'return undefined;',
    );
    await writeFile(join(dir, 'shop/shop.agentic'), SHOP_MONEY);
    await writeFile(
      join(dir, 'other/other.agentic'),
      OTHER.replace('go() "Vai."', 'stop() "Para."').replace(
        'uses Thing.go',
        'uses Thing.stop',
      ),
    );
    const before = await tsFiles(dir);
    const io = fresh(dir);
    expect(io.code).toBe(1);
    expect(io.err).toContain('method:Thing.go');
    expect(existsSync(join(dir, EXTRA_FILE))).toBe(true);
    expect(await tsFiles(dir)).toEqual(before);
  }, 60_000);

  test('a deletion names the link itself, not the file it points to', async () => {
    const dir = await project({});
    await writeFile(join(dir, 'shop/real.ts'), 'x');
    await symlink(join(dir, 'shop/real.ts'), join(dir, 'shop/link.ts'));
    const [target] = await resolveTargets(dir, [
      {
        module: { name: 'shop', path: 'shop' },
        result: {
          write: [],
          remove: ['shop/link.ts'],
          changed: [],
          removed: [],
          hints: [],
        },
      },
    ]);
    expect(target!.link).toBe(join(dir, 'shop/link.ts'));
  });

  test('a deletion that escapes the module folder, by .. or by a linked folder, is refused before any is done', async () => {
    const dir = await project({});
    const outside = await mkdtemp(join(tmpdir(), 'gen-outside-'));
    dirs.push(outside);
    await writeFile(join(outside, 'keep.ts'), 'x');
    await symlink(outside, join(dir, 'shop/linked'), 'junction');
    const plan = (...remove: string[]) => [
      {
        module: { name: 'shop', path: 'shop' },
        result: { write: [], remove, changed: [], removed: [], hints: [] },
      },
    ];
    for (const path of ['shop/../agentic.config.ts', 'shop/linked/keep.ts'])
      expect(
        await resolveTargets(dir, plan('shop/ok.ts', path)).catch((e) => e),
      ).toMatchObject({ code: 'bundle.path-escape' });
    expect(existsSync(join(outside, 'keep.ts'))).toBe(true);
  });

  test('the data of an entity: strict typecheck, one shape in the code, and compile --check passes after each generate', async () => {
    const WITH = SHOP_MONEY.replace(
      '  contains Line\n',
      '  contains Line, Money\n  data {\n    lines: list of Money\n    note?: text\n  }\n',
    );
    const dir = await project({ source: SHOP_MONEY });
    await writeFile(
      join(dir, 'tsconfig.json'),
      '{ "extends": "../../tsconfig.json", "include": ["shop"], "compilerOptions": { "strict": true } }',
    );
    const cli = (...args: string[]) =>
      Bun.spawnSync(
        ['bun', 'src/cli/main.ts', ...args, '--config', join(dir, 'agentic.config.ts')],
        { cwd: ROOT, stdout: 'pipe', stderr: 'pipe' },
      );
    expect(fresh(dir).code).toBe(0);
    // The section comes to a class that already has code.
    const closing = 'close(): void {\n    return notImplemented();';
    await edit(
      dir,
      'shop/domain/cart.ts',
      closing,
      closing.replace('return', '// todo\n    return'),
    );
    await writeFile(join(dir, 'shop/shop.agentic'), WITH);
    expect(fresh(dir)).toMatchObject({ code: 0, err: '' });
    expect(typeErrors(dir)).toEqual([]);
    cli('compile', '--draft-change', 'first');
    await edit(dir, 'changes/0001-first/proposal.md', MOTIVO_PLACEHOLDER, 'First.');
    expect(cli('compile').exitCode).toBe(0);

    // The body of one session, over the shape every session reads.
    const cart = 'shop/domain/cart.ts';
    await edit(
      dir,
      cart,
      closing.replace('return', '// todo\n    return'),
      "close(): void {\n    // done\n    this.#data = { ...this.#data, state: 'closed' };",
    );
    expect(typeErrors(dir)).toEqual([]);
    const push = '    this.data.lines.push(...this.data.lines);\n';
    await edit(dir, cart, "state: 'closed' };\n", `state: 'closed' };\n${push}`);
    expect(typeErrors(dir)).toEqual([
      "Property 'push' does not exist on type 'readonly Money[]'.",
    ]);
    await edit(dir, cart, push, '');
    await writeFile(
      join(dir, 'shop/shop.agentic'),
      WITH.replace('note?: text', 'openedAt: timestamp'),
    );
    const drift = cli('compile', '--check');
    expect(drift.exitCode).toBe(1);
    expect(drift.stderr.toString()).toContain('modified entity:Cart data');
    expect(fresh(dir).code).toBe(0);
    expect(cli('compile', '--check').exitCode).toBe(0);
    expect(fresh(dir).out).toContain('nothing to generate');
    const code = await readFile(join(dir, cart), 'utf8');
    expect(code).toContain('readonly openedAt: Date;');
    expect(code).toContain("{ ...this.#data, state: 'closed' }");
    expect(typeErrors(dir)).toEqual([]);

    await writeFile(
      join(dir, 'shop/shop.agentic'),
      WITH.replace('note?: text', 'openedAt: timestamp').replace(/\bCart\b/g, 'Basket'),
    );
    expect(fresh(dir, '--rename', 'entity:Cart=entity:Basket').code).toBe(0);
    expect(await readFile(join(dir, cart), 'utf8')).not.toContain('CartData');
    expect(typeErrors(dir)).toEqual([]);
    expect(fresh(dir).out).toContain('nothing to generate');
  }, 180_000);

  describe('--rename', () => {
    const CART_TEST =
      "import { Cart } from './cart';\nnew Cart('1').close();\n";

    async function generated(): Promise<string> {
      const dir = await project({});
      await writeFile(
        join(dir, 'tsconfig.json'),
        '{ "extends": "../../tsconfig.json", "include": ["shop"] }',
      );
      expect(fresh(dir).code).toBe(0);
      return dir;
    }

    const read = (dir: string, file: string) =>
      readFile(join(dir, file), 'utf8');

    test('a method with a body keeps it, and a call in a test of the module follows', async () => {
      const dir = await generated();
      await edit(
        dir,
        'shop/domain/cart.ts',
        'close(): void {\n    return notImplemented();',
        'close(): void {\n    return undefined; // hand',
      );
      await writeFile(join(dir, 'shop/domain/cart.test.ts'), CART_TEST);
      await writeFile(
        join(dir, 'shop/shop.agentic'),
        SHOP_MONEY.replace('close() "Fecha', 'seal() "Fecha').replace(
          'uses Cart.close',
          'uses Cart.seal',
        ),
      );
      const run = fresh(dir, '--rename', 'method:Cart.close=method:Cart.seal');
      expect(run.err).toBe('');
      expect(run.code).toBe(0);
      expect(run.out).toContain('then: bun run typecheck');
      const cart = await read(dir, 'shop/domain/cart.ts');
      expect(cart).toContain('seal(): void {\n    return undefined; // hand');
      expect(cart).not.toContain('close()');
      expect(await read(dir, 'shop/domain/cart.test.ts')).toContain('.seal()');
      expect(fresh(dir).out).toContain('nothing to generate');
    }, 60_000);

    test('an entity: imports in the other files follow, the project typechecks and a second generate changes nothing', async () => {
      const dir = await generated();
      await writeFile(
        join(dir, 'shop/application/make.ts'),
        "import { Cart } from '../domain/cart';\nexport type Made = Cart;\n",
      );
      await writeFile(
        join(dir, 'shop/shop.agentic'),
        SHOP_MONEY.replace(/\bCart\b/g, 'Basket'),
      );
      const run = fresh(dir, '--rename', 'entity:Cart=entity:Basket');
      expect(run.err).toBe('');
      expect(run.code).toBe(0);
      expect(await read(dir, 'shop/domain/cart.ts')).toContain('class Basket');
      expect(await read(dir, 'shop/application/make.ts')).toContain(
        "import { Basket } from '../domain/cart';",
      );
      expect(typeErrors(dir)).toEqual([]);
      expect(fresh(dir).out).toContain('nothing to generate');
    }, 60_000);

    test('a use case: the operator follows, and the old constants and types are gone', async () => {
      const dir = await generated();
      await writeFile(
        join(dir, 'shop/shop.agentic'),
        SHOP_MONEY.replaceAll('close_cart', 'reopen_cart'),
      );
      const run = fresh(
        dir,
        '--rename',
        'usecase:close_cart=usecase:reopen_cart',
      );
      expect(run.err).toBe('');
      expect(run.code).toBe(0);
      const uc = await read(dir, 'shop/application/close-cart.ts');
      expect(uc).toContain('class ReopenCart');
      expect(uc).not.toMatch(/closeCart|CloseCart|close_cart/);
      expect(await read(dir, 'shop/operators/cart.operator.ts')).toContain(
        'ReopenCart',
      );
      expect(typeErrors(dir)).toEqual([]);
      expect(fresh(dir).out).toContain('nothing to generate');
    }, 60_000);

    test('an event: its payload constant follows, and the project typechecks', async () => {
      const dir = await generated();
      await writeFile(
        join(dir, 'shop/shop.agentic'),
        SHOP_MONEY.replaceAll('CartClosed', 'CartSealed'),
      );
      const run = fresh(dir, '--rename', 'event:CartClosed=event:CartSealed');
      expect(run.err).toBe('');
      expect(run.code).toBe(0);
      const events = await read(dir, 'shop/domain/cart.events.ts');
      expect(events).toContain('class CartSealed');
      expect(events).toContain('cartSealedPayload');
      expect(events).not.toMatch(/CartClosed|cartClosed/);
      expect(typeErrors(dir)).toEqual([]);
      expect(fresh(dir).out).toContain('nothing to generate');
    }, 60_000);

    test('a value object: its Props interface follows, and the project typechecks', async () => {
      const dir = await generated();
      await writeFile(
        join(dir, 'shop/shop.agentic'),
        SHOP_MONEY.replace(/\bMoney\b/g, 'Cash'),
      );
      const run = fresh(dir, '--rename', 'valueobject:Money=valueobject:Cash');
      expect(run.err).toBe('');
      expect(run.code).toBe(0);
      const vo = await read(dir, 'shop/domain/money.ts');
      expect(vo).toContain('interface CashProps');
      expect(vo).toContain('class Cash');
      expect(vo).not.toContain('Money');
      expect(typeErrors(dir)).toEqual([]);
      expect(fresh(dir).out).toContain('nothing to generate');
    }, 60_000);

    test('the flag repeats: two renames in one run', async () => {
      const dir = await generated();
      await writeFile(
        join(dir, 'shop/shop.agentic'),
        SHOP_MONEY.replace(/\bCart\b/g, 'Basket').replaceAll(
          'close_cart',
          'reopen_cart',
        ),
      );
      const run = fresh(
        dir,
        '--rename',
        'entity:Cart=entity:Basket',
        '--rename',
        'usecase:close_cart=usecase:reopen_cart',
      );
      expect(run.err).toBe('');
      expect(run.code).toBe(0);
      expect(typeErrors(dir)).toEqual([]);
      expect(fresh(dir).out).toContain('nothing to generate');
    }, 60_000);

    test('an old id that is not in the code, or a pair that is not full ids, exits 2 and writes nothing', async () => {
      const dir = await generated();
      const before = await tsFiles(dir);
      for (const pair of ['entity:Nope=entity:Cart', 'Cart=Basket']) {
        const run = fresh(dir, '--rename', pair);
        expect(run.code).toBe(2);
        expect(run.err).toContain('lang.rename-invalid');
      }
      expect(await tsFiles(dir)).toEqual(before);
    }, 60_000);

    test('two pairs with the same new id exit 2 and write nothing', async () => {
      const dir = await generated();
      await writeFile(
        join(dir, 'shop/shop.agentic'),
        SHOP_MONEY.replace(/\bCart\b/g, 'Basket')
          .replace('  contains Line\n', '')
          .replace(
            'entity Line "Uma linha do carrinho." {\n  states active\n}\n\n',
            '',
          ),
      );
      const before = await tsFiles(dir);
      const run = fresh(
        dir,
        '--rename',
        'entity:Cart=entity:Basket',
        '--rename',
        'entity:Line=entity:Basket',
      );
      expect(run.code).toBe(2);
      expect(run.err).toContain('already the new id of another pair');
      expect(await tsFiles(dir)).toEqual(before);
    }, 60_000);

    describe('in process (the command functions are seen by coverage)', () => {
      test('a method rename writes, plans in the child and prints in order', async () => {
        const dir = await generated();
        await writeFile(
          join(dir, 'shop/shop.agentic'),
          SHOP_MONEY.replace('close() "Fecha', 'seal() "Fecha').replace(
            'uses Cart.close',
            'uses Cart.seal',
          ),
        );
        const io = capture();
        expect(
          await generate(dir, '--rename', 'method:Cart.close=method:Cart.seal'),
        ).toBe(0);
        expect(io.err()).toBe('');
        expect(io.out()).toContain('wrote shop/domain/cart.ts');
        expect(await read(dir, 'shop/domain/cart.ts')).toContain('seal()');
      }, 60_000);

      test('a refused second stage puts the files back and prints no wrote', async () => {
        const dir = await generated();
        await edit(
          dir,
          'shop/domain/line.ts',
          'export class Line extends AggregateRoot<string> {',
          'export class Line extends AggregateRoot<string> {\n  get total(): number {\n    return 1;\n  }\n',
        );
        await writeFile(
          join(dir, 'shop/shop.agentic'),
          SHOP_MONEY.replace(/\bCart\b/g, 'Basket')
            .replace('  contains Line\n', '')
            .replace(
              'entity Line "Uma linha do carrinho." {\n  states active\n}\n\n',
              '',
            ),
        );
        const before = await tsFiles(dir);
        const io = capture();
        expect(
          await generate(dir, '--rename', 'entity:Cart=entity:Basket'),
        ).toBe(1);
        expect(io.err()).toContain('lang.remove-implemented');
        expect(io.out()).not.toContain('wrote');
        expect(await tsFiles(dir)).toEqual(before);
      }, 60_000);

      test.each([
        ['an id that is in no module', 'entity:Nope=entity:Cart', 2],
        ['a pair that is not full ids', 'Cart=Basket', 2],
      ])(
        '%s exits 2',
        async (_, pair, code) => {
          const dir = await generated();
          const io = capture();
          expect(await generate(dir, '--rename', pair)).toBe(code);
          expect(io.err()).toContain('lang.rename-invalid');
        },
        60_000,
      );

      test('a text with an error exits 1 before any rename', async () => {
        const dir = await generated();
        await writeFile(join(dir, 'shop/shop.agentic'), 'module shop\nwat');
        const io = capture();
        expect(
          await generate(dir, '--rename', 'entity:Cart=entity:Basket'),
        ).toBe(1);
        expect(io.err()).toContain('shop.agentic:');
      }, 60_000);
    });

    test('a rename whose generate is then refused leaves every file as it was', async () => {
      const dir = await generated();
      await edit(
        dir,
        'shop/domain/line.ts',
        'export class Line extends AggregateRoot<string> {',
        'export class Line extends AggregateRoot<string> {\n  get total(): number {\n    return 1;\n  }\n',
      );
      await writeFile(
        join(dir, 'shop/shop.agentic'),
        SHOP_MONEY.replace(/\bCart\b/g, 'Basket')
          .replace('  contains Line\n', '')
          .replace(
            'entity Line "Uma linha do carrinho." {\n  states active\n}\n\n',
            '',
          ),
      );
      const before = await tsFiles(dir);
      const run = fresh(dir, '--rename', 'entity:Cart=entity:Basket');
      expect(run.code).toBe(1);
      expect(run.err).toContain('lang.remove-implemented');
      expect(run.out).not.toContain('wrote');
      expect(await tsFiles(dir)).toEqual(before);
    }, 60_000);
  });
});

describe('exitOf', () => {
  test.each([
    [0, null, 0],
    [3, null, 3],
    [null, null, 1],
    [0, 'SIGKILL', 1],
    [137, 'SIGKILL', 137],
  ])('code %p, signal %p gives %p', (code, signal, want) => {
    expect(exitOf(code, signal)).toBe(want);
  });
});

describe('restoreFiles', () => {
  test('puts every file back and reports the one it cannot, without stopping', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'restore-'));
    const ok = join(dir, 'ok.ts');
    const stuck = join(dir, 'stuck');
    await mkdir(stuck);
    await writeFile(ok, 'changed');
    try {
      const failed = await restoreFiles(
        new Map([
          [stuck, 'x'],
          [ok, 'original'],
        ]),
      );
      expect(failed).toEqual([stuck]);
      expect(await readFile(ok, 'utf8')).toBe('original');
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
