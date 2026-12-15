import { readFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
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

// One argument of the spawned `bun test` is the name pattern. Linux refuses one over 128 KiB (E2BIG) and a Windows command line is 32767 characters: past this the rule is not checked, and the next ones still are.
const MAX_PATTERN_BYTES = 30_000;

const NAME_FILTER = /^(-t|--test-name-pattern)(=|$)/;

const canNarrow = (command: readonly string[], root: string) =>
  !hasAmbiguousPath(command) &&
  !hasLooseArgument(command, root) &&
  !command.some((a) => NAME_FILTER.test(a));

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

// The mutant and control runs write no project file. `CI=true` makes Bun refuse a new snapshot key and an inline snapshot with no argument instead of writing them; the flags that update snapshots or timings are dropped; coverage (the flags and a `coverage = true` in a bunfig alike) goes to `--coverage-dir=<temp dir>`, which overrides both. The space forms (`--coverage-dir out`) and bundled flags (`-uu`) are not narrowed.
const WRITES_FILES = /^(-u|--update-snapshots|--update-timings|--coverage.*)$/;
const COVERAGE_DIR = '--coverage-dir=';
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
  // The command carries the name pattern: rules with other covering tests need their own control run. The coverage dir is per rule and says nothing about what ran.
  const key = command.filter((a) => !a.startsWith(COVERAGE_DIR)).join('\0');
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
  const scoped = scopedTestCommand(input.command, input.root, files);
  // A path that may be a flag's value, a bare word or a bundled flag leaves the command whole: the covering tests could not be run alone.
  if (!scoped || !canNarrow(input.command, input.root)) return 'not-narrowed';
  const pattern = namePattern(input.covering);
  if (Buffer.byteLength(pattern) > MAX_PATTERN_BYTES) return 'not-narrowed';
  const deadline =
    input.timeoutMs === undefined
      ? undefined
      : performance.now() + input.timeoutMs;
  const dir = await mkdtemp(join(tmpdir(), 'agentic-mutant-'));
  const marker = join(dir, 'applied');
  try {
    // By file and by name: another test of the same file (or one that shares a name) must not run, or an error it schedules could be blamed on a covering test.
    const plain = [
      ...scoped.slice(0, 2),
      '-t',
      pattern,
      `${COVERAGE_DIR}${join(dir, 'coverage')}`,
      ...scoped.slice(2).filter((a) => !WRITES_FILES.test(a)),
    ];
    const command = [
      ...plain.slice(0, 2),
      `--preload=${PRELOAD}`,
      ...plain.slice(2),
    ];
    const run = await runTests(
      command,
      input.root,
      {
        ...NO_WRITES_ENV,
        [MUTANT_ENV]: JSON.stringify({ ranges: input.ranges, marker }),
      },
      input.timeoutMs,
    );
    if (run.timedOut) return 'timeout';
    if (!(await Bun.file(marker).exists())) return 'not-applied';
    return settle(plain, input, run, deadline);
  } finally {
    await rm(dir, { recursive: true, force: true });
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
