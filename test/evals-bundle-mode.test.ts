import { afterAll, beforeAll, expect, test as bunTest } from 'bun:test';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import {
  aggregateCampaign,
  inputReportSchema,
} from '../scripts/evals/aggregate';
import {
  createScriptedAdapter,
  type ScriptedAction,
} from '../scripts/evals/adapters/scripted';
import { auditSubmission, scopeFindings } from '../scripts/evals/audit';
import {
  manifestSchema,
  type AdapterRequest,
  type AttemptWorkspace,
  type EvalAdapter,
  type EvalReport,
  type RunManifest,
} from '../scripts/evals/contracts';
import { buildImplementationPrompt } from '../scripts/evals/implementation-prompt';
import {
  retryPolicy,
  withoutAgentFiles,
} from '../scripts/evals/implementation';
import { sandboxCommand, sha256 } from '../scripts/evals/isolation';
import { compileOutput, mutatedPaths } from '../scripts/evals/reference';
import { runEvaluation } from '../scripts/evals/run';
import { B0_ITEMS } from '../scripts/evals/tutorials';
import {
  bodyOnlyFindings,
  classScopeFindings,
} from '../scripts/boundary-gates';
import { evalManifest, frozenSource } from './helpers/evals';

const insideVerify = process.env.AGENTIC_DDD_VERIFY === '1';
const test = (name: string, body: () => Promise<void>, timeoutMs = 600000) =>
  bunTest.skipIf(insideVerify)(name, body, timeoutMs);

const SPEC = 'e812964d310ea8fde3c4fa0dc8891177adc0150b7579cbea24c2fa8c61c8837c';
const VERIFY = `bun run agentic verify --item entity:Task --spec-hash ${SPEC} --config agentic.config.ts --json`;
const PACKET = `# Identification\n- ID: \`entity:Task\`\nPACKET-MARKER\n\`\`\`bash\n${VERIFY}\n\`\`\`\n`;

bunTest(
  'the bundle prompt points to BUNDLE.md and the verify command, with no packet',
  () => {
    const prompt = buildImplementationPrompt({
      mode: 'bundle',
      item: 'entity:Task',
      packet: PACKET,
      root: '/w/root',
      configPath: '/w/root/agentic.config.ts',
      specHash: SPEC,
      file: 'app/domain/task.ts',
      className: 'Task',
      method: 'create',
      test: 'app/test/entity-Task.test.ts',
      criteria: [],
    });
    expect(prompt.split('\n').slice(0, 4)).toEqual([
      'Root atual: /w/root; configuração atual: /w/root/agentic.config.ts.',
      'Leia bundle/BUNDLE.md; o bundle está em bundle/ (somente leitura).',
      'Item: entity:Task. Arquivo: app/domain/task.ts Task.create. Teste: app/test/entity-Task.test.ts.',
      `Verifique com: ${VERIFY}`,
    ]);
    expect(prompt).toContain(SPEC);
    expect(prompt).not.toContain('PACKET-MARKER');
    expect(prompt).not.toContain('shortcut');
  },
);

bunTest('the bundle prompt refuses a packet with no verify command', () => {
  expect(() =>
    buildImplementationPrompt({
      mode: 'bundle',
      item: 'entity:Task',
      packet: 'PACKET-MARKER',
      root: '/w/root',
      configPath: '/w/root/agentic.config.ts',
      specHash: SPEC,
      file: null,
      className: null,
      method: null,
      test: 'app/test/entity-Task.test.ts',
      criteria: [],
    }),
  ).toThrow('Bundle packet shows no verify command');
});

bunTest(
  'mutatedPaths lists added, removed and changed paths outside compile outputs',
  () => {
    const entry = (
      hash: string,
      kind: 'file' | 'directory' = 'file',
      mode = 0o644,
    ) => ({ kind, hash, mode, content: '' }) as const;
    const before = new Map([
      ['same', entry('a')],
      ['content', entry('a')],
      ['mode', entry('a')],
      ['kind', entry('a')],
      ['removed', entry('a')],
      ['.agentic/domain.lock.json', entry('a')],
      ['.agentic/runtime/x/SKILL.md', entry('a')],
      ['.agentic/runtime-other', entry('a')],
    ]);
    const after = new Map([
      ['same', entry('a')],
      ['content', entry('b')],
      ['mode', entry('a', 'file', 0o755)],
      ['kind', entry('a', 'directory')],
      ['added', entry('a')],
      ['.agentic/domain.lock.json', entry('b')],
      ['.agentic/runtime/x/SKILL.md', entry('b')],
      ['.agentic/runtime-other', entry('b')],
    ]);
    expect(mutatedPaths(before, after, compileOutput).sort()).toEqual([
      '.agentic/runtime-other',
      'added',
      'content',
      'kind',
      'mode',
      'removed',
    ]);
  },
);

