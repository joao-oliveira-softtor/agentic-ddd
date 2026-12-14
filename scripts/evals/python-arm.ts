import { cp, lstat, mkdir, readFile, readdir, rename, rm } from 'node:fs/promises';
import { join } from 'node:path';
import type { ProjectStatus } from '@agentic-ddd/compiler';
import { briefFileName } from '../../src/compiler/briefs';
import type {
  AttemptWorkspace,
  ItemHandoff,
  PreparedSource,
  RunOptions,
  VerificationEvidence,
} from './contracts';
import {
  createAttemptWorkspace,
  disposeWorkspace,
  ownerWritable,
  sha256,
} from './isolation';
import { PYTHON_TESTS, runOracle } from './p0-oracle';

/**
 * Arm P0 (`neutral-python`): the executor sees only the neutral layer and the frozen Python tests,
 * and writes only under `tasks/`. The item loop is `evaluateImplementation`'s; this file holds the
 * parts that differ: workspace, prompt and verification.
 */
export { PYTHON_TESTS };
export const PYTHON_WRITABLE = 'tasks';

/** `entity:Task` -> `test_entity_task`, `method:Task.complete` -> `test_method_task_complete`. */
export const pythonModule = (item: string) =>
  `test_${item.replaceAll(/[:.]/g, '_').toLowerCase()}`;
/** The item's neutral brief, relative to the workspace. */
export const pythonBrief = (item: string) =>
  `neutral/briefs/${briefFileName(item)}`;

/** The two lines of the P0 prompt that name the task (the shared protocol lines follow them). */
export const pythonInstruction = (input: {
  root: string;
  item: string;
  module: string;
}) =>
  `Root atual: ${input.root}.\nImplemente em Python o item ${input.item} descrito em neutral/ (README.md, model.json, briefs/${briefFileName(input.item)}). Escreva somente em tasks/. Os testes em tests/ definem a API; rode python3 -m unittest tests.${input.module} -v.`;

/** `neutral/` (read-only), `tests/` from the snapshot (read-only, without `expected.json`) and an empty `tasks/`. */
export async function preparePythonBaseline(
  source: PreparedSource,
  initial: string,
  destination: string,
): Promise<void> {
  await mkdir(destination);
  await cp(join(initial, 'bundle/neutral'), join(destination, 'neutral'), {
    recursive: true,
  });
  await copyFrozenTests(source, join(destination, 'tests'));
  await mkdir(join(destination, PYTHON_WRITABLE));
}
const copyFrozenTests = (source: PreparedSource, to: string) =>
  cp(join(source.snapshotRoot, PYTHON_TESTS), to, {
    recursive: true,
    filter: (path) => !path.endsWith('expected.json'),
  });

/** The static status with the accepted items marked `done`, so the loop's dependency check works without a CLI. */
export const pythonStatus = (
  status: ProjectStatus,
  done: ReadonlySet<string>,
): ProjectStatus => ({
  ...status,
  items: status.items.map((i) =>
    done.has(i.id) ? { ...i, state: 'done' as const } : i,
  ),
});
export const pythonBriefText = (root: string, item: string) =>
  readFile(join(root, 'bundle', pythonBrief(item)), 'utf8');

interface Expected {
  [module: string]: { sha256: string };
}

/** `tests/` restored from the snapshot; one finding per module whose sha256 differs from `expected.json`. */
async function restoreFrozenTests(
  source: PreparedSource,
  root: string,
): Promise<string[]> {
  const tests = join(root, 'tests');
  await rm(tests, { recursive: true, force: true });
  await copyFrozenTests(source, tests);
  const expected = JSON.parse(
    await readFile(
      join(source.snapshotRoot, PYTHON_TESTS, 'expected.json'),
      'utf8',
    ),
  ) as Expected;
  const findings: string[] = [];
  for (const [name, { sha256: wanted }] of Object.entries(expected)) {
    const found = await readFile(join(tests, `${name}.py`)).then(
      (bytes) => sha256(bytes),
      () => 'missing',
    );
    if (found !== wanted) findings.push(`Frozen test hash mismatch: ${name}`);
  }
  return findings;
}
/**
 * Bytecode under tasks/ is the executor's, not its source: only the .py files run. The copy is the
 * harness's: every directory under tasks/ gets its owner's permissions back first, so a read-only
 * `__pycache__` (the submission's choice) is still removed. A purge that still fails is a finding.
 */
