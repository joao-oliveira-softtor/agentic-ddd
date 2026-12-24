import {
  cp,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { z } from 'zod';
import { shellQuote } from '../../src/compiler/packet';
import type { PreparedSource } from './contracts';
import { step } from './value-judge';
import type { RunRecord } from './value-record';

/**
 * The projects the four arms start from (#363, section 2 of the #359 design). The common starter is
 * `evals/value-starter`; only F gets something on top of it. What a project links to is mounted
 * read-only in its closed area: the framework in F, a folder with the common packages in the others.
 */
export type Arm = RunRecord['arm'];

const samples = z
  .array(step.required())
  .length(3, 'a project has three sample calls');
interface StageDocuments {
  contract: string;
  /** The sample calls of `bun run smoke`. */
  smoke: string;
}
/** What the four arms receive, and when: `change` and `final` only after the build. */
export interface ProjectDocuments {
  requirements: string;
  change: string;
  build: StageDocuments;
  final: StageDocuments;
}
/** Reads a project laid out as `evals/value-sample`. */
export async function loadDocuments(folder: string): Promise<ProjectDocuments> {
  const read = (path: string) => readFile(join(folder, path), 'utf8');
  const stage = async (name: 'build' | 'final'): Promise<StageDocuments> => {
    const smoke = await read(`${name}/smoke.json`);
    samples.parse(JSON.parse(smoke));
    return { contract: await read(`${name}/src/contract.ts`), smoke };
  };
  return {
    requirements: await read('requirements.md'),
    change: await read('change.md'),
    build: await stage('build'),
    final: await stage('final'),
  };
}
const SMOKE = await readFile(
  join(import.meta.dir, '../../evals/value-starter/smoke.ts'),
  'utf8',
);
/** The files of a stage that no session may change, by path in the project. */
export const readOnlyFiles = (
  documents: ProjectDocuments,
  stage: 'build' | 'change',
): Record<string, string> => {
  const { contract, smoke } =
    stage === 'build' ? documents.build : documents.final;
  return {
    'docs/requirements.md': documents.requirements,
    ...(stage === 'change' ? { 'docs/change.md': documents.change } : {}),
    'src/contract.ts': contract,
    'smoke.json': smoke,
    'smoke.ts': SMOKE,
  };
};

/** The packages of the four projects, with what their types need. */
export const PACKAGES = [
  'zod',
  'typescript',
  '@types/bun',
  'bun-types',
  '@types/node',
  'undici-types',
];
const copyPackages = async (framework: string, to: string) => {
  for (const name of PACKAGES)
    await cp(
      join(framework, 'node_modules', name),
      join(to, 'node_modules', name),
      { recursive: true },
    );
};
export interface Starters {
  readonly root: string;
  /** The source whose `frameworkRoot` is what the arm's projects link to. */
  sourceOf(arm: Arm): PreparedSource;
  /** A new folder with the project of the arm as the build starts. */
  create(arm: Arm, documents: ProjectDocuments): Promise<string>;
  dispose(): Promise<void>;
}
/** `source` is the framework at the measured commit. */
export async function prepareStarters(
  source: PreparedSource,
): Promise<Starters> {
  // Outside the folder of the framework, whose name the arms without it would see.
  const root = await mkdtemp(join(tmpdir(), 'project-'));
  for (const folder of dependenciesOf(source, root))
    await copyPackages(source.frameworkRoot, folder);
  return startersAt(source, root);
}
/** For F, inside the framework's folder: a project links to one folder only. */
const dependenciesOf = (source: PreparedSource, root: string) =>
  [
    join(root, 'dependencies'),
    join(source.frameworkRoot, 'dependencies'),
  ] as const;
/** The starters already prepared in `root`: what a finished project links to stays where it was. */
export function startersAt(source: PreparedSource, root: string): Starters {
  const [plain, inFramework] = dependenciesOf(source, root);
  const sourceOf = (arm: Arm): PreparedSource => ({
    ...source,
    root,
    frameworkRoot: arm === 'F' ? source.frameworkRoot : plain,
  });
  return {
    root,
    sourceOf,
    async create(arm, documents) {
      const project = await mkdtemp(join(root, 'starter-'));
      await cp(join(import.meta.dir, '../../evals/value-starter'), project, {
        recursive: true,
      });
      await writeFiles(project, readOnlyFiles(documents, 'build'));
      await symlink(
        join(arm === 'F' ? inFramework : plain, 'node_modules'),
        join(project, 'node_modules'),
        'dir',
      );
      if (arm === 'F') await addFramework(project, source.frameworkRoot);
      return project;
    },
    dispose: () => rm(root, { recursive: true }),
  };
}
export async function writeFiles(root: string, files: Record<string, string>) {
  for (const [path, text] of Object.entries(files)) {
    await mkdir(dirname(join(root, path)), { recursive: true });
    await writeFile(join(root, path), text);
  }
}
/** In F, the one module of the project, and the text that Sonnet writes in it (#418). */
const MODULE = { name: 'system', path: 'src/system', text: 'domain.agentic' };
export const MODULE_TEXT = `${MODULE.path}/${MODULE.text}`;
/** What `skills:example` adds to a project, with an empty module in place of its sample domain and its texts. */
async function addFramework(project: string, framework: string) {
  const edit = async (
    path: string,
    change: (json: Record<string, Record<string, unknown>>) => void,
  ) => {
    const json = JSON.parse(await readFile(join(project, path), 'utf8'));
    change(json);
    await writeFile(join(project, path), JSON.stringify(json, null, 2) + '\n');
  };
  await edit('package.json', ({ scripts }) => {
    scripts!.agentic = `bun ${shellQuote(join(framework, 'src/cli/main.ts'))}`;
  });
  await edit('tsconfig.json', ({ compilerOptions }) => {
    compilerOptions!.paths = {
      '@agentic-ddd/*': [join(framework, 'src/*/index.ts')],
      zod: [join(framework, 'node_modules/zod')],
    };
  });
  const tsc = join(framework, 'node_modules/typescript/bin/tsc');
  await writeFiles(project, { [MODULE_TEXT]: `module ${MODULE.name}\n` });
  await writeFile(
    join(project, 'agentic.config.ts'),
    `import { defineConfig } from '@agentic-ddd/compiler';\nexport default defineConfig({ modules: [${JSON.stringify(MODULE)}], verify: { test: ['bun', 'test'], commands: { typecheck: ['bun', ${JSON.stringify(tsc)}, '--noEmit', '--project', 'tsconfig.json'] } } });\n`,
  );
  // The installer of the measured commit: the skill it links is the one next to it.
  const install = Bun.spawnSync([
    process.execPath,
    join(framework, 'scripts/install-skills.ts'),
    '--root',
    project,
  ]);
  if (install.exitCode !== 0) throw Error(install.stderr.toString());
  // It links by relative path, which breaks when the project is copied to another folder.
  for (const agent of ['.agents', '.claude']) {
    const link = join(project, agent, 'skills/agentic-ddd');
    await rm(link);
    await symlink(join(framework, 'skills/agentic-ddd'), link, 'dir');
  }
}