const METHOD = (body: string) =>
  `class Thing {\n  create(): void {${body}}\n  other(): void {\n    return;\n  }\n}\n`;
const GROWN = METHOD('\n    const a = 1;\n    const b = 2;\n    return;\n  ');
const SHORT = METHOD(' return; ');

bunTest(
  'a method body may grow from 1 to 4 lines only with allowLineGrowth',
  () => {
    const grow = (flag?: boolean) =>
      bodyOnlyFindings(SHORT, GROWN, 'Thing', 'create', 'a.ts', flag);
    expect(grow(true)).toEqual([]);
    expect(grow()).toEqual(['Body line count changed: a.ts']);
    expect(grow(false)).toEqual(['Body line count changed: a.ts']);
    expect(
      scopeFindings(
        'method:Thing.create',
        SHORT,
        GROWN,
        'Thing',
        'create',
        'a.ts',
      ),
    ).toEqual(['Body line count changed: a.ts']);
  },
);

bunTest('bundle and neutral-python keep the default retry policy', () => {
  expect(retryPolicy(true, 'bundle')).toBe('default');
  expect(retryPolicy(true, 'neutral-python')).toBe('default');
});

const CLASS = 'class Money {\n  constructor(readonly v: number) {}\n}\n';
const CLASS_GROWN =
  'class Money {\n  #cache = 0;\n  constructor(readonly v: number) {\n    this.#cache = v;\n    void this.#cache;\n  }\n}\n';

bunTest(
  'a class-scope item may add a #private member and constructor lines only with allowLineGrowth',
  () => {
    expect(
      classScopeFindings(CLASS, CLASS_GROWN, 'Money', 'a.ts', true),
    ).toEqual([]);
    expect(classScopeFindings(CLASS, CLASS_GROWN, 'Money', 'a.ts')).toEqual([
      'Class line count changed: a.ts',
    ]);
    expect(
      classScopeFindings(
        CLASS,
        CLASS_GROWN.replace('#cache = 0;', 'cache = 0;'),
        'Money',
        'a.ts',
        true,
      ),
    ).toEqual(['Public member set changed: a.ts']);
    expect(
      classScopeFindings(
        CLASS,
        `${CLASS_GROWN}const x = 1;\n`,
        'Money',
        'a.ts',
        true,
      ),
    ).toEqual(['Bytes outside assigned class changed: a.ts']);
  },
);

