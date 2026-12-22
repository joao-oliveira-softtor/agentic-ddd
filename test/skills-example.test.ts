import { afterEach, expect, test } from 'bun:test';
import {
  copyFile,
  lstat,
  mkdir,
  mkdtemp,
  readFile,
  readlink,
  realpath,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { parseProposal } from '../src/compiler/changes/proposal';
import { toPosix } from '../src/contracts/ir';
import {
  createSkillsExample,
  removeIncompleteExample,
  type Tutorial,
} from '../scripts/create-skills-example';
import { symlinkHint } from '../scripts/install-skills';
import { SOLUTIONS } from '../scripts/evals/solutions/biblioteca';
import { completeItem } from '../scripts/evals/solutions/matriculas';
import { CLI_TEST_TIMEOUT_MS } from './helpers/timeouts';

const ROOT = resolve(import.meta.dir, '..');
const dirs: string[] = [];
afterEach(async () => {
  for (const dir of dirs.splice(0))
    await rm(dir, { recursive: true, force: true });
});
const exists = (path: string) =>
  lstat(path).then(
    () => true,
    () => false,
  );
function run(root: string, ...args: string[]) {
  const p = Bun.spawnSync(
    [
      'bun',
      join(ROOT, 'src/cli/main.ts'),
      ...args,
      '--config',
      join(root, 'agentic.config.ts'),
    ],
    { cwd: root, stdout: 'pipe', stderr: 'pipe' },
  );
  return {
    code: p.exitCode,
    stdout: p.stdout.toString(),
    stderr: p.stderr.toString(),
  };
}
async function create(symlinkedAncestor = false, tutorial?: string) {
  const base = await mkdtemp(join(tmpdir(), 'agentic-tutorial-'));
  dirs.push(base);
  const alias = join(base, 'alias');
  if (symlinkedAncestor) await symlink(base, alias, 'dir');
  const root = join(symlinkedAncestor ? alias : base, 'tasks');
  const p = Bun.spawnSync(
    [
      'bun',
      join(ROOT, 'scripts/create-skills-example.ts'),
      '--root',
      root,
      ...(tutorial ? ['--tutorial', tutorial] : []),
    ],
    { stdout: 'pipe', stderr: 'pipe' },
  );
  expect({ code: p.exitCode, error: p.stderr.toString() }).toEqual({
    code: 0,
    error: '',
  });
  return root;
}
async function outputs(root: string) {
  const paths = ['AGENTS.md', '.agentic/domain.lock.json'];
  for (const prefix of ['.agentic/runtime', '.agents/skills/tasks-dev'])
    for await (const file of new Bun.Glob('**/*').scan({
      cwd: join(root, prefix),
      onlyFiles: true,
    }))
      paths.push(`${prefix}/${file}`);
  return Object.fromEntries(
    await Promise.all(
      paths
        .sort()
        .map(
          async (path) =>
            [path, await readFile(join(root, path), 'utf8')] as const,
        ),
    ),
  );
}

test('example cria tutorial completo sob ancestral simbólico', async () => {
  const root = await create(true);
  for (const folder of ['.agents', '.claude'])
    expect(await realpath(join(root, folder, 'skills/agentic-ddd'))).toBe(
      join(ROOT, 'skills/agentic-ddd'),
    );
  const physicalRoot = await realpath(root);
  expect(run(physicalRoot, 'compile')).toMatchObject({ code: 0 });
  expect(run(physicalRoot, 'compile', '--check')).toMatchObject({ code: 0 });
  const agents = await readFile(join(physicalRoot, 'AGENTS.md'), 'utf8');
  expect(agents).toContain('### Rules by path');
  expect(agents).toContain('.ai/rules/testes.md');
  const tasksSkill = await readFile(
    join(physicalRoot, '.agents/skills/tasks-dev/SKILL.md'),
    'utf8',
  );
  expect(tasksSkill).toContain('## Team rules');
  expect(tasksSkill).toContain('.ai/rules/testes.md');
}, 120_000);

test('example recusa destino existente e opções inválidas sem alterar arquivos', async () => {
  const root = await create();
  const config = await readFile(join(root, 'agentic.config.ts'), 'utf8');
  const p = Bun.spawnSync(
    ['bun', join(ROOT, 'scripts/create-skills-example.ts'), '--root', root],
    { stderr: 'pipe' },
  );
  expect(p.exitCode).toBe(1);
  expect(await readFile(join(root, 'agentic.config.ts'), 'utf8')).toBe(config);
  expect(
    Bun.spawnSync([
      'bun',
      join(ROOT, 'scripts/create-skills-example.ts'),
      '--bad',
    ]).exitCode,
  ).toBe(2);
});

test('tutorial tasks: sem testes → ondas → hash/gerados estáveis → verify change done; instalação preservada', async () => {
  const root = await create();
  expect([
    ...new Bun.Glob('**/*.test.ts').scanSync({ cwd: root, onlyFiles: true }),
  ]).toEqual([]);
  expect(
    await lstat(join(root, 'changes/0001-tasks/proposal.md')),
  ).toBeDefined();
  expect(run(root, 'compile').code).toBe(0);
  expect(
    await lstat(join(root, 'changes/archive/0001-tasks/proposal.md')),
  ).toBeDefined();
  const initial = await outputs(root);
  const adapters = Object.fromEntries(
    await Promise.all(
      ['cursor', 'codex', 'claude']
        .flatMap((target) =>
          ['manager', 'executor'].map(
            (role) =>
              `.${target}/agents/agentic-ddd-${role}.${target === 'codex' ? 'toml' : 'md'}`,
          ),
        )
        .map(
          async (path) =>
            [path, await readFile(join(root, path), 'utf8')] as const,
        ),
    ),
  );
  const status = run(root, 'status', '--json');
  expect(status.code).toBe(0);
  expect(
    JSON.parse(status.stdout).items.every(
      (item: { baseState: string }) => item.baseState !== 'done',
    ),
  ).toBe(true);
  const waves = [
    ['entity:Task'],
    ['method:Task.complete', 'usecase:create_task'],
    ['usecase:complete_task'],
    ['operator:task-operator'],
  ];
  expect(
    JSON.parse(run(root, 'next', '--change', '0001', '--json').stdout).waves,
  ).toEqual(waves);
  const hashes = new Map<string, string>();
  for (const id of waves.flat()) {
    const packet = run(root, 'packet', id);
    expect(packet.code).toBe(0);
    hashes.set(id, /specHash: `([a-f0-9]{64})`/.exec(packet.stdout)![1]!);
  }
  expect(
    run(
      root,
      'verify',
      '--item',
      'entity:Task',
      '--spec-hash',
      hashes.get('entity:Task')!,
      '--json',
    ).code,
  ).toBe(1);
  // Test-only solutions are never copied into a user's initial tutorial workspace.
  const { completeItem } = await import('./helpers/tasks-solution');
  for (let n = 0; n < waves.length; n++) {
    for (const id of waves[n]!) {
      await completeItem(root, id);
      const report = run(
        root,
        'verify',
        '--item',
        id,
        '--spec-hash',
        hashes.get(id)!,
        '--json',
      );
      expect({
        id,
        code: report.code,
        status: JSON.parse(report.stdout).status,
      }).toEqual({ id, code: 0, status: 'done' });
    }
    expect(
      JSON.parse(run(root, 'next', '--change', '0001', '--json').stdout).waves,
    ).toEqual(waves.slice(n + 1));
    expect(run(root, 'compile', '--check').code).toBe(0);
    expect(await outputs(root)).toEqual(initial);
  }
  const path = join(root, 'app/domain/task.ts');
  const original = await readFile(path, 'utf8');
  await writeFile(
    path,
    original.replace(
      'Toda tarefa precisa de título não vazio.',
      'Toda tarefa precisa de um novo título.',
    ),
  );
  const altered = run(
    root,
    'verify',
    '--item',
    'entity:Task',
    '--spec-hash',
    hashes.get('entity:Task')!,
    '--json',
  );
  expect(altered.code).toBe(1);
  expect(
    JSON.parse(altered.stdout).gates.find((g: { id: string }) => g.id === 'I3')
      .status,
  ).toBe('failed');
  await writeFile(path, original);
  const final = run(root, 'verify', '0001');
  expect({ code: final.code, status: JSON.parse(final.stdout).status }).toEqual(
    { code: 0, status: 'done' },
  );
  for (const [path, text] of Object.entries(adapters))
    expect(await readFile(join(root, path), 'utf8')).toBe(text);
  const check = Bun.spawnSync([
    'bun',
    join(ROOT, 'scripts/install-skills.ts'),
    '--root',
    root,
    '--check',
  ]);
  expect(check.exitCode).toBe(0);
}, 120_000);

const MATRICULAS_ITEMS = [
  'adapter:InMemoryMatriculaRepository',
  'entity:Aluno',
  'entity:Matricula',
  'entity:Turma',
  'usecase:matricular_aluno',
  'valueobject:AlunoId',
  'valueobject:TurmaId',
];

test('tutorial matriculas: compila, lista os 7 itens declared com obrigações e o esqueleto não acusa T', async () => {
  const root = await create(false, 'matriculas');
  expect(run(root, 'compile')).toMatchObject({ code: 0 });
  expect(run(root, 'compile', '--check')).toMatchObject({ code: 0 });
  const status = JSON.parse(run(root, 'status', '--json').stdout) as {
    items: { id: string; baseState: string; obligations?: unknown[] }[];
  };
  expect(status.items.map((i) => i.id).sort()).toEqual(MATRICULAS_ITEMS);
  for (const item of status.items) {
    expect({ id: item.id, state: item.baseState }).toEqual({
      id: item.id,
      state: 'declared',
    });
    expect(item.obligations?.length).toBeGreaterThan(0);
  }
  // verify precisa de ao menos um teste para coletar o JUnit; o tutorial nasce sem testes.
  await writeFile(
    join(root, 'app/probe.test.ts'),
    "import { expect, test } from 'bun:test';\ntest('probe', () => expect(1).toBe(1));\n",
  );
  for (const id of MATRICULAS_ITEMS.filter((i) =>
    /^(entity|valueobject):/.test(i),
  )) {
    const hash = /specHash: `([a-f0-9]{64})`/.exec(
      run(root, 'packet', id).stdout,
    )![1]!;
    const report = JSON.parse(
      run(root, 'verify', '--item', id, '--spec-hash', hash, '--json').stdout,
    ) as { gates: { id: string; status: string }[] };
    expect(report.gates.find((g) => g.id === 'T')?.status).toBe('passed');
  }
}, 120_000);

/** Hash de nomes, conteúdos e links da árvore gerada, sem os caminhos desta máquina. */
async function treeHash(root: string) {
  const files: string[] = [];
  for await (const file of new Bun.Glob('**/*').scan({
    cwd: root,
    onlyFiles: false,
    dot: true,
  }))
    if (!file.startsWith('node_modules')) files.push(toPosix(file));
  // Portável: nomes e alvos com `/`, raiz do framework removida nas duas formas.
  const strip = (text: string) =>
    text
      .replaceAll(toPosix(root), '<ROOT>')
      .replaceAll(ROOT, '<FRAMEWORK>')
      .replaceAll(toPosix(ROOT), '<FRAMEWORK>');
  const hash = new Bun.CryptoHasher('sha256');
  for (const file of files.sort()) {
    const full = join(root, file);
    const info = await lstat(full);
    hash.update(`${file}\0`);
    if (info.isSymbolicLink()) {
      const target = await readlink(full);
      const resolved = resolve(dirname(full), target);
      // Link interno entra pelo alvo literal (relativo, pega um absoluto por engano); link para
      // o framework entra resolvido, porque o Bun no Windows o devolve relativo à pasta temporária.
      hash.update(
        `link:${resolved.startsWith(root) ? toPosix(target) : strip(toPosix(resolved))}`,
      );
    } else if (info.isFile()) hash.update(strip(await readFile(full, 'utf8')));
    hash.update('\0');
  }
  return hash.digest('hex');
}

test('tutorial tasks sem opção: hash da árvore gerada estável e portável', async () => {
  expect(await treeHash(await create())).toMatchSnapshot();
});

test('tutorial matriculas: hash da árvore gerada estável e portável', async () => {
  expect(await treeHash(await create(false, 'matriculas'))).toMatchSnapshot();
});

const BIBLIOTECA_ITEMS = [
  'entity:Emprestimo',
  'entity:Exemplar',
  'entity:Socio',
  'method:Exemplar.podeSair',
  'method:Socio.impedidoEm',
  'usecase:emprestar_no_balcao',
  'usecase:emprestar_para_entrega',
];

test(
  'tutorial biblioteca: três módulos, 7 itens declared e toda skill citada no AGENTS.md existe',
  async () => {
    const root = await create(false, 'biblioteca');
    expect(run(root, 'compile')).toMatchObject({ code: 0 });
    expect(run(root, 'compile', '--check')).toMatchObject({ code: 0 });
    const { items } = JSON.parse(run(root, 'status', '--json').stdout) as {
      items: { id: string; module: string; baseState: string }[];
    };
    expect(items.map((i) => i.id).sort()).toEqual(BIBLIOTECA_ITEMS);
    expect([...new Set(items.map((i) => i.module))].sort()).toEqual([
      'acervo',
      'emprestimos',
      'socios',
    ]);
    expect(items.every((i) => i.baseState === 'declared')).toBe(true);
    const agents = await readFile(join(root, 'AGENTS.md'), 'utf8');
    const cited = new Set(agents.match(/[a-z-]+-dev\b/g));
    expect([...cited].sort()).toEqual([
      'acervo-dev',
      'emprestimos-dev',
      'socios-dev',
    ]);
    for (const skill of cited)
      expect(await exists(join(root, `.agents/skills/${skill}/SKILL.md`))).toBe(
        true,
      );
  },
  4 * CLI_TEST_TIMEOUT_MS,
);

test('biblioteca: os dois casos de uso do par só diferem em uses, nomes e canal', async () => {
  const read = (file: string) =>
    readFile(
      join(
        ROOT,
        'skills/agentic-ddd/assets/biblioteca/emprestimos/application',
        `${file}.ts.txt`,
      ),
      'utf8',
    );
  const uses = /uses: \[[^\]]*\]/;
  const desk = await read('emprestar-no-balcao');
  const delivery = await read('emprestar-para-entrega');
  const renamed = desk
    .replaceAll('EmprestarNoBalcao', 'EmprestarParaEntrega')
    .replaceAll('emprestarNoBalcao', 'emprestarParaEntrega')
    .replaceAll('emprestar_no_balcao', 'emprestar_para_entrega')
    .replaceAll('balcao', 'entrega');
  expect(delivery.replace(uses, '')).toBe(renamed.replace(uses, ''));
  expect(uses.exec(desk)![0]).toBe(
    "uses: ['method:Emprestimo.criar', 'method:Socio.impedidoEm', 'method:Exemplar.podeSair']",
  );
  expect(uses.exec(delivery)![0]).toBe("uses: ['method:Emprestimo.criar']");
});

