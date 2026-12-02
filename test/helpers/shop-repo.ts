import { mkdir, mkdtemp, readdir, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { analyzeProject, compile } from '../../src/compiler/compile';
import { DEFAULT_CONVENTIONS } from '../../src/compiler/conventions';
import { baseDelta } from '../../src/compiler/delta/additions-fixture';
import { renderDelta } from '../../src/compiler/delta/render';
import { serializeLock } from '../../src/compiler/lock';

const ROOT = resolve(import.meta.dir, '../..');

export function git(cwd: string, ...args: string[]): string {
  const run = Bun.spawnSync(
    [
      'git',
      '-c',
      'user.name=Test',
      '-c',
      'user.email=test@example.com',
      '-c',
      'commit.gpgsign=false',
      '-c',
      'core.autocrlf=false',
      ...args,
    ],
    {
      cwd,
      stdout: 'pipe',
      stderr: 'pipe',
      // A fixed date makes the base commit id, and so the bundle hash, the same on every run.
      env: {
        ...process.env,
        GIT_AUTHOR_DATE: '2026-01-01T00:00:00Z',
        GIT_COMMITTER_DATE: '2026-01-01T00:00:00Z',
      },
    },
  );
  if (run.exitCode !== 0) throw new Error(run.stderr.toString());
  return run.stdout.toString().trim();
}

/** A committed, compiled `shop` project under `<repo>/.tmp` (so the repo `node_modules` resolves). */
export async function shopRepo(
  mutateAfterCompile?: (root: string) => Promise<void>,
  prefix = 'mcp-shop-',
  /** The module declares this business-language text (`shop.agentic`) as its source. */
  text?: string,
): Promise<{ root: string; ref: string; work: string }> {
  await mkdir(join(ROOT, '.tmp'), { recursive: true });
  const root = await mkdtemp(join(ROOT, '.tmp', prefix));
  const rendered = renderDelta(baseDelta(), {
    conventions: DEFAULT_CONVENTIONS,
    existingFiles: [],
  });
  if (!rendered.ok) throw new Error(JSON.stringify(rendered.errors));
  for (const f of rendered.files) {
    const target = join(root, 'src/shop', f.path);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, f.content);
  }
  // No absolute `extends`: the committed tree, and so the bundle hash, must not depend on the checkout
  // path. The fixture sits at `<repo>/.tmp/<dir>` and its candidate worktree at `<repo>/.tmp/<dir>/.tmp/<dir>`,
  // so each alias lists the relative path from both depths.
  const alias = (src: string) => [`../../${src}`, `../../../../${src}`];
  await writeFile(
    join(root, 'tsconfig.json'),
    JSON.stringify({
      compilerOptions: {
        experimentalDecorators: true,
        emitDecoratorMetadata: true,
        paths: Object.fromEntries(
          ['core', 'decorators', 'compiler', 'testing', 'runtime'].map((m) => [
            `@agentic-ddd/${m}`,
            alias(`src/${m}/index.ts`),
          ]),
        ),
      },
    }),
  );
  const configPath = join(root, 'agentic.config.ts');
  if (text !== undefined)
    await writeFile(join(root, 'src/shop/shop.agentic'), text);
  await writeFile(
    configPath,
    `import { defineConfig } from '@agentic-ddd/compiler';
export default defineConfig({ mirrors: [], modules: [{ name: 'shop', path: 'src/shop'${text === undefined ? '' : ", text: 'shop.agentic'"} }] });
`,
  );
  const { ir } = await analyzeProject({ configPath });
  await mkdir(join(root, '.agentic'), { recursive: true });
  await writeFile(
    join(root, '.agentic/domain.lock.json'),
    serializeLock({ lockVersion: 1, ir, changes: [] }),
  );
  const first = await compile({ configPath, mode: 'write' });
  if (!first.ok) throw new Error(JSON.stringify(first.errors));
  await mutateAfterCompile?.(root);
  git(root, 'init', '-q');
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '-m', 'base');
  return {
    root,
    ref: git(root, 'rev-parse', 'HEAD'),
    work: join(root, '.tmp'),
  };
}

/** A valid `proposal.md` for the shop change; `id` must be the number the bundle assigns. */
export const shopProposal = (id = '0001', slug = 'refund-order') => ({
  slug,
  markdown: [
    '---',
    `id: "${id}"`,
    'title: Refund a paid order',
    'status: proposed',
    'origin: proposal-first',
    'delta:',
    '  added: []',
    '  modified: []',
    '  removed: []',
    'acceptance: []',
    '---',
    '',
    '## Motivo',
    '',
    'Customers ask for refunds.',
    '',
  ].join('\n'),
});

/** What a call must leave as it found it: registered worktrees and the bundle temp dirs. */
export async function leftovers(repo: { root: string; work: string }) {
  return {
    dirs: (await readdir(repo.work).catch(() => [])).filter((n) =>
      n.startsWith('bundle-'),
    ),
    worktrees: git(repo.root, 'worktree', 'list', '--porcelain')
      .split('\n')
      .filter((l) => l.startsWith('worktree ')).length,
  };
}

// Business-language texts for propose_change (phase 6 appendix C). SETTLE cites the base (Order.pay, OrderPaid).
export const REFUND_TEXT = `module shop

entity Refund "A refund." {
  states requested | done
  static request(orderId: string): Refund "Requests a refund."
  complete() "Completes the refund." {
    requested -> done
    emits RefundCompleted
  }
}

event RefundCompleted of Refund "Refund completed." {
  refundId: string
}

usecase complete_refund "Completes a refund." {
  when "When the payment provider confirms."
  uses Refund.complete
  emits RefundCompleted
}
`;

/** The business-language text of what `shopRepo` writes (Order, OrderPaid, pay_order): no drift against its code. */
export const SHOP_TEXT = `module shop

entity Order "An order." {
  states open | paid
  pay() "Pays the order." {
    open -> paid
    emits OrderPaid
  }
}

event OrderPaid of Order "Paid." {
}

usecase pay_order "Pays an order." {
  when "When paying."
  uses Order.pay
  emits OrderPaid
}
`;

export const SETTLE_TEXT = (uses = 'Order.pay') => `module shop

usecase settle_order "Settles a paid order." {
  when "When the payment clears."
  uses ${uses}
  emits OrderPaid
}
`;

export const REFUND_PT = `módulo shop

entidade Reembolso "Um reembolso." {
  estados pedido | feito
  estático pedir(pedidoId: texto): Reembolso "Pede um reembolso."
  concluir() "Conclui o reembolso." {
    pedido -> feito
    emite ReembolsoConcluido
  }
}

evento ReembolsoConcluido de Reembolso "Reembolso concluído." {
  reembolsoId: texto
}

caso-de-uso concluir_reembolso "Conclui um reembolso." {
  quando "Quando o provedor de pagamento confirma."
  usa Reembolso.concluir
  emite ReembolsoConcluido
}
`;

export const ERRO_PT = `módulo shop

entidade Reembolso "x." {
  estados a | b
}

evento Feito de Fantasma "f." {
  id: texto
}
`;

export const COLISAO_PT = `módulo shop

entidade Order "x." {
  estados a | b
}
`;

export const ERRORS_15 =
  'module shop\n\n' +
  Array.from(
    { length: 15 },
    (_, i) => `event Gone${i} of Ghost "g." {\n  id: text\n}\n`,
  ).join('\n');
