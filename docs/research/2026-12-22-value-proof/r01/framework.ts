/**
 * What the framework says today of the same invented order. Payment becomes a state, because a condition
 * of a transition can only name states. Runs the real `generate` and the real analysis on a temporary project.
 */
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { analyzeProject } from '../../../../src/compiler/compile';
import type { IR } from '../../../../src/contracts/ir';

const ROOT = resolve(import.meta.dir, '../../../..');

const text = (states: string, cancelRules: string) => `module demo

entity Order "An order of a client." {
  states ${states}

  static open(): Order "Opens a pending order." {}

  pay() "Pays a pending order." {
    pending -> paid
  }

  confirm() "Confirms a paid order." {
    paid -> confirmed
    rule only-paid "An order is only confirmed after it is paid."
      example given "a pending order" when "it is confirmed" then "it is refused"
  }

  cancel() "Cancels an order that is not confirmed." {
    pending | paid -> cancelled${cancelRules}
  }
}
`;

/** States no transition leads to. Only the first state of an order can be one of them. */
const withNoWayIn = (ir: IR) =>
  ir.entities.flatMap((e) =>
    e.states
      .filter((s) => !e.methods.some((m) => m.transition?.to === s))
      .map((s) => `${e.name}.${s}`),
  );

async function analyze(source: string) {
  await mkdir(join(ROOT, '.tmp'), { recursive: true });
  const dir = await mkdtemp(join(ROOT, '.tmp', 'r01-'));
  try {
    const config = join(dir, 'agentic.config.ts');
    await mkdir(join(dir, 'demo'));
    await writeFile(join(dir, 'demo/demo.agentic'), source);
    await writeFile(
      config,
      `import { defineConfig } from '@agentic-ddd/compiler';
export default defineConfig({ modules: [{ name: 'demo', path: 'demo', text: 'demo.agentic' }] });
`,
    );
    const generate = Bun.spawnSync(
      ['bun', 'src/cli/main.ts', 'generate', '--config', config],
      { cwd: ROOT, stdout: 'pipe', stderr: 'pipe' },
    );
    if (generate.exitCode !== 0) throw Error(String(generate.stderr));
    return await analyzeProject({ configPath: config });
  } finally {
    await rm(dir, { recursive: true });
  }
}

const cases = {
  'the order as it is': text('pending | paid | confirmed | cancelled', ''),
  'a state nothing leads to': text(
    'pending | paid | confirmed | cancelled | shipped',
    '',
  ),
  'two rules that contradict each other': text(
    'pending | paid | confirmed | cancelled',
    `
    rule any-time "The client can cancel at any time."
      example given "a confirmed order" when "it is cancelled" then "it is cancelled"
    rule not-after "After it is confirmed, an order is not cancelled."
      example given "a confirmed order" when "it is cancelled" then "it is refused"`,
  ),
};
let unexpected = 0;
for (const [name, source] of Object.entries(cases)) {
  const { ir, errors } = await analyze(source);
  if (errors.length) unexpected++;
  console.log(
    `${name}: ${errors.length} errors; states with no way in: ${withNoWayIn(ir).join(', ')}`,
  );
}
const { ir } = await analyzeProject({
  configPath: join(ROOT, 'agentic.config.ts'),
});
console.log(
  `examples/orders: states with no way in: ${withNoWayIn(ir).join(', ')}`,
);
process.exit(unexpected ? 1 : 0);
