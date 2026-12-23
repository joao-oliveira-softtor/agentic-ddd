import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  mock,
  spyOn,
  test,
} from 'bun:test';
import {
  access,
  link,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rename,
  rm,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import {
  MOTIVO_PLACEHOLDER,
  archiveProposal,
  compile,
} from '@agentic-ddd/compiler';
import * as archive from './changes/archive';
import { checkSnapshot } from './snapshot';
import { SHOP_MONEY } from './lang/__fixtures__/shop';
import { main } from '../cli/main';
import { bootstrapChanges } from '../../test/helpers/bootstrap';

const ROOT = resolve(import.meta.dir, '../..');
const configPath = join(ROOT, 'agentic.config.ts');

let out: string;

// Avisos do orders antes da T6 (#83); o orders não tem relação, então nenhum aviso novo.
const ORDERS_WARNINGS: string[] = [];

async function failure(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
    return '';
  } catch (error) {
    return (error as Error).message;
  }
}

async function failureCode(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
    return '';
  } catch (error) {
    return (error as { code?: string }).code ?? '';
  }
}

beforeEach(async () => {
  out = await mkdtemp(join(tmpdir(), 'agentic-compile-'));
});

afterEach(async () => {
  await rm(out, { recursive: true, force: true });
});

describe('compile (exemplo orders)', () => {
  test('escreve skills de dev e de runtime, AGENTS.md e CLAUDE.md', async () => {
    const result = await compile({ configPath, outRoot: out, mode: 'write' });
    expect(result.errors).toEqual([]);
    expect(result.ok).toBe(true);
    expect(result.ir?.operators.map((o) => o.id)).toEqual([
      'operator:order-operator',
    ]);
    const runtime = await readFile(
      join(out, '.agentic/runtime/order-operator/SKILL.md'),
      'utf8',
    );
    expect(runtime).toContain('### `cancel_order`');
    expect(runtime).toContain('| `invariant:Order/total-nao-negativo` |');
    const dev = await readFile(
      join(out, '.agents/skills/orders-dev/SKILL.md'),
      'utf8',
    );
    expect(dev).toContain('name: orders-dev');
    expect(dev).toContain('`examples/orders/domain/order.ts:');
    expect(await readFile(join(out, 'AGENTS.md'), 'utf8')).toContain(
      '| orders | `examples/orders` |',
    );
  });

  test('é idempotente e o check passa depois de escrever', async () => {
    await bootstrapChanges(out);
    await compile({ configPath, outRoot: out, mode: 'write' });
    const first = await readFile(
      join(out, '.agents/skills/orders-dev/SKILL.md'),
      'utf8',
    );
    await compile({ configPath, outRoot: out, mode: 'write' });
    expect(
      await readFile(join(out, '.agents/skills/orders-dev/SKILL.md'), 'utf8'),
    ).toBe(first);
    const check = await compile({ configPath, outRoot: out, mode: 'check' });
    expect(check.drift).toEqual([]);
    expect(check.ok).toBe(true);
  });

  test('check acusa arquivo gerado editado à mão', async () => {
    await compile({ configPath, outRoot: out, mode: 'write' });
    const skillPath = join(out, '.agentic/runtime/order-operator/SKILL.md');
    await writeFile(
      skillPath,
      `${await readFile(skillPath, 'utf8')}\neditado\n`,
    );
    const check = await compile({ configPath, outRoot: out, mode: 'check' });
    expect(check.ok).toBe(false);
    expect(check.drift).toEqual([
      { path: '.agentic/runtime/order-operator/SKILL.md', reason: 'changed' },
    ]);
  });

  describe('CRLF checkout', () => {
    const toCrlf = async (path: string): Promise<void> => {
      const absolute = join(out, path);
      await writeFile(
        absolute,
        (await readFile(absolute, 'utf8')).replace(/\n/g, '\r\n'),
      );
    };
    const allToCrlf = async (): Promise<void> => {
      const generated = new Bun.Glob('{.agents,.agentic}/**/*').scan({
        cwd: out,
        onlyFiles: true,
        dot: true,
      });
      for await (const path of generated) await toCrlf(path);
      await toCrlf('AGENTS.md');
    };

    test('generated files, AGENTS.md and the lock converted to CRLF are not outdated', async () => {
      await bootstrapChanges(out);
      await compile({ configPath, outRoot: out, mode: 'write' });
      await allToCrlf();
      const check = await compile({ configPath, outRoot: out, mode: 'check' });
      expect(check.drift).toEqual([]);
      expect(check.ok).toBe(true);
    });

    test('a real change in the CRLF lock is still reported', async () => {
      await bootstrapChanges(out);
      await compile({ configPath, outRoot: out, mode: 'write' });
      await allToCrlf();
      const lockPath = join(out, '.agentic/domain.lock.json');
      await writeFile(lockPath, `${await readFile(lockPath, 'utf8')} \r\n`);
      const check = await compile({ configPath, outRoot: out, mode: 'check' });
      expect(check.drift).toEqual([
        { path: '.agentic/domain.lock.json', reason: 'changed' },
      ]);
    });
  });

  test('a successful write leaves no temporary file next to the lock or AGENTS.md', async () => {
    await bootstrapChanges(out);
    await compile({ configPath, outRoot: out, mode: 'write' });
    expect(
      [
        ...(await readdir(out)),
        ...(await readdir(join(out, '.agentic'))),
      ].filter((name) => name.endsWith('.tmp')),
    ).toEqual([]);
    await access(join(out, '.agentic/domain.lock.json'));
  });

  test('avisa quando CLAUDE.md existe sem @AGENTS.md', async () => {
    await writeFile(join(out, 'CLAUDE.md'), 'meu arquivo\n');
    const result = await compile({ configPath, outRoot: out, mode: 'write' });
    expect(result.warnings).toContain(
      'CLAUDE.md exists but does not contain @AGENTS.md',
    );
  });

  test('orders sem relação: warnings não ganham aviso de AggregateRoot', async () => {
    const result = await compile({ configPath, outRoot: out, mode: 'write' });
    expect(result.warnings).toEqual(ORDERS_WARNINGS);
  });

  test('sem lock e sem proposta: write segue com pendência; check falha', async () => {
    const write = await compile({ configPath, outRoot: out, mode: 'write' });
    expect(write.ok).toBe(true);
    expect(write.pending[0]!.code).toBe('compile.change-without-proposal');
    expect(write.pending[0]!.message).toContain(
      'domain change(s) without a proposal',
    );
    expect((await checkSnapshot(out)).ok).toBe(false);
    const check = await compile({ configPath, outRoot: out, mode: 'check' });
    expect(check.ok).toBe(false);
    expect(check.pending[0]!.message).toContain('--draft-change');
  });

  test('--draft-change cria a proposta; sem Motivo ela não é aplicada', async () => {
    const draft = await compile({
      configPath,
      outRoot: out,
      mode: 'write',
      draftChange: 'estado-inicial',
    });
    expect(draft.drafted).toBe('changes/0001-estado-inicial/proposal.md');
    expect(draft.pending).toEqual([
      {
        code: 'proposal.motivo-empty',
        message: 'proposal 0001: the ## Motivo section is empty',
      },
    ]);
    expect(draft.applied).toBeNull();
    expect((await checkSnapshot(out)).ok).toBe(false);
    const raw = await readFile(join(out, draft.drafted!), 'utf8');
    expect(raw).toContain('origin: code-first');
    expect(raw).toContain('    - "usecase:cancel_order"');
  });

  test('proposta com Motivo é aplicada: arquivo arquivado, lock e histórico', async () => {
    await bootstrapChanges(out);
    const archived = await readFile(
      join(out, 'changes/archive/0001-estado-inicial/proposal.md'),
      'utf8',
    );
    expect(archived).toContain('status: applied');
    expect(
      await failure(access(join(out, 'changes/0001-estado-inicial'))),
    ).toContain('ENOENT');
    const lock = JSON.parse(
      await readFile(join(out, '.agentic/domain.lock.json'), 'utf8'),
    ) as {
      changes: { id: string; path: string; summary: string }[];
    };
    expect(lock.changes.map((c) => [c.id, c.path, c.summary])).toEqual([
      [
        '0001',
        'changes/archive/0001-estado-inicial/proposal.md',
        'Estado inicial do domínio.',
      ],
    ]);
    const history = await readFile(
      join(out, '.agents/skills/orders-dev/references/history.md'),
      'utf8',
    );
    expect(history).toContain(
      '[0001](../../../../changes/archive/0001-estado-inicial/proposal.md)',
    );
    const check = await compile({ configPath, outRoot: out, mode: 'check' });
    expect(check.pending).toEqual([]);
    expect(check.drift).toEqual([]);
    expect(check.ok).toBe(true);
    const snap = await checkSnapshot(out);
    expect(snap.ok).toBe(true);
    if (snap.ok) {
      expect(snap.rules.length).toBeGreaterThan(0);
      expect(snap.rules.some((r) => r.body.includes('{{'))).toBe(false);
    }
  });

  test('o lock é gravado antes do arquivamento: falha ao arquivar não perde o lock', async () => {
    const draft = await compile({
      configPath,
      outRoot: out,
      mode: 'write',
      draftChange: 'estado-inicial',
    });
    const path = join(out, draft.drafted!);
    await writeFile(
      path,
      (await readFile(path, 'utf8')).replace(MOTIVO_PLACEHOLDER, 'Motivo.'),
    );
    // The archive step fails (a dangling link behaves differently on Windows, so it is simulated).
    const archiving = spyOn(archive, 'archiveProposal').mockRejectedValueOnce(
      new Error('EIO: archive failed'),
    );
    try {
      expect(
        await failure(compile({ configPath, outRoot: out, mode: 'write' })),
      ).toMatch(/EIO: archive failed/);
      expect(archiving).toHaveBeenCalledTimes(1);
    } finally {
      archiving.mockRestore();
    }
    const lock = JSON.parse(
      await readFile(join(out, '.agentic/domain.lock.json'), 'utf8'),
    ) as { changes: { id: string }[] };
    expect(lock.changes.map((c) => c.id)).toEqual(['0001']);
  });

  test('a rodada seguinte a uma queda entre o lock e o arquivamento termina o arquivamento', async () => {
    await bootstrapChanges(out);
    const dir = join(out, 'changes/0001-estado-inicial');
    await rename(join(out, 'changes/archive/0001-estado-inicial'), dir);
    const file = join(dir, 'proposal.md');
    await writeFile(
      file,
      (await readFile(file, 'utf8')).replace(
        'status: applied',
        'status: proposed',
      ),
    );
    const result = await compile({ configPath, outRoot: out, mode: 'write' });
    expect(result.errors).toEqual([]);
    expect(result.applied).toBe('0001');
    expect(
      await readFile(
        join(out, 'changes/archive/0001-estado-inicial/proposal.md'),
        'utf8',
      ),
    ).toContain('status: applied');
    expect(await failure(access(dir))).toContain('ENOENT');
    expect(
      (await compile({ configPath, outRoot: out, mode: 'check' })).ok,
    ).toBe(true);
  });

  test('archiveProposal aceita a proposta que já foi movida', async () => {
    const raw = '---\nstatus: proposed\n---\n# x\n';
    const proposal = { path: 'changes/0001-x/proposal.md', raw };
    const archived = 'changes/archive/0001-x/proposal.md';
    await mkdir(join(out, 'changes/0001-x'), { recursive: true });
    await writeFile(join(out, proposal.path), raw);
    const config = { outRoot: out } as never;
    await archiveProposal(config, proposal as never, archived);
    await archiveProposal(config, proposal as never, archived);
    expect(await readFile(join(out, archived), 'utf8')).toContain(
      'status: applied',
    );
  });

  test('diff só de docs atualiza o lock sem proposta', async () => {
    await bootstrapChanges(out);
    const lockPath = join(out, '.agentic/domain.lock.json');
    const lock = JSON.parse(await readFile(lockPath, 'utf8'));
    lock.ir.useCases[0].description = 'Descrição antiga.';
    await writeFile(lockPath, JSON.stringify(lock));
    const write = await compile({ configPath, outRoot: out, mode: 'write' });
    expect(write.pending).toEqual([]);
    expect(write.diff.map((i) => i.classification)).toEqual(['docs']);
    expect(
      (await compile({ configPath, outRoot: out, mode: 'check' })).ok,
    ).toBe(true);
  });

  test('the lock is replaced, not rewritten in place: a hard link keeps the old content', async () => {
    await bootstrapChanges(out);
    const lockPath = join(out, '.agentic/domain.lock.json');
    const lock = JSON.parse(await readFile(lockPath, 'utf8'));
    lock.ir.useCases[0].description = 'Old description.';
    const oldText = JSON.stringify(lock);
    await writeFile(lockPath, oldText);
    await link(lockPath, join(out, 'lock.copy.json'));

    await compile({ configPath, outRoot: out, mode: 'write' });

    expect(await readFile(lockPath, 'utf8')).not.toBe(oldText);
    expect(await readFile(join(out, 'lock.copy.json'), 'utf8')).toBe(oldText);
  });

  test('mudança de domínio sem proposta remove o snapshot existente', async () => {
    await bootstrapChanges(out);
    expect((await checkSnapshot(out)).ok).toBe(true);
    const lockPath = join(out, '.agentic/domain.lock.json');
    const lock = JSON.parse(await readFile(lockPath, 'utf8'));
    lock.ir.useCases.shift(); // o código passa a ter um use-case a mais que o lock
    await writeFile(lockPath, JSON.stringify(lock));
    const write = await compile({ configPath, outRoot: out, mode: 'write' });
    expect(write.pending.length).toBeGreaterThan(0);
    expect((await checkSnapshot(out)).ok).toBe(false);
    expect(
      await failure(access(join(out, '.agentic/mcp/snapshot.json'))),
    ).toContain('ENOENT');
  });

  test('proposta arquivada editada à mão quebra o write e o check', async () => {
    await bootstrapChanges(out);
    const path = join(out, 'changes/archive/0001-estado-inicial/proposal.md');
    await writeFile(path, `${await readFile(path, 'utf8')}\nEditado.\n`);
    for (const mode of ['write', 'check'] as const) {
      const result = await compile({ configPath, outRoot: out, mode });
      expect(result.ok).toBe(false);
      expect(result.errors[0]!.code).toBe('proposal.applied-edited');
    }
  });

  test('--draft-change sem mudança ou com proposta aberta é recusado', async () => {
    await bootstrapChanges(out);
    expect(
      await failureCode(
        compile({
          configPath,
          outRoot: out,
          mode: 'write',
          draftChange: 'nada',
        }),
      ),
    ).toBe('proposal.draft-no-change');
    const otherOut = await mkdtemp(join(tmpdir(), 'agentic-compile-'));
    try {
      await compile({
        configPath,
        outRoot: otherOut,
        mode: 'write',
        draftChange: 'a',
      });
      expect(
        await failureCode(
          compile({
            configPath,
            outRoot: otherOut,
            mode: 'write',
            draftChange: 'b',
          }),
        ),
      ).toBe('proposal.open-exists');
    } finally {
      await rm(otherOut, { recursive: true, force: true });
    }
    expect(
      await failureCode(
        compile({
          configPath,
          outRoot: out,
          mode: 'write',
          draftChange: 'Slug Ruim',
        }),
      ),
    ).toBe('proposal.slug-invalid');
  });

  test('isola o registry entre configurações no mesmo processo', () => {
    const longConfig = join(
      ROOT,
      'test/fixtures/long-description/agentic.config.ts',
    );
    // subprocesso: a fixture long-description nunca é importada no processo de teste
    const script = `
      import { compile } from '@agentic-ddd/compiler';
      const first = await compile({
        configPath: ${JSON.stringify(longConfig)},
        outRoot: ${JSON.stringify(join(out, 'first'))},
        mode: 'check',
      });
      const second = await compile({
        configPath: ${JSON.stringify(configPath)},
        outRoot: ${JSON.stringify(join(out, 'second'))},
        mode: 'check',
      });
      console.log(JSON.stringify({
        first: first.ir?.operators.map((o) => o.id) ?? [],
        second: second.errors.map((e) => e.code),
        operators: second.ir?.operators.map((o) => o.id) ?? [],
      }));
    `;
    const proc = Bun.spawnSync(['bun', '-e', script], {
      cwd: ROOT,
      stdout: 'pipe',
      stderr: 'pipe',
    });
    expect(proc.stderr.toString()).toBe('');
    const result = JSON.parse(proc.stdout.toString()) as {
      first: string[];
      second: string[];
      operators: string[];
    };
    expect(result.first).toEqual(['operator:long-operator']);
    expect(result.second).not.toContain('ir.outside-modules');
    expect(result.operators).toEqual(['operator:order-operator']);
  });
});

