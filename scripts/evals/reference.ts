import {
  chmod,
  copyFile,
  lstat,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { DEFAULT_OUT, parseJUnit, type TestRun } from '@agentic-ddd/compiler';
import { SNAPSHOT_PATH } from '../../src/compiler/snapshot';
import type {
  AttemptWorkspace,
  CommandEvidence,
  ItemHandoff,
  PreparedSource,
  ProcessResult,
  RunOptions,
  VerificationEvidence,
} from './contracts';
import {
  createAttemptWorkspace,
  disposeWorkspace,
  skillMask,
} from './isolation';
import { workspaceCommand, cliArgv } from './commands';
import { readTree, type TreeEntry } from './audit';
import { TUTORIALS, type Benchmark, type TutorialItem } from './tutorials';
import { BUNDLE_SOURCE } from './bundle-baseline';
import { readPrivateFile } from './private-files';
import { OUTPUT_LIMIT_BYTES } from './process';

export { ORACLE_CASES } from './tutorials';
type Tree = Awaited<ReturnType<typeof readTree>>;
// What `agentic compile` writes with the B0 config (default outputs, no mirrors) and its MCP snapshot.
const COMPILE_OUTPUTS = [...Object.values(DEFAULT_OUT), dirname(SNAPSHOT_PATH)];
/** A path `agentic compile` may change: one of its outputs or inside one. */
export const compileOutput = (path: string) =>
  COMPILE_OUTPUTS.some((p) => path === p || path.startsWith(`${p}/`));
/** A path present in one tree only, or whose kind, content or mode changed. */
const differs = (a: TreeEntry | undefined, b: TreeEntry | undefined) =>
  !a || !b
    ? a !== b
    : a.kind !== b.kind || a.hash !== b.hash || a.mode !== b.mode;
/** Paths whose kind, content or mode differ between two trees, except the allowed ones. */
export function mutatedPaths(
  before: Tree,
  after: Tree,
  allowed: (path: string) => boolean,
): string[] {
  return [...new Set([...before.keys(), ...after.keys()])].filter(
    (path) => !allowed(path) && differs(before.get(path), after.get(path)),
  );
}
const MUTATED = 'Verifier workspace mutated by submitted code: ';
// Bun prints this summary last; a run left early has none of its own.
const SUMMARY = /(?:^|\n)Ran (\d+) tests? across \d+ files?\./g;
const multiset = (names: readonly string[]) => [...names].sort().join('\n');

export function testRunOf(
  result: ProcessResult,
  xml: string,
  expected?: readonly string[],
): TestRun {
  const cases = parseJUnit(xml);
  const valid =
    /<testsuites?\b/.test(xml) && /<\/testsuites?>\s*$/.test(xml.trim());
  const ran = [...result.stderr.matchAll(SUMMARY)].at(-1)?.[1];
  const incomplete =
    result.transport !== 'finished' ||
    !valid ||
    !cases.length ||
    /(?:^|\n)# Unhandled error between tests\b/.test(result.stderr) ||
    (result.exitCode !== 0 && !cases.some((c) => c.status === 'failed')) ||
    Number(ran) !== cases.length ||
    (expected !== undefined &&
      multiset(cases.map((c) => c.name)) !== multiset(expected));
  return {
    exitCode: result.exitCode ?? 1,
    cases,
    ...(incomplete
      ? { collectionError: 'JUnit missing, invalid or incomplete' }
      : {}),
  };
}
/** True when an entry is at `path`, without following a link. */
const exists = (path: string) =>
  lstat(path).then(
    () => true,
    (error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT') return false;
      throw error;
    },
  );
/**
 * Removes a JUnit outfile before its run; true when one was already there. Submitted code ran in
 * this copy, so a check or removal that fails is its act (D31): a finding, and the outfile counts
 * as planted.
 */
async function clearOutfile(
  root: string,
  path: string,
  findings: string[],
): Promise<boolean> {
  try {
    const existed = await exists(path);
    await rm(path, { force: true, recursive: true });
    return existed;
  } catch {
    findings.push(MUTATED + relative(root, path));
    return true;
  }
}
/** Oráculo privado verde: coletado por inteiro e sem caso reprovado. */
export const oracleGreen = (v: VerificationEvidence | null) =>
  !!v?.referenceTests &&
  !v.referenceTests.collectionError &&
  v.referenceTests.exitCode === 0 &&
  v.referenceTests.cases.length > 0 &&
  v.referenceTests.cases.every((c) => c.status === 'passed');
const PLANTED = { collectionError: 'JUnit output existed before the run' };
const NOT_PLACED: TestRun = {
  exitCode: 1,
  cases: [],
  collectionError: 'Hidden oracle not placed: the verifier copy was mutated',
};
/** 5 gates, ou 6 quando o sexto é o T (matriculas). */
export const gateCountValid = (gates: readonly { id: string }[]) =>
  gates.length === 5 || (gates.length === 6 && gates.some((g) => g.id === 'T'));

/**
 * B0: source coordinates end up in generated files, so the copy is compiled before the gates. Compile
 * runs submitted code: outside its own outputs, the copy must still be the audited tree. Returns the
 * compiled tree, or null when the copy cannot be read.
 */
async function compileCopy(
  record: (name: string, argv: readonly string[]) => Promise<CommandEvidence>,
  workspace: AttemptWorkspace,
  audited: Tree,
  snapshot: () => Promise<Tree | null>,
  findings: string[],
): Promise<Tree | null> {
  const compiled = await record('compile', cliArgv(workspace, ['compile']));
  if (
    compiled.result.transport !== 'finished' ||
    compiled.result.exitCode !== 0
  )
    findings.push('agentic compile failed in the verifier copy');
  const after = await snapshot();
  for (const path of after ? mutatedPaths(audited, after, compileOutput) : [])
    findings.push(MUTATED + path);
  return after;
}
/**
 * The hidden oracle's files at `path` for the workspace `root`, read from this repository. The bundle
 * has no in-memory adapter: B0 writes one next to the oracle, and the oracle's import is the only
 * text that changes.
 */
export async function oracleFiles(
  template: string,
  root: string,
  path: string,
  bundle: boolean,
): Promise<[string, string][]> {
  const toWorkspace = (text: string) => text.replaceAll('__WORKSPACE__', root);
  if (!bundle) return [[path, toWorkspace(template)]];
  const adapter = await readFile(
    resolve(
      import.meta.dir,
      '../../',
      BUNDLE_SOURCE,
      'oracle/in-memory-task.repository.ts.txt',
    ),
    'utf8',
  );
  return [
    [join(dirname(path), 'in-memory-task.repository.ts'), toWorkspace(adapter)],
    [
      path,
      toWorkspace(
        template.replaceAll(
          '__WORKSPACE__/app/infrastructure/in-memory-task.repository',
          '__WORKSPACE__/.eval-reference/in-memory-task.repository',
        ),
      ),
    ],
  ];
}
/**
 * Creates `.eval-reference` in the copy with the oracle's files. False, with a finding, when an entry
 * was already there (planted by the executor suite; not deleted, it may be unwritable) or the copy
 * refused the check or a write (D31: submitted code ran there, so the refusal is its act).
 */
async function placeOracle(
  dir: string,
  files: readonly [string, string][],
  findings: string[],
): Promise<boolean> {
  try {
    if (!(await exists(dir))) {
      await mkdir(dir);
      for (const [path, text] of files) await writeFile(path, text);
      return true;
    }
  } catch {
    // Refused: same finding as a planted entry.
  }
  findings.push(MUTATED + '.eval-reference');
  return false;
}
/**
 * D32: every verifier command starts in the copy's root, and the tree scan does not list the root
 * itself. A mode the submitted code left there is a finding; the root gets its starting mode back so
 * the next command, the oracle and the final scan can still run.
 */
async function restoreRoot(root: string, mode: number, findings: string[]) {
  if ((await lstat(root)).mode === mode) return;
  findings.push(MUTATED + '.');
  await chmod(root, mode);
}
/** Runs the placed oracle (`bun`: the test command without its reporter); the JUnit is kept as evidence. */
async function runOracle(
  record: (
    name: string,
    argv: readonly string[],
    readOnly: readonly string[],
  ) => Promise<CommandEvidence>,
  root: string,
  bun: readonly string[],
  readOnly: readonly string[],
  evidenceDir: string,
  expected: readonly string[],
  findings: string[],
): Promise<TestRun> {
  const outfile = join(root, '.reference-junit.xml');
  // The executor suite ran in this workspace and may have left it there.
  const planted = await clearOutfile(root, outfile, findings);
  const oracle = await record(
    'reference-tests',
    [...bun, '--reporter=junit', `--reporter-outfile=${outfile}`],
    readOnly,
  );
  const xml = await readPrivateFile(root, outfile, OUTPUT_LIMIT_BYTES).catch(
    () => '',
  );
  await writeFile(join(evidenceDir, 'reference-junit.xml'), xml);
  return {
    ...testRunOf(oracle.result, xml, expected),
    ...(planted ? PLANTED : {}),
  };
}
export async function verifySubmission(
  source: PreparedSource,
  submitted: AttemptWorkspace,
  handoff: ItemHandoff,
  options: {
    signal: AbortSignal;
    outDir?: string;
    control?: RunOptions['control'];
    benchmark?: Benchmark;
    /** The items the run plans (`planItems`); the tutorial's own when absent. */
    items?: readonly TutorialItem[];
    /** B0: the bodies grow, so the copy is compiled first and the oracle gets its repository injected. */
    bundle?: boolean;
  },
): Promise<VerificationEvidence> {
  const tutorial = TUTORIALS[options.benchmark ?? 'tasks'];
  const bundle = options.bundle === true;
  const workspace = await createAttemptWorkspace(
    source,
    submitted.root,
    'implementation',
    skillMask(source, bundle),
  );
  const rootMode = (await lstat(workspace.root)).mode;
  const evidenceDir =
    options.outDir ?? join(source.root, 'verification-evidence');
  const runOptions = { ...options, outDir: evidenceDir, real: false };
  const evidence: VerificationEvidence = {
    ok: false,
    findings: [],
    commands: [],
    itemReport: null,
    executorTests: null,
    referenceTests: null,
  };
  let originalTree = await readTree(submitted.root);
  const snapshot = () =>
    readTree(workspace.root).catch((error: unknown) => {
      evidence.findings.push(`Unsafe verifier workspace: ${String(error)}`);
      return null;
    });
  let guardDir: string | undefined;
  const record = async (
    name: string,
    argv: readonly string[],
    readOnly: readonly string[] = [],
  ) => {
    const command = await workspaceCommand(
      workspace,
      name,
      argv,
      runOptions,
      join(evidenceDir, name),
      readOnly,
    );
    evidence.commands.push(command);
    await restoreRoot(workspace.root, rootMode, evidence.findings);
    return command;
  };
  try {
    // Outside the workspace and mounted read-only, so submitted code cannot
    // edit it. The empty config keeps Bun from reading a bunfig.toml the
    // executor suite may plant in the workspace, whose preload would run first.
    guardDir = await mkdtemp(join(tmpdir(), 'eval-guard-'));
    const guard = join(guardDir, 'preload-guard.ts');
    const config = join(guardDir, 'bunfig.toml');
    await copyFile(join(import.meta.dir, 'preload-guard.ts'), guard);
    await writeFile(config, '');
    if (bundle) {
      const after = await compileCopy(
        record,
        workspace,
        originalTree,
        snapshot,
        evidence.findings,
      );
      if (!after) return evidence;
      originalTree = after;
    }
    const verify = await record(
      'verify-item',
      cliArgv(workspace, [
        'verify',
        '--item',
        handoff.item,
        '--spec-hash',
        handoff.specHash,
        '--json',
      ]),
    );
    try {
      const report = JSON.parse(
        verify.result.stdout,
      ) as VerificationEvidence['itemReport'];
      if (
        !report ||
        report.item !== handoff.item ||
        !['done', 'failed'].includes(report.status) ||
        !gateCountValid(report.gates)
      )
        throw Error('invalid gates');
      evidence.itemReport = report;
    } catch {
      evidence.findings.push('Individual verify produced no valid gate report');
    }
    if (
      verify.result.transport !== 'finished' ||
      verify.result.exitCode !== 0 ||
      evidence.itemReport?.status !== 'done'
    )
      evidence.findings.push('Individual verify did not certify done');
    const junit = join(workspace.root, '.executor-junit.xml');
    const plantedExecutor = await clearOutfile(
      workspace.root,
      junit,
      evidence.findings,
    );
    const executor = await record(
      'executor-tests',
      [
        process.execPath,
        'test',
        `--config=${config}`,
        `--preload=${guard}`,
        '--reporter=junit',
        `--reporter-outfile=${junit}`,
      ],
      [guardDir],
    );
    const xml = await readPrivateFile(
      workspace.root,
      junit,
      OUTPUT_LIMIT_BYTES,
    ).catch(() => '');
    await writeFile(join(evidenceDir, 'executor-junit.xml'), xml);
    evidence.executorTests = {
      ...testRunOf(executor.result, xml),
      ...(plantedExecutor ? PLANTED : {}),
    };
    if (
      evidence.executorTests.collectionError ||
      executor.result.exitCode !== 0 ||
      evidence.executorTests.cases.some((c) => c.status !== 'passed')
    )
      evidence.findings.push('Executor suite did not pass completely');
    for (const criterion of handoff.criteria)
      if (
        !evidence.executorTests.cases.some(
          (c) =>
            c.status === 'passed' &&
            c.covers.includes(`criterion:0001/${criterion.id}`),
        )
      )
        evidence.findings.push(
          `Missing executor coverage: criterion:0001/${criterion.id}`,
        );
    // Hidden oracle is added only after the executor suite; it carries no covers declarations.
    const assignment = (options.items ?? tutorial.items).find(
      (i) => i.id === handoff.item,
    )!;
    const template = await readFile(
      resolve(
        import.meta.dir,
        '../../',
        tutorial.referenceDir,
        assignment.test.split('/').at(-1)! + '.txt',
      ),
      'utf8',
    );
    const referenceDir = join(workspace.root, '.eval-reference');
    const referencePath = join(referenceDir, 'behavior.test.ts');
    const files = await oracleFiles(
      template,
      workspace.root,
      referencePath,
      bundle,
    );
    // Without the oracle in place only its run is skipped: it counts as not collected.
    evidence.referenceTests = (await placeOracle(
      referenceDir,
      files,
      evidence.findings,
    ))
      ? await runOracle(
          record,
          workspace.root,
          [
            process.execPath,
            'test',
            `--config=${config}`,
            `--preload=${guard}`,
            referencePath,
          ],
          [referenceDir, guardDir],
          evidenceDir,
          tutorial.oracleCases[handoff.item] ?? [],
          evidence.findings,
        )
      : NOT_PLACED;
    if (
      evidence.referenceTests.collectionError ||
      evidence.referenceTests.exitCode !== 0 ||
      evidence.referenceTests.cases.some((c) => c.status !== 'passed')
    )
      evidence.findings.push(
        `Private behavior oracle failed for criteria ${handoff.criteria.map((c) => c.id).join(', ')}: ${
          evidence.referenceTests.collectionError ??
          evidence.referenceTests.cases
            .filter((c) => c.status !== 'passed')
            .map((c) => c.name)
            .join('; ')
        }`,
      );
    const compile = await record(
      'compile-check',
      cliArgv(workspace, ['compile', '--check']),
    );
    if (
      compile.result.transport !== 'finished' ||
      compile.result.exitCode !== 0
    )
      evidence.findings.push('Generated files / compile --check diverged');
    const finalTree = await snapshot();
    if (!finalTree) return evidence;
    for (const path of mutatedPaths(
      originalTree,
      finalTree,
      (p) =>
        p === '.executor-junit.xml' ||
        p === '.reference-junit.xml' ||
        p === '.eval-reference' ||
        p.startsWith('.eval-reference/'),
    ))
      evidence.findings.push(MUTATED + path);
    evidence.ok = evidence.findings.length === 0;
    return evidence;
  } finally {
    await disposeWorkspace(workspace);
    if (guardDir) await rm(guardDir, { recursive: true, force: true });
  }
}