test('biblioteca: os critérios de aceite do par só diferem em nomes e canal', async () => {
  const path = 'changes/0001-biblioteca/proposal.md';
  const { proposal } = parseProposal(
    await readFile(
      join(ROOT, 'skills/agentic-ddd/assets/biblioteca/proposal.md'),
      'utf8',
    ),
    '0001-biblioteca',
    path,
    false,
  );
  const of = (prefix: string) =>
    JSON.stringify(
      proposal!.acceptance.filter((c) => c.id.startsWith(`${prefix}-`)),
    );
  const renamed = of('balcao')
    .replaceAll('emprestar_no_balcao', 'emprestar_para_entrega')
    .replaceAll('balcao', 'entrega');
  expect(of('entrega')).toBe(renamed);
  expect(JSON.parse(renamed)).toHaveLength(5);
});

test('biblioteca: a solução com ifs em bloco cabe no corpo dos dois casos de uso', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'agentic-block-body-'));
  dirs.push(dir);
  for (const id of [
    'usecase:emprestar_no_balcao',
    'usecase:emprestar_para_entrega',
  ]) {
    const solution = SOLUTIONS[id]!;
    const file = join(dir, 'app', solution.file!);
    await mkdir(dirname(file), { recursive: true });
    await copyFile(
      join(
        ROOT,
        'skills/agentic-ddd/assets/biblioteca',
        `${solution.file}.txt`,
      ),
      file,
    );
    const block = solution.bodies![0]!.replace(
      /^(if .*?) (throw .*)$/gm,
      '$1 {\n  $2\n}',
    );
    // completeItem recusa um corpo que passa da contagem de linhas do esqueleto.
    await completeItem(dir, id, { ...solution, bodies: [block] });
  }
});