describe('compile (regras do time)', () => {
  let proj: string;
  let rulesDir: string;
  const cfg = () => join(proj, 'agentic.config.ts');
  const run = (mode: 'write' | 'check') =>
    compile({ configPath: cfg(), outRoot: out, mode });

  beforeEach(async () => {
    await mkdir(join(ROOT, '.tmp'), { recursive: true });
    proj = await mkdtemp(join(ROOT, '.tmp', 'rules-'));
    rulesDir = join(proj, 'rules');
    await mkdir(rulesDir);
    await writeFile(
      cfg(),
      `import { defineConfig } from '@agentic-ddd/compiler';
export default defineConfig({
  root: '../..',
  modules: [{ name: 'orders', path: 'examples/orders' }],
  rules: { dir: '.tmp/${basename(proj)}/rules' },
});
`,
    );
    await writeFile(join(rulesDir, 'x.md'), '- Regra X.\n');
    await writeFile(
      join(rulesDir, 'y.md'),
      "---\npaths: ['examples/orders/domain/**']\n---\n- Regra Y.\n",
    );
  });

  afterEach(async () => {
    await rm(proj, { recursive: true, force: true });
  });

  test('é idempotente e o check reprova regra editada (com ou sem paths)', async () => {
    await bootstrapChanges(out);
    expect((await run('write')).ok).toBe(true);
    const agents = await readFile(join(out, 'AGENTS.md'), 'utf8');
    expect(agents).toContain('- Regra X.');
    expect(agents).toContain('### Rules by path');
    expect((await run('check')).ok).toBe(true);
    await writeFile(
      join(rulesDir, 'y.md'),
      "---\npaths: ['examples/orders/domain/**']\n---\n- Regra Y editada.\n",
    );
    expect((await run('check')).ok).toBe(false);
    await run('write');
    expect((await run('check')).ok).toBe(true);
    await writeFile(join(rulesDir, 'x.md'), '- Regra X editada.\n');
    expect((await run('check')).ok).toBe(false);
  });

  test('regra inválida falha o compile com source = arquivo da regra', async () => {
    await writeFile(join(rulesDir, 'x.md'), '# título proibido\n');
    const result = await run('write');
    expect(result.ok).toBe(false);
    expect(result.errors[0]!.source).toBe(`.tmp/${basename(proj)}/rules/x.md`);
  });

  test('regra inválida com --draft-change não grava rascunho', async () => {
    await writeFile(join(rulesDir, 'x.md'), '# título proibido\n');
    const result = await compile({
      configPath: cfg(),
      outRoot: out,
      mode: 'write',
      draftChange: 'com-regra-invalida',
    });
    expect(result.ok).toBe(false);
    expect(result.drafted).toBeNull();
    const changes = await readdir(join(out, 'changes')).catch(() => []);
    expect(changes.some((d) => d.endsWith('com-regra-invalida'))).toBe(false);
  });
});

