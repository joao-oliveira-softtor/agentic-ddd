import {
  cp,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { analyzeProject } from '../../src/compiler/compile';
import { serializeLock } from '../../src/compiler/lock';
import { compileBundle, type Bundle } from '../../src/compiler/bundle/index';
import type { PreparedSource, RunOptions } from './contracts';
import { disposeSource, prepareSource } from './isolation';

/** The versioned B0 inputs, inside the snapshot of the run's `sourceRef`. */
export const BUNDLE_SOURCE = 'evals/campaigns/cycle-23-bundle/bundle';

// A fixed identity and date keep the base commit id, and so the bundle hash, the same on every machine.
const FIXED = {
  GIT_AUTHOR_NAME: 'Bundle baseline',
  GIT_AUTHOR_EMAIL: 'baseline@example.invalid',
  GIT_AUTHOR_DATE: '2026-01-01T00:00:00Z',
  GIT_COMMITTER_NAME: 'Bundle baseline',
  GIT_COMMITTER_EMAIL: 'baseline@example.invalid',
  GIT_COMMITTER_DATE: '2026-01-01T00:00:00Z',
};

function run(argv: string[], cwd: string, options: RunOptions): string {
  const done = Bun.spawnSync(argv, {
    cwd,
    env: { ...process.env, ...FIXED },
    signal: options.signal,
  });
  if (done.exitCode !== 0)
    throw Error(`${argv.slice(0, 3).join(' ')}: ${done.stderr.toString()}`);
  return done.stdout.toString().trim();
}

const git = (cwd: string, options: RunOptions, ...args: string[]) =>
  run(
    ['git', '-c', 'commit.gpgsign=false', '-c', 'core.autocrlf=false', ...args],
    cwd,
    options,
  );

/** The links the committed base leaves out: both reach only the private framework. */
async function linkFramework(root: string, source: PreparedSource) {
  await symlink(source.frameworkRoot, join(root, '.framework'), 'dir');
  await symlink(
    join(source.frameworkRoot, 'node_modules'),
    join(root, 'node_modules'),
    'dir',
  );
}

/**
 * The B0 baseline: the versioned base committed with a fixed identity, the versioned change compiled
 * into a bundle, and that bundle applied on a clone (the D10 flow). `root` is the applied project,
 * `bundleDir` the bundle read-only next to it. The same inputs give the same `bundleHash` anywhere.
 */
export async function prepareBundleBaseline(
  source: PreparedSource,
  options: RunOptions,
): Promise<{ root: string; bundleDir: string; bundleHash: string }> {
  const input = join(source.snapshotRoot, BUNDLE_SOURCE);
  const cli = (root: string, ...args: string[]) =>
    run(
      [
        process.execPath,
        join(source.frameworkRoot, 'src/cli/main.ts'),
        ...args,
      ],
      root,
      options,
    );
  const base = await mkdtemp(join(source.root, 'bundle-base-'));
  await cp(join(input, 'base'), base, { recursive: true });
  await linkFramework(base, source);
  const configPath = join(base, 'agentic.config.ts');
  // The CLI never creates the first lock, so the empty base gets it here, as `shopRepo` does.
  const { ir } = await analyzeProject({ configPath });
  await mkdir(join(base, '.agentic'), { recursive: true });
  await writeFile(
    join(base, '.agentic/domain.lock.json'),
    serializeLock({ lockVersion: 1, ir, changes: [] }),
  );
  cli(base, 'compile', '--config', configPath);
  git(base, options, 'init', '-q');
  git(base, options, 'add', '-A');
  git(base, options, 'commit', '-q', '-m', 'base');
  const bundle: Bundle = await compileBundle({
    text: await readFile(join(input, 'change.agentic'), 'utf8'),
    baseRoot: base,
    baseRef: 'HEAD',
    // The children must run the same framework copy the base config imports, or its decorators register twice.
    cliEntry: join(source.frameworkRoot, 'src/cli/main.ts'),
    proposal: {
      slug: 'tasks',
      markdown: await readFile(join(input, 'proposal.md'), 'utf8'),
    },
  });
  const dir = await mkdtemp(join(source.root, 'bundle-dir-'));
  for (const f of bundle.files) {
    await mkdir(dirname(join(dir, f.path)), { recursive: true });
    await writeFile(join(dir, f.path), f.content);
  }
  const root = await mkdtemp(join(source.root, 'bundle-root-'));
  git(root, options, 'init', '-q');
  git(root, options, 'fetch', '-q', base, 'HEAD');
  git(root, options, 'checkout', '-q', '--detach', 'FETCH_HEAD');
  await linkFramework(root, source);
  cli(root, 'apply', dir, '--yes', '--root', root);
  await rm(join(root, '.git'), { recursive: true, force: true });
  await mkdir(join(root, 'bundle'));
  await cp(dir, join(root, 'bundle'), { recursive: true });
  await rm(dir, { recursive: true, force: true });
  await rm(base, { recursive: true, force: true });
  return { root, bundleDir: join(root, 'bundle'), bundleHash: bundle.hash };
}

// `bun scripts/evals/bundle-baseline.ts <sourceRef>`: prints the bundle hash at that commit of the current checkout.
if (import.meta.main) {
  const [sourceRef] = process.argv.slice(2);
  if (!sourceRef)
    throw Error('Uso: bun scripts/evals/bundle-baseline.ts <sourceRef>');
  const source = await prepareSource(process.cwd(), sourceRef);
  try {
    const { bundleHash } = await prepareBundleBaseline(source, {
      outDir: source.root,
      real: false,
      signal: new AbortController().signal,
    });
    console.log(bundleHash);
  } finally {
    await disposeSource(source);
  }
}
