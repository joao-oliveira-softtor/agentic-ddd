import { existsSync, lstatSync, readFileSync } from 'node:fs';
import { mkdtemp, rm, rmdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { findDecoratedClass, findMethod } from '../ast';
import type { IR } from '../ir';
import {
  runTests,
  scopeOf,
  type TestCaseResult,
  type TestRun,
} from './test-run';
import {
  hasAmbiguousPath,
  coverageOnInBunfig,
  hasLooseArgument,
  posix,
  scopedTestCommand,
} from './test-scope';

/** What the mutant of a rule says. Only `killed` is silent; every other outcome is a warning that says what was not checked. */
export type MutantOutcome =
  | 'killed'
  | 'survived'
  | 'not-applied'
  | 'not-found'
  | 'unsupported'
  | 'not-narrowed'
  | 'out-of-reach'
  | 'timeout'
  | 'crashed'
  | 'inconclusive'
  | 'budget'
  | 'base-failed'
  | 'error';

export interface MutationRange {
  readonly file: string;
  readonly start: number;
  readonly end: number;
}

type Owner = { readonly source: string };

// `arquivo:linha` do IR; o arquivo é relativo à raiz.
function classOf(
  root: string,
  owner: Owner,
  method: (c: ts.ClassDeclaration) => ts.MethodDeclaration | null,
): MutationRange | null {
  const at = owner.source.lastIndexOf(':');
  const file = resolve(root, owner.source.slice(0, at));
  const sf = ts.createSourceFile(
    file,
    readFileSync(file, 'utf8'),
    ts.ScriptTarget.Latest,
    true,
  );
  const cls = findDecoratedClass(sf, Number(owner.source.slice(at + 1)));
  const body = cls && method(cls)?.body;
  return body ? { file, start: body.getStart(sf), end: body.getEnd() } : null;
}

// Empty when the owner is in the IR but no body was found in the source.
const ranges = (found: (MutationRange | null)[]) =>
  found.filter((r): r is MutationRange => r !== null);

type Entity = IR['entities'][number];

const bodyOf = (root: string, entity: Entity, m: Entity['methods'][number]) =>
  classOf(root, entity, (c) => findMethod(c, m.name, m.static));
const executeOf = (root: string, useCase: Owner) =>
  classOf(root, useCase, (c) => findMethod(c, 'execute'));

function methodTargets(ir: IR, root: string, id: string) {
  const entity = ir.entities.find((e) => e.methods.some((m) => m.id === id));
  const m = entity?.methods.find((x) => x.id === id);
  return entity && m ? ranges([bodyOf(root, entity, m)]) : [];
}

function useCaseTargets(ir: IR, root: string, id: string) {
  const u = ir.useCases.find((x) => x.id === id);
  return ranges(u ? [executeOf(root, u)] : []);
}

function invariantTargets(
  ir: IR,
  root: string,
  id: string,
): MutationRange[] | null {
  const entity = ir.entities.find((e) => e.invariants.some((i) => i.id === id));
  const inv = entity?.invariants.find((i) => i.id === id);
  if (entity && inv)
    return ranges(
      entity.methods
        .filter((m) => inv.on === null || m.id === inv.on)
        .map((m) => bodyOf(root, entity, m)),
    );
  const u = ir.useCases.find((x) => x.invariants?.some((i) => i.id === id));
  if (u) return ranges([executeOf(root, u)]);
  // A value object's invariant has no body by design; an id with no owner at all is a missing body.
  return ir.valueObjects?.some((v) => v.invariants.some((i) => i.id === id))
    ? null
    : [];
}

// Onde mutar o corpo que implementa a regra `id`; null se a regra não tem corpo por desenho (operator, valueobject, value-object invariant); [] se o dono não está no IR ou o corpo não foi achado.
export function mutationTargets(
  ir: IR,
  root: string,
  id: string,
): MutationRange[] | null {
  if (id.startsWith('method:')) return methodTargets(ir, root, id);
  if (id.startsWith('usecase:')) return useCaseTargets(ir, root, id);
  if (id.startsWith('invariant:')) return invariantTargets(ir, root, id);
  return null;
}

export const MUTANT_ENV = 'AGENTIC_DDD_MUTANT';

/** Total time all the mutant runs of one `verify` may take; a rule whose turn comes after it is not checked. A manager's choice, recorded in ADR-0016. */
export const EXERCISE_BUDGET_MS = 10_000;

// `.ts` no repo, `.js` no pacote (o tsc emite src/compiler/** em dist/compiler/**).
const PRELOAD = fileURLToPath(
  new URL(
    `./mutant-preload${import.meta.url.endsWith('.ts') ? '.ts' : '.js'}`,
    import.meta.url,
  ),
);

const caseKey = (c: TestCaseResult) => `${c.file}:${c.line}:${c.name}`;

// `test.each` rows share one key: a count per key, so a passing row does not stand for the others.
const passedPerKey = (cases: readonly TestCaseResult[]) => {
  const counts = new Map<string, number>();
  for (const c of cases)
    if (c.status === 'passed')
      counts.set(caseKey(c), (counts.get(caseKey(c)) ?? 0) + 1);
  return counts;
};

// What `bun test -t` matches: the labels of the enclosing `describe`s (outermost first) and the test name, joined by a space.
const fullName = (c: TestCaseResult) =>
  [...scopeOf(c).labels, c.name].join(' ');

const escapeRegExp = (text: string) =>
  text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** One regex that matches exactly the full names of the covering cases. */
export const namePattern = (covering: readonly TestCaseResult[]): string =>
  `^(?:${[...new Set(covering.map((c) => escapeRegExp(fullName(c))))].join('|')})$`;

// A Windows command line is 32767 characters in all, and Linux refuses one argument over 128 KiB (E2BIG): past this the rule is not checked, and the next ones still are.
const MAX_COMMAND_BYTES = 30_000;

// An upper bound of the Windows command line: Windows quotes an argument (2 quotes and a space) and writes `"` as `\"` and a `\` before it as `\\`, so each one counts twice.
const commandSize = (command: readonly string[]) =>
  command.reduce(
    (total, arg) =>
      total + Buffer.byteLength(arg) + 3 + (arg.match(/["\\]/g)?.length ?? 0),
    0,
  );

// A name filter, and a config file or working directory (which can switch coverage on where the check does not look): the covering tests could not be run alone.
const NOT_NARROWABLE_FLAG =
  /^(-[tc]|--test-name-pattern(=|$)|--config(=|$)|--cwd(=|$))/;

const canNarrow = (command: readonly string[], root: string) =>
  !coverageOnInBunfig(root) &&
  !hasAmbiguousPath(command) &&
  !hasLooseArgument(command) &&
  !command.some((a) => NOT_NARROWABLE_FLAG.test(a));

// A case that was not asked for shows that something else was loaded or ran. A non-covering case that ran, or one in a file with no covering case, means another file's code ran. A skipped one in a covering file is fine if every `describe` around it also holds a covering case: its body is the covering test's own setup (ADR-0016); the body of any other `describe` ran for nothing.
function notNarrowed(
  mutant: readonly TestCaseResult[],
  wanted: ReadonlyMap<string, number>,
  files: ReadonlySet<string>,
): boolean {
  const own = new Set(
    mutant.filter((c) => wanted.has(caseKey(c))).flatMap((c) => scopeOf(c).ids),
  );
  return mutant.some(
    (c) =>
      !files.has(c.file) ||
      (!wanted.has(caseKey(c)) &&
        (c.status !== 'skipped' || !scopeOf(c).ids.every((id) => own.has(id)))),
  );
}

// A covering case that failed is the only kill; every covering key passing as often as in the base run is a survivor; anything else (a case missing or skipped, no failure) says nothing.
function judge(
  covering: readonly TestCaseResult[],
  mutant: readonly TestCaseResult[],
): 'killed' | 'survived' | 'inconclusive' | 'not-narrowed' {
  const wanted = new Map<string, number>();
  for (const c of covering)
    wanted.set(caseKey(c), (wanted.get(caseKey(c)) ?? 0) + 1);
  if (notNarrowed(mutant, wanted, new Set(covering.map((c) => c.file))))
    return 'not-narrowed';
  if (mutant.some((c) => c.status === 'failed' && wanted.has(caseKey(c))))
    return 'killed';
  const passed = passedPerKey(mutant);
  return [...wanted].every(([key, n]) => (passed.get(key) ?? 0) >= n)
    ? 'survived'
    : 'inconclusive';
}

// The mutant and control runs refuse or drop most of Bun's own writes (the header-only or empty .snap is removed afterwards) (a test's own writes happen again, as in the base run). `CI=true` makes Bun refuse a new snapshot key and an inline snapshot with no argument instead of writing them; the flags that update snapshots, timings or coverage are dropped. A bunfig with `coverage = true` beats the command line (Bun writes the report where the bunfig says), so it is not narrowed, and neither are the space forms (`--coverage-dir out`) and bundled flags (`-uu`).
const WRITES_FILES = /^(-u|--update-snapshots|--update-timings|--coverage.*)$/;
const NO_WRITES_ENV = { CI: 'true' };

/** Control runs of one `exerciseRules` call, by command (covering files and names): the same covering tests are run once. */
type Controls = Map<string, Promise<TestRun>>;

// A kill only counts if the covering tests pass alone and unmutated: a test that fails when its file runs alone (shared state, test order) would "kill" every mutant.
async function confirmKill(
  command: readonly string[],
  input: { root: string; covering: readonly TestCaseResult[] },
  controls: Controls,
  deadline: number | undefined,
): Promise<MutantOutcome> {
  const left =
    deadline === undefined ? undefined : deadline - performance.now();
  if (left !== undefined && left <= 0) return 'timeout';
  // The command carries the name pattern: rules with other covering tests need their own control run.
  const key = command.join('\0');
  const control =
    controls.get(key) ?? runTests(command, input.root, NO_WRITES_ENV, left);
  controls.set(key, control);
  const run = await control;
  if (run.timedOut) return 'timeout';
  if (run.crashed) return 'crashed';
  const verdict = judge(input.covering, run.cases);
  if (verdict === 'not-narrowed') return verdict;
  return verdict === 'survived' ? 'killed' : 'inconclusive';
}

// A non-zero exit alone (a coverage threshold, a preload) says nothing: only a failing covering case kills, and a dead run is not a result.
async function settle(
  plain: readonly string[],
  input: {
    root: string;
    covering: readonly TestCaseResult[];
    controls?: Controls;
  },
  run: TestRun,
  deadline: number | undefined,
): Promise<MutantOutcome> {
  const verdict = judge(input.covering, run.cases);
  if (verdict === 'killed')
    return confirmKill(plain, input, input.controls ?? new Map(), deadline);
  return run.crashed ? 'crashed' : verdict;
}

// Bun creates `__snapshots__/<file>.snap` (header only, or 0 bytes if the run dies first) when a test reaches `toMatchSnapshot()` for the first time, and `CI=true` does not stop that. Note what exists next to the covering files before the runs, so only what they made is removed.
type Snapshot = {
  dir: string;
  snap: string;
  hadDir: boolean;
  hadSnap: boolean;
};

// `lstat`, not `stat`: a broken link existed, and nothing follows it.
const existsInAnyForm = (path: string) => {
  try {
    lstatSync(path);
    return true;
  } catch {
    return false;
  }
};

function snapshotsBefore(root: string, files: readonly string[]): Snapshot[] {
  const snaps = new Map<string, Snapshot>();
  for (const f of files) {
    const file = resolve(root, f);
    const dir = join(dirname(file), '__snapshots__');
    const snap = join(dir, `${basename(file)}.snap`);
    snaps.set(snap, {
      dir,
      snap,
      hadDir: existsInAnyForm(dir),
      hadSnap: existsInAnyForm(snap),
    });
  }
  return [...snaps.values()];
}

// What Bun writes (checked with Bun 1.4.5) when a test reaches `toMatchSnapshot()` with `CI=true`: only this line.
const BUN_SNAPSHOT_HEADER =
  '// Bun Snapshot v1, https://bun.sh/docs/test/snapshots\n';

// A `.snap` that is a broken link: Bun would follow it and write the target, which would stay.
const isBrokenLink = (path: string) => {
  try {
    return lstatSync(path).isSymbolicLink() && !existsSync(path);
  } catch {
    return false;
  }
};

// A .snap that Bun made is the header and nothing else, or empty (a run that died after `toMatchSnapshot()` leaves 0 bytes); anything more was written by someone else.
const isBunsOwnSnapshot = (snap: string) => {
  try {
    const text = readFileSync(snap, 'utf8');
    return text === '' || text === BUN_SNAPSHOT_HEADER;
  } catch {
    return false;
  }
};

// A missing path or a folder that still holds something is not a failure; any other error is.
const ignorable = (e: unknown) =>
  ['ENOENT', 'ENOTEMPTY', 'EEXIST', 'ENOTDIR'].includes(
    (e as NodeJS.ErrnoException).code ?? '',
  );

// Removes only what this run made, except the limits listed in ADR-0016: the header-only or empty `.snap`, and a `__snapshots__` that was not there and is now empty. A removal that fails does not stop the others; the first failure is thrown at the end (the check then says `error`).
async function removeNewSnapshots(snapshots: readonly Snapshot[]) {
  const failures: unknown[] = [];
  const attempt = async (remove: () => Promise<unknown>) => {
    try {
      await remove();
    } catch (e) {
      if (!ignorable(e)) failures.push(e);
    }
  };
  for (const { dir, snap, hadDir, hadSnap } of snapshots) {
    if (!hadSnap && isBunsOwnSnapshot(snap))
      await attempt(() => rm(snap, { force: true }));
    // Only a folder the run made: on a read-only project there is none, and `rmdir` of a missing path gives EROFS, not ENOENT.
    if (!hadDir && existsInAnyForm(dir)) await attempt(() => rmdir(dir));
  }
  if (failures.length > 0) throw failures[0];
}

// The covering tests alone, by file and by name; `plain` is that command, `command` adds the preload. Null when they could not be run alone.
function narrowedCommands(
  input: {
    command: readonly string[];
    root: string;
    covering: readonly TestCaseResult[];
  },
  files: readonly string[],
) {
  const scoped = scopedTestCommand(input.command, input.root, files);
  // A path that may be a flag's value, a bare word or a bundled flag leaves the command whole: the covering tests could not be run alone.
  if (!scoped || !canNarrow(input.command, input.root)) return null;
  // By file and by name: another test of the same file (or one that shares a name) must not run, or an error it schedules could be blamed on a covering test.
  const plain = [
    ...scoped.slice(0, 2),
    '-t',
    namePattern(input.covering),
    ...scoped.slice(2).filter((a) => !WRITES_FILES.test(a)),
  ];
  const command = [
    ...plain.slice(0, 2),
    `--preload=${PRELOAD}`,
    ...plain.slice(2),
  ];
  return { plain, command };
}

/** Roda os testes que cobrem a regra com os corpos-alvo esvaziados, só em memória. */
export async function runMutant(input: {
  command: readonly string[];
  root: string;
  covering: readonly TestCaseResult[];
  ranges: readonly MutationRange[];
  timeoutMs?: number;
  controls?: Controls;
}): Promise<MutantOutcome> {
  // Only a direct `bun test` takes the preload; `bun run test` would start another process.
  if (input.command[1] !== 'test') return 'unsupported';
  const files = [...new Set(input.covering.map((c) => posix(c.file)))];
  const commands = narrowedCommands(input, files);
  if (!commands) return 'not-narrowed';
  const { plain, command } = commands;
  const deadline =
    input.timeoutMs === undefined
      ? undefined
      : performance.now() + input.timeoutMs;
  let dir: string | undefined;
  let snapshots: Snapshot[] = [];
  try {
    dir = await mkdtemp(join(tmpdir(), 'agentic-mutant-'));
    snapshots = snapshotsBefore(input.root, files);
    if (snapshots.some((s) => isBrokenLink(s.snap))) return 'not-narrowed';
    const marker = join(dir, 'applied');
    const mutantEnv = JSON.stringify({ ranges: input.ranges, marker });
    // The environment block has the same OS limits as the arguments.
    if (commandSize([...command, mutantEnv]) > MAX_COMMAND_BYTES)
      return 'not-narrowed';
    const run = await runTests(
      command,
      input.root,
      { ...NO_WRITES_ENV, [MUTANT_ENV]: mutantEnv },
      input.timeoutMs,
    );
    if (run.timedOut) return 'timeout';
    if (!(await Bun.file(marker).exists())) return 'not-applied';
    // `await`: the control run is part of this call, and the cleanup comes after it.
    return await settle(plain, input, run, deadline);
  } finally {
    // The snapshot cleanup first: a failing `rm` of the temporary folder must not skip it.
    try {
      await removeNewSnapshots(snapshots);
    } finally {
      if (dir) await rm(dir, { recursive: true, force: true });
    }
  }
}

const baseFailed = (tests: TestRun, covering: readonly TestCaseResult[]) =>
  Boolean(tests.collectionError) || covering.some((c) => c.status !== 'passed');

/** An outcome for every rule in `ids` that has covering tests; a rule without any is left to `verify.rule-untested`. */
export async function exerciseRules(input: {
  ir: IR;
  root: string;
  command: readonly string[];
  ids: readonly string[];
  tests: TestRun;
  /** Total time for all the mutant runs; defaults to `EXERCISE_BUDGET_MS`. */
  budgetMs?: number;
  /** Filled as the rules are done, so a throw leaves the outcomes already produced. */
  outcomes?: Map<string, MutantOutcome>;
}): Promise<Map<string, MutantOutcome>> {
  const outcomes = input.outcomes ?? new Map<string, MutantOutcome>();
  const controls: Controls = new Map();
  const budget = input.budgetMs ?? EXERCISE_BUDGET_MS;
  let started: number | undefined;
  for (const id of input.ids) {
    const covering = input.tests.cases.filter((c) => c.covers.includes(id));
    if (covering.length === 0) continue;
    if (baseFailed(input.tests, covering)) {
      outcomes.set(id, 'base-failed');
      continue;
    }
    const ranges = mutationTargets(input.ir, input.root, id);
    if (ranges === null) {
      outcomes.set(id, 'out-of-reach');
      continue;
    }
    if (ranges.length === 0) {
      outcomes.set(id, 'not-found');
      continue;
    }
    started ??= performance.now();
    const left = budget - (performance.now() - started);
    outcomes.set(
      id,
      left <= 0
        ? 'budget'
        : await runMutant({
            command: input.command,
            root: input.root,
            covering,
            ranges,
            timeoutMs: left,
            controls,
          }),
    );
  }
  return outcomes;
}