// O que só o contexto dono pode dizer: as definições e os métodos que as implementam.
const OWNER_ONLY = [
  'impedidoem',
  'podesair',
  'suspens',
  'vencid',
  'validade',
  'cadastrovalidoate',
  'deconsulta',
  'de consulta',
  'restauro',
];

test(
  'biblioteca: o pacote da entrega não traz as definições de fora e o do balcão traz',
  async () => {
    const root = await create(false, 'biblioteca');
    // Antes do compile a proposta está aberta, e o pacote leva os critérios de aceite.
    const found = (id: string) => {
      const packet = run(root, 'packet', id);
      expect({ code: packet.code, error: packet.stderr }).toEqual({
        code: 0,
        error: '',
      });
      expect(packet.stdout).toContain(`criterion:0001/`);
      const text = packet.stdout.toLowerCase();
      return OWNER_ONLY.filter((word) => text.includes(word));
    };
    expect(found('usecase:emprestar_para_entrega')).toEqual([]);
    expect(found('usecase:emprestar_no_balcao')).toEqual(
      expect.arrayContaining([
        'impedidoem',
        'podesair',
        'suspens',
        'vencid',
        'de consulta',
        'restauro',
      ]),
    );
  },
  4 * CLI_TEST_TIMEOUT_MS,
);