describe('compile (lang.drift)', () => {
  let dir: string;
  const cfg = () => join(dir, 'agentic.config.ts');
  // A child process: the edited files are imported again (this process caches modules).
  const cli = (...flags: string[]) => {
    const r = Bun.spawnSync(
      [
        'bun',
        join(ROOT, 'src/cli/main.ts'),
        'compile',
        '--config',
        cfg(),
        ...flags,
      ],
      { cwd: ROOT },
    );
    return {
      code: r.exitCode,
      text: r.stdout.toString() + r.stderr.toString(),
    };
  };
  const check = () => cli('--check');
  const edits = new Map<string, string>();
  const edit = async (file: string, change: (s: string) => string) => {
    const path = join(dir, file);
    const before = await readFile(path, 'utf8');
    if (!edits.has(path)) edits.set(path, before);
    await writeFile(path, change(before));
  };

  beforeAll(async () => {
    await mkdir(join(ROOT, '.tmp'), { recursive: true });
    dir = await mkdtemp(join(ROOT, '.tmp', 'drift-'));
    await mkdir(join(dir, 'shop'));
    await writeFile(join(dir, 'shop/shop.agentic'), SHOP_MONEY);
    await writeFile(
      cfg(),
      `import { defineConfig } from '@agentic-ddd/compiler';
export default defineConfig({ modules: [{ name: 'shop', path: 'shop', text: 'shop.agentic' }] });
`,
    );
    spyOn(console, 'log').mockImplementation(() => {});
    try {
      expect(await main(['generate', '--config', cfg()])).toBe(0);
      const draft = await compile({
        configPath: cfg(),
        mode: 'write',
        draftChange: 'shop-from-text',
      });
      const proposal = join(dir, draft.drafted!);
      await writeFile(
        proposal,
        (await readFile(proposal, 'utf8')).replace(
          MOTIVO_PLACEHOLDER,
          'Motivo.',
        ),
      );
      expect((await compile({ configPath: cfg(), mode: 'write' })).ok).toBe(
        true,
      );
    } finally {
      mock.restore();
    }
  }, 60_000);

  afterEach(async () => {
    for (const [path, content] of edits) await writeFile(path, content);
    edits.clear();
  });

  afterAll(() => rm(dir, { recursive: true, force: true }));

  test('code that equals its text passes', async () => {
    expect(check().code).toBe(0);
  });

  test('a description edited by hand in the code fails with lang.drift and the item', async () => {
    await edit('shop/application/close-cart.ts', (s) =>
      s.replace(
        "description: 'Fecha um carrinho.'",
        "description: 'Fecha o carrinho.'",
      ),
    );
    const r = check();
    expect(r.code).toBe(1);
    expect(r.text).toContain('[lang.drift]');
    expect(r.text).toContain('modified usecase:close_cart');
    expect(r.text).toContain('run `bun run agentic generate`');
  });

  test('the gate runs in write mode too and writes nothing', async () => {
    await edit('shop/application/close-cart.ts', (s) =>
      s.replace('.min(1)', ''),
    );
    const r = cli();
    expect(r.code).toBe(1);
    expect(r.text).toContain('modified usecase:close_cart');
    expect(r.text).not.toContain('file(s) updated');
  });

  test('a constraint removed by hand (.min(1)) fails', async () => {
    await edit('shop/application/close-cart.ts', (s) =>
      s.replace('.min(1)', ''),
    );
    const r = check();
    expect(r.code).toBe(1);
    expect(r.text).toContain('[lang.drift]');
  });

  test('code ahead of the text (a use case only in the code) fails naming its id', async () => {
    const source = await readFile(
      join(dir, 'shop/application/close-cart.ts'),
      'utf8',
    );
    await writeFile(
      join(dir, 'shop/application/open-cart.ts'),
      source
        .replaceAll('close_cart', 'open_cart')
        .replaceAll('CloseCart', 'OpenCart')
        .replaceAll('closeCart', 'openCart'),
    );
    try {
      const r = check();
      expect(r.code).toBe(1);
      expect(r.text).toContain('[lang.drift]');
      expect(r.text).toContain('usecase:open_cart');
      expect(r.text).toContain('run `bun run agentic generate`');
    } finally {
      await rm(join(dir, 'shop/application/open-cart.ts'));
    }
  });

  test('a value field and a method parameter that differ from the text fail by name, though no hash moves', async () => {
    await edit('shop/shop.agentic', (s) =>
      s.replace('open(id: string)', 'open(id: string, owner: string)'),
    );
    await edit('shop/domain/money.ts', (s) =>
      s.replace('readonly note?: string', 'readonly remark?: string'),
    );
    const r = check();
    expect(r.code).toBe(1);
    expect(r.text).toContain('[lang.drift]');
    expect(r.text).toContain('modified valueobject:Money fields\n');
    expect(r.text).toContain('modified method:Cart.open parameters\n');
    expect(r.text).not.toContain('Cart.close');
    expect(r.text).toContain('run `bun run agentic generate`');
  });

  // Same line numbers: the lock records them, so a shifted line is a lock drift, not a lang one.
  test('a method body, formatting and a new import are not drift', async () => {
    await edit(
      'shop/domain/cart.ts',
      (s) =>
        s
          .replace('return notImplemented();', 'return;')
          .replace(
            'import { Line }',
            "import { randomUUID } from 'node:crypto'; import { Line }",
          ) + '\n\n\n// a comment\nvoid randomUUID;\n',
    );
    const r = check();
    expect(r.text).not.toContain('lang.drift');
    expect(r.code).toBe(0);
  });

  test('a text error is a compile error with the file, line and lang code', async () => {
    await edit('shop/shop.agentic', () => 'module shop\nwat');
    const r = check();
    expect(r.code).toBe(1);
    expect(r.text).toContain('shop/shop.agentic:2:1');
    expect(r.text).toContain('[lang.syntax]');
  });

  test('a text of another module fails with lang.module-mismatch', async () => {
    await edit('shop/shop.agentic', (s) =>
      s.replace('module shop', 'module loja'),
    );
    expect(check().text).toContain('[lang.module-mismatch]');
  });

  test('a module without text is not compared', async () => {
    await edit('shop/shop.agentic', (s) =>
      s.replace('"Fecha um carrinho."', '"Outra."'),
    );
    await edit('agentic.config.ts', (s) =>
      s.replace(", text: 'shop.agentic'", ''),
    );
    cli(); // the AGENTS.md block differs without a text module: regenerate it first
    const r = check();
    expect(r.text).not.toContain('lang.');
    expect(r.code).toBe(0);
  });

  // Last: write mode rewrites the lock and the generated files of the project.
  test('lines inserted at the top of a file move the source lines: write mode exits 0 without lang.drift', async () => {
    await edit('shop/domain/cart.ts', (s) => `\n\n\n\n// a comment\n${s}`);
    const r = cli();
    expect(r.text).not.toContain('lang.drift');
    expect(r.code).toBe(0);
  });
});