async function purgeBytecode(root: string): Promise<string[]> {
  const tasks = join(root, PYTHON_WRITABLE);
  try {
    await ownerWritable(tasks);
    for (const path of await readdir(tasks, { recursive: true }))
      if (path.split('/').at(-1) === '__pycache__')
        await rm(join(tasks, path), { recursive: true, force: true });
    return [];
  } catch {
    return ['P0 oracle: tasks/__pycache__ could not be removed'];
  }
}

/**
 * Acceptance: the accepted `tasks/` is merged over the baseline's on a staged copy, which replaces the
 * baseline's only when the whole copy worked. A copy that fails (a name that changed between file and
 * folder, say) comes from the submission: a finding, with the baseline untouched.
 */
export async function acceptPythonTasks(
  workspaceRoot: string,
  baseline: string,
): Promise<string[]> {
  const target = join(baseline, PYTHON_WRITABLE);
  const staged = `${target}.next`;
  try {
    await cp(target, staged, { recursive: true, verbatimSymlinks: true });
    await cp(join(workspaceRoot, PYTHON_WRITABLE), staged, {
      recursive: true,
      verbatimSymlinks: true,
    });
  } catch {
    await rm(staged, { recursive: true, force: true });
    return ['P0 acceptance: tasks/ could not be copied into the baseline'];
  }
  await rm(target, { recursive: true, force: true });
  await rename(staged, target);
  return [];
}

/**
 * Guard first: `tasks/` must be a plain directory in the submission, or the finding is returned
 * before any copy or process. Verification copy: `tests/` is restored from the snapshot and every
 * module's sha256 is checked against `expected.json`; every `__pycache__` under `tasks/` is deleted
 * (with `-B`, only the submitted source runs); then the P0 oracle (`p0-oracle.ts`) decides in this
 * process. No certification: the evidence carries only the command.
 */
export async function verifyPython(
  source: PreparedSource,
  submitted: AttemptWorkspace,
  handoff: ItemHandoff,
  options: {
    signal: AbortSignal;
    outDir: string;
    control?: RunOptions['control'];
  },
): Promise<VerificationEvidence> {
  const evidence: VerificationEvidence = {
    ok: false,
    findings: [],
    commands: [],
    itemReport: null,
    executorTests: null,
    referenceTests: null,
  };
  const tasks = await lstat(join(submitted.root, PYTHON_WRITABLE)).catch(
    () => null,
  );
  if (!tasks?.isDirectory()) {
    evidence.findings.push('P0 oracle: tasks/ is missing or not a directory');
    return evidence;
  }
  const workspace = await createAttemptWorkspace(
    source,
    submitted.root,
    'implementation',
  );
  try {
    evidence.findings.push(...(await restoreFrozenTests(source, workspace.root)));
    const purge = await purgeBytecode(workspace.root);
    // Bytecode left in place could run instead of the source: no oracle run.
    if (purge.length) {
      evidence.findings.push(...purge);
      return evidence;
    }
    const signal = options.control?.signal ?? options.signal;
    const { command, findings } = await runOracle({
      workspace,
      item: handoff.item,
      snapshotRoot: source.snapshotRoot,
      evidenceDir: options.outDir,
      signal,
      remainingMs: () => options.control?.remainingMs() ?? 120000,
    });
    evidence.commands.push(command);
    evidence.findings.push(...findings);
    evidence.ok = evidence.findings.length === 0;
    return evidence;
  } finally {
    await disposeWorkspace(workspace);
  }
}
