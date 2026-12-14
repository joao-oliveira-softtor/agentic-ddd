import { afterAll, beforeAll, expect, test } from 'bun:test';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AdapterRequest } from '../scripts/evals/contracts';
import { nativeSandboxArgv } from '../scripts/evals/adapters/native';
import { createAttemptWorkspace } from '../scripts/evals/isolation';
import { writablePaths } from '../scripts/evals/tutorials';
import { frozenSource } from './helpers/evals';

/** The sandbox the native adapter builds for arm P0: a writable directory, no framework. */
let fixture: Awaited<ReturnType<typeof frozenSource>>;
let work: string;
beforeAll(async () => {
  fixture = await frozenSource();
  work = await mkdtemp(join(tmpdir(), 'eval-native-sandbox-'));
  for (const dir of ['neutral', 'tests', 'tasks'])
    await mkdir(join(work, dir));
  await writeFile(join(work, 'tests/t.py'), '');
}, 120000);
afterAll(async () => {
  await fixture?.cleanup();
  await rm(work, { recursive: true, force: true });
}, 60000);

const request = (extra: Partial<AdapterRequest>): AdapterRequest => ({
  id: 'entity:Task',
  mode: 'implementation',
  cwd: '/w',
  prompt: '',
  timeoutMs: 1,
  evidenceDir: '/e',
  ...extra,
});

test('writablePaths: the request directories, else the item test and file', () => {
  expect(writablePaths(request({ writable: ['tasks'] }))).toEqual(['tasks']);
  expect(writablePaths(request({}))).toEqual([
    expect.stringMatching(/entity-Task\.test\.ts$/),
    'app/domain/task.ts',
  ]);
});

test('argv with a writable directory binds the rest read-only and mounts no framework', async () => {
  const workspace = await createAttemptWorkspace(fixture.source, work, 'implementation');
  const code =
    'import sys\nopen("tasks/a","w").close()\ntry:\n    open("tests/b","w")\nexcept OSError:\n    sys.exit(0)\nsys.exit(1)';
  // The native adapter's own argv builder, from the request P0 sends: `writable` and `framework: false`.
  const build = (framework?: false) =>
    nativeSandboxArgv(
      workspace,
      request({ cwd: workspace.root, writable: ['tasks'], framework }),
      ['python3', '-c', code],
      work,
      [],
    );
  const argv = await build(false);
  const binds = (a: string[]) =>
    a.flatMap((x, i) => (x === '--ro-bind' ? [a[i + 1]!] : []));
  expect(argv).not.toContain(workspace.frameworkRoot);
  expect(binds(argv)).toEqual(
    expect.arrayContaining([join(workspace.root, 'neutral'), join(workspace.root, 'tests')]),
  );
  expect(binds(argv)).not.toContain(join(workspace.root, 'tasks'));
  expect(await build()).toContain(workspace.frameworkRoot);
  // Run for real: the write under tasks/ works, the one under tests/ is refused.
  expect(Bun.spawnSync(argv, { cwd: workspace.root }).exitCode).toBe(0);
});