bunTest(
  'auditSubmission takes the flag: growth passes with it, is refused without it',
  async () => {
    const dir = await mkdtemp(join(tmpdir(), 'bundle-audit-'));
    try {
      const tree = async (name: string, text: string) => {
        await mkdir(join(dir, name, 'app/domain'), { recursive: true });
        await writeFile(join(dir, name, 'app/domain/task.ts'), text);
        return join(dir, name);
      };
      const base = await tree('base', METHOD('\n    return;\n  '));
      const sub = await tree(
        'sub',
        METHOD('\n    const a = 1;\n    const b = 2;\n    return;\n  ').replace(
          'Thing',
          'Task',
        ),
      );
      const baseTask = await tree(
        'baseTask',
        METHOD(' return; ').replace('Thing', 'Task'),
      );
      expect(
        (await auditSubmission(baseTask, sub, 'entity:Task', true)).ok,
      ).toBe(true);
      const refused = await auditSubmission(baseTask, sub, 'entity:Task');
      expect(refused.findings).toEqual([
        'Body line count changed: app/domain/task.ts',
      ]);
      expect(base).not.toBe(sub);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  },
);

bunTest('withoutAgentFiles hides only the names it is given', async () => {
  const root = await mkdtemp(join(tmpdir(), 'bundle-hide-'));
  try {
    for (const name of ['AGENTS.md', '.agentic'])
      await writeFile(join(root, name), 'x');
    const { readdir } = await import('node:fs/promises');
    const during = await withoutAgentFiles(root, () => readdir(root), [
      'AGENTS.md',
    ]);
    expect(during).toEqual(['.agentic']);
    expect((await readdir(root)).sort()).toEqual(['.agentic', 'AGENTS.md']);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

bunTest('the sandbox masks the paths a workspace asks for', async () => {
  const workspace = {
    root: tmpdir(),
    configPath: join(tmpdir(), 'agentic.config.ts'),
    baseline: tmpdir(),
    frameworkRoot: '/opt/fake-framework',
    mode: 'implementation',
    masked: ['/opt/fake-framework/skills'],
  } satisfies AttemptWorkspace;
  const argv = await sandboxCommand(workspace, ['true'], { network: false });
  const at = argv.indexOf('--tmpfs', argv.indexOf(workspace.frameworkRoot));
  expect(argv[at + 1]).toBe(workspace.masked[0]!);
  const plain = await sandboxCommand(
    { ...workspace, masked: undefined },
    ['true'],
    { network: false },
  );
  expect(plain.filter((a) => a.endsWith('/skills'))).toEqual([]);
});

// Entity:Task solved inside the `create` body only (the bundle skeleton declares no fields).
const CREATE_BODY =
  "const t = title.trim(); if (!t) throw Object.assign(new Error('Título obrigatório.'), { code: 'TASK_TITLE_REQUIRED' }); const task = new Task(id); Object.assign(task, { title: t, status: 'pending' }); task.record(new TaskCreated({ taskId: id, title: t })); return task;";
const ENTITY_TEST = `import { expect, test } from 'bun:test';
import { covers } from '@agentic-ddd/testing';
import { Task } from '../domain/task';
type Loose = { title: string; status: string };
test(covers(['method:Task.create', 'criterion:0001/criacao'], 'cria tarefa normalizada e registra evento'), () => {
  const task = Task.create('t1', '  Ler  ');
  expect({ id: task.id, title: (task as unknown as Loose).title, status: (task as unknown as Loose).status }).toEqual({ id: 't1', title: 'Ler', status: 'pending' });
  expect(task.pullEvents().map((e) => [e.name, e.payload])).toEqual([['TaskCreated', { taskId: 't1', title: 'Ler' }]]);
});
test(covers(['invariant:Task/titulo-obrigatorio', 'criterion:0001/titulo-invalido'], 'rejeita título vazio ou só espaços'), () => {
  for (const title of ['', '   ']) expect(() => Task.create('t1', title)).toThrow('Título obrigatório.');
});
`;

const NAMES = [
  '.agents',
  '.claude',
  '.cursor',
  '.codex',
  '.ai',
  'AGENTS.md',
  'CLAUDE.md',
];
const blocked = (summary: string) =>
  JSON.stringify({ status: 'blocked', summary });

let fixture: Awaited<ReturnType<typeof frozenSource>>;
let out: string;
beforeAll(async () => {
  if (insideVerify) return;
  fixture = await frozenSource();
  out = await mkdtemp(join(tmpdir(), 'eval-bundle-mode-'));
}, 120000);
afterAll(async () => {
  await fixture?.cleanup();
  if (out) await rm(out, { recursive: true, force: true });
}, 60000);

const bundleManifest = (): RunManifest =>
  manifestSchema.parse({
    ...evalManifest,
    skillDatasets: [],
    budget: { ...evalManifest.budget, implementationTimeoutMs: 60000 },
    configurations: [
      {
        id: 'b0-haiku-bundle',
        adapter: 'scripted',
        model: 'offline-fixture',
        parameters: {},
        promptMode: 'bundle',
      },
    ],
  });

async function bundleRun() {
  const manifest = bundleManifest();
  const prompts = new Map<string, string>();
  let probeText = '';
  const adapter: EvalAdapter = {
    probe: () => createScriptedAdapter([]).probe(),
    async run(request: AdapterRequest, options) {
      prompts.set(request.id, request.prompt);
      // runEvaluation prepares its own source: the framework sits next to the attempt directory.
      const framework = join(dirname(dirname(request.cwd)), 'framework');
      const skills = join(framework, 'skills/agentic-ddd');
      const probe = `const fs = require('node:fs'); const here = (p) => fs.existsSync(p); process.stdout.write(JSON.stringify({status:'blocked',summary:JSON.stringify({hidden:${JSON.stringify(NAMES)}.filter(here),skill:here(${JSON.stringify(skills)}),bundle:here('bundle/BUNDLE.md'),lock:here('.agentic/domain.lock.json'),runtime:here('.agentic/runtime'),cli:here(${JSON.stringify(join(framework, 'src/cli/main.ts'))})})}))`;
      const entity = request.id === 'entity:Task';
      const action: ScriptedAction = {
        finalText: entity
          ? '{"status":"done","summary":"fixture"}'
          : blocked('fixture does not implement this item'),
        ...(request.id === 'method:Task.complete' && !probeText
          ? { argv: [process.execPath, '-e', probe] }
          : {}),
        before: async (r) => {
          if (!entity) return;
          const file = join(r.cwd, 'app/domain/task.ts');
          const text = await readFile(file, 'utf8');
          const stub =
            'static create(id: string, title: string): Task {\n    return notImplemented();\n  }';
          if (!text.includes(stub)) throw Error('skeleton changed');
          await writeFile(
            file,
            text.replace(
              stub,
              `static create(id: string, title: string): Task {\n    ${CREATE_BODY.replaceAll('; ', ';\n    ')}\n  }`,
            ),
          );
          await mkdir(join(r.cwd, 'app/test'), { recursive: true });
          await writeFile(
            join(r.cwd, 'app/test/entity-Task.test.ts'),
            ENTITY_TEST,
          );
        },
      };
      const result = await createScriptedAdapter([action]).run(
        request,
        options,
      );
      if (action.argv) probeText = result.finalText ?? '';
      return result;
    },
  };
  const report: EvalReport = await runEvaluation(manifest, {
    sourceRoot: fixture.source.originRoot,
    outDir: join(out, 'run'),
    real: false,
    signal: new AbortController().signal,
    adapters: new Map([['b0-haiku-bundle', adapter]]),
  });
  return { manifest, report, prompts, probeText };
}

let cached: Awaited<ReturnType<typeof bundleRun>> | undefined;
const run = async () => (cached ??= await bundleRun());

test('bundle: the run plans the 4 B0 items, hides the M3 names and the skill, shows the bundle', async () => {
  const { report, prompts, probeText } = await run();
  const items = report.benchmarks[0]!.items;
  expect(items.map((i) => i.item)).toEqual(B0_ITEMS.map((i) => i.id));
  expect(items.every((i) => i.specHash?.length === 64)).toBe(true);
  expect(report.benchmarks[0]!.baselineHash).toMatch(/^[0-9a-f]{64}$/);
  // Startup wrote the same ledger files as a tutorial run.
  for (const file of ['status/stdout.log', 'baseline-tree.json'])
    expect(
      await Bun.file(join(out, 'run/startup/preparation', file)).exists(),
    ).toBe(true);
  // No packet is pasted; the verify command comes from the bundle's own packet.
  const prompt = prompts.get('entity:Task')!;
  expect(prompt).toContain('Leia bundle/BUNDLE.md');
  expect(prompt).toContain(`--spec-hash ${items[0]!.specHash}`);
  expect(prompt).not.toContain('# Identification');
  // Inside the sandbox.
  expect(JSON.parse(JSON.parse(probeText).summary)).toEqual({
    hidden: [],
    skill: false,
    bundle: true,
    lock: true,
    runtime: false,
    cli: true,
  });
});

test('bundle: a body that grows is accepted by the verifier (compile first, oracle repository injected)', async () => {
  const { report } = await run();
  const entity = report.benchmarks[0]!.items[0]!;
  expect(entity.attempts[0]!.audit?.findings).toEqual([]);
  expect(entity.attempts[0]!.verification?.findings).toEqual([]);
  expect(entity.state).toBe('accepted');
  const names = entity.attempts[0]!.verification!.commands.map((c) => c.name);
  expect(names.slice(0, 2)).toEqual(['compile', 'verify-item']);
  expect(names).toContain('compile-check');
  // The final certification compiles a writable copy before `verify 0001`.
  expect(report.benchmarks[0]!.finalVerification?.command.name).toBe(
    'verify-change',
  );
});

test('bundle: the run report parses and the aggregate plans 4 items, also for a not_run slot', async () => {
  const { manifest, report } = await run();
  expect(
    inputReportSchema.safeParse(JSON.parse(JSON.stringify(report))).success,
  ).toBe(true);
  const root = await mkdtemp(join(tmpdir(), 'bundle-campaign-'));
  try {
    const text = JSON.stringify(manifest);
    await writeFile(join(root, 'manifest.json'), text);
    const index = {
      schemaVersion: 1,
      id: 'bundle-mode',
      repetitionsPerConfiguration: 2,
      runs: [1, 2].map((repetition) => ({
        id: `b0-r${repetition}`,
        configuration: 'b0-haiku-bundle',
        repetition,
        plannedCases: 0,
        manifest: { path: 'manifest.json', sha256: sha256(text) },
        result: { status: 'not_run', reason: 'not_executed_yet' },
      })),
    };
    await writeFile(join(root, 'index.json'), JSON.stringify(index));
    const aggregate = await aggregateCampaign(join(root, 'index.json'));
    expect(aggregate.configurations[0]).toMatchObject({ plannedItems: 8 });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