test('removing an incomplete example does not follow links into other directories', async () => {
  const base = await mkdtemp(join(tmpdir(), 'agentic-cleanup-'));
  dirs.push(base);
  const outside = join(base, 'outside');
  await mkdir(outside);
  await writeFile(join(outside, 'keep.txt'), 'keep');
  const tree = join(base, 'tree');
  await mkdir(tree);
  await writeFile(join(tree, 'file.txt'), 'x');
  // Same kind of link the script creates for node_modules ('dir' becomes a junction on Windows).
  await symlink(outside, join(tree, 'node_modules'), 'dir');
  await removeIncompleteExample(tree);
  expect(await exists(tree)).toBe(false);
  expect(await readFile(join(outside, 'keep.txt'), 'utf8')).toBe('keep');
});

test('a failed example leaves no destination behind and a rerun succeeds', async () => {
  const base = await mkdtemp(join(tmpdir(), 'agentic-failed-'));
  dirs.push(base);
  const dest = join(base, 'nested', 'tasks');
  const failure = await createSkillsExample(dest, 'nope' as Tutorial).then(
    () => undefined,
    (error: unknown) => error,
  );
  expect(failure).toBeInstanceOf(Error);
  expect(await exists(dest)).toBe(false);
  await createSkillsExample(dest, 'tasks');
  expect(await lstat(join(dest, 'agentic.config.ts'))).toBeDefined();
}, 30_000);

test('symlinkHint explains only symlink permission errors', () => {
  expect(symlinkHint({ code: 'EPERM', syscall: 'symlink' })).toBe(
    'Enable Windows Developer Mode or run as administrator to create symlinks.',
  );
  expect(symlinkHint({ code: 'EPERM', syscall: 'open' })).toBeUndefined();
  expect(symlinkHint({ code: 'ENOENT', syscall: 'symlink' })).toBeUndefined();
  expect(symlinkHint('EPERM symlink')).toBeUndefined();
});
