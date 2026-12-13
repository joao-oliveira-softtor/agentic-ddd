import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { AgenticError, type ErrorCode } from '../ir';
import {
  statusFromEvidence,
  stateContext,
  type StateContext,
} from '../project-state';
import type { ProjectStatus, WorkItemStatus } from '../state';
import { IGNORED_TEST_PATH } from '../static-tests';
import {
  RULE_PREFIXES,
  exerciseFinding,
  type Finding,
  type GateResult,
} from './gates';
import { mutationTargets, runMutant } from './exercise';
import { hasTacticalElements, tacticalGate } from './tactical';
import {
  commandCode,
  commandMessage,
  runCommand,
  type CommandRun,
} from './run-command';
import { runTests, type TestRun } from './test-run';
import { posix, scopedTestCommand } from './test-scope';

export interface ItemVerifyOptions {
  readonly configPath: string;
  readonly item: string;
  readonly specHash: string;
}
export interface ItemVerifyReport {
  readonly item: string;
  readonly status: 'done' | 'failed';
  readonly gates: GateResult[];
}

// Wider than readStaticTests on purpose: searching the text needs no parser;
// `_test`/`_spec` are Bun's other test file names.
const TEST_FILES = '**/*{.,_}{test,spec}.{ts,tsx,js,jsx,mts,cts,mjs,cjs}';
const NO_EVIDENCE: TestRun = { cases: [], exitCode: 0 };

/** Obligation ids of the item and of everything it depends on, directly or not. */
export function closureObligations(
  items: readonly Pick<WorkItemStatus, 'id' | 'dependsOn' | 'obligations'>[],
  id: string,
): string[] {
  const byId = new Map(items.map((i) => [i.id, i]));
  const seen = new Set<string>();
  const visit = (current: string): void => {
    const item = byId.get(current);
    if (!item || seen.has(current)) return;
    seen.add(current);
    item.dependsOn.forEach(visit);
  };
  visit(id);
  return [...seen].flatMap((i) => byId.get(i)!.obligations);
}

/**
 * Test files under `root`, of any extension, that quote one of the obligation
 * ids or list it in a literal `[covers: a, b]` title. Reading the text instead
 * of the syntax tree also finds `test.each`, computed titles and `test`
 * re-exported from a helper.
 */
export async function testFilesFor(
  root: string,
  obligations: readonly string[],
): Promise<string[]> {
  const quoted = obligations.flatMap((id) => [
    `'${id}'`,
    `"${id}"`,
    `\`${id}\``,
    ` ${id},`,
    ` ${id}]`,
  ]);
  const files: string[] = [];
  for await (const scanned of new Bun.Glob(TEST_FILES).scan({
    cwd: root,
    onlyFiles: true,
  }))
    if (!IGNORED_TEST_PATH.test(posix(scanned))) files.push(posix(scanned));
  const texts = await Promise.all(
    files.map((file) => readFile(join(root, file), 'utf8')),
  );
  return files
    .filter((_, i) => quoted.some((q) => texts[i]!.includes(q)))
    .sort();
}

/** Status judged only by the tests that quote the item's or its dependencies' obligations. */
async function scopedStatus(
  context: StateContext,
  id: string,
): Promise<{ report: ProjectStatus; evidence: TestRun }> {
  const { root, verify } = context.project.config;
  const declared = statusFromEvidence(context, NO_EVIDENCE, 'static');
  const files = await testFilesFor(
    root,
    closureObligations(declared.items, id),
  );
  const command = scopedTestCommand(verify.test, root, files);
  const evidence = command ? await runTests(command, root) : NO_EVIDENCE;
  if (evidence.collectionError)
    throw new AgenticError('verify.collection-error', evidence.collectionError);
  return { report: statusFromEvidence(context, evidence), evidence };
}

export const typecheckFindings = (
  run: CommandRun,
  command: readonly string[],
  source: string | null,
): Finding[] =>
  run.exitCode === 0
    ? []
    : [
        {
          code: commandCode(run, 'verify.item-typecheck-failed'),
          message: commandMessage('typecheck', run),
          fix: `run ${command.join(' ')} and fix it`,
          source,
        },
      ];

/** I4: each rule of the item whose covering tests all passed must fail when its body is emptied. */
async function exerciseFindings(
  context: StateContext,
  item: WorkItemStatus,
  evidence: TestRun,
): Promise<Finding[]> {
  const { ir, config } = context.project;
  const found: Finding[] = [];
  for (const id of item.obligations) {
    if (!RULE_PREFIXES.some((prefix) => id.startsWith(prefix))) continue;
    const covering = evidence.cases.filter((c) => c.covers.includes(id));
    if (covering.length === 0 || covering.some((c) => c.status !== 'passed'))
      continue;
    const ranges = mutationTargets(ir, config.root, id);
    if (!ranges) continue;
    const outcome = await runMutant({
      command: config.verify.test,
      root: config.root,
      covering,
      ranges,
    });
    const finding = exerciseFinding(id, outcome, item.source);
    if (finding) found.push(finding);
  }
  return found;
}

export async function verifyItem(
  options: ItemVerifyOptions,
): Promise<ItemVerifyReport> {
  const context = await stateContext(options.configPath);
  const { report, evidence } = await scopedStatus(context, options.item);
  const item = report.items.find((i) => i.id === options.item);
  if (!item)
    throw new AgenticError(
      'state.item-not-found',
      `work item ${options.item} not found`,
    );
  const findings = (
    code: ErrorCode,
    messages: string[],
    fix: string,
  ): Finding[] =>
    messages
      .sort()
      .map((message) => ({ code, message, fix, source: item.source }));
  const gate = (
    id: GateResult['id'],
    name: string,
    findings: Finding[],
    warnings: Finding[] = [],
  ): GateResult => ({
    id,
    name,
    status: findings.length ? 'failed' : 'passed',
    findings,
    warnings,
  });
  const command = context.project.config.verify.commands.find(
    (c) => c.name === 'typecheck',
  )?.command ?? ['bun', 'run', 'typecheck'];
  const typecheck = await runCommand(command, context.project.config.root);
  const exercised =
    typecheck.exitCode === 0
      ? await exerciseFindings(context, item, evidence)
      : [];
  // A mutant that could not be loaded only warns (ADR-0016 D4): it proves nothing about the tests.
  const notApplied = exercised.filter(
    (f) => f.code === 'verify.rule-mutant-not-applied',
  );
  const gates = [
    gate(
      'I1',
      'Dependencies',
      findings(
        'verify.item-dependency-not-done',
        item.blockedBy.map((id) => `${id} is not done`),
        'finish the dependencies with packet and verify --item',
      ),
    ),
    gate(
      'I2',
      'Implementation',
      findings(
        'verify.item-not-implemented',
        item.baseState === 'declared'
          ? ['body still contains notImplemented() or execute is missing']
          : [],
        `implement the body of ${item.id}`,
      ),
    ),
    gate(
      'I3',
      'Specification',
      findings(
        'verify.item-spec-hash-mismatch',
        item.specHash !== options.specHash
          ? ['specHash differs from the current specification']
          : [],
        `restore the declaration or request a new packet ${item.id}`,
      ),
    ),
    gate(
      'I4',
      'Obligations',
      [
        ...findings(
          'verify.item-obligation-untested',
          item.missingObligations.map((id) => `${id} has no test`),
          'create tests with covers for the obligations',
        ),
        ...item.unsuccessfulTests.map((t) => ({
          code: 'verify.item-test-unsuccessful' as const,
          message: `test ${t.status}: ${t.name}`,
          source: `${t.file}:${t.line}`,
          fix: 'fix the code or the test until it passes',
        })),
        ...exercised.filter((f) => !notApplied.includes(f)),
      ],
      notApplied,
    ),
    gate('I5', 'Typecheck', typecheckFindings(typecheck, command, item.source)),
  ];
  const { ir, registry, config } = context.project;
  const target = (() => {
    switch (item.id.slice(0, item.id.indexOf(':'))) {
      case 'entity':
        return { kind: 'entity', records: registry.entities } as const;
      case 'valueobject':
        return { kind: 'valueobject', records: registry.valueObjects } as const;
      default:
        return null;
    }
  })();
  if (target && hasTacticalElements(ir)) {
    const { kind, records } = target;
    const name = item.id.slice(item.id.indexOf(':') + 1);
    const record = records.find((r) => r.target.name === name);
    gates.push(
      gate(
        'T',
        'Tactical',
        record
          ? tacticalGate({
              ir,
              record,
              root: config.root,
              owner: item.id,
              kind,
            })
          : [
              {
                code: 'verify.tactical-class-missing' as const,
                message: `T: class ${name} not found in the registry`,
                fix: 'check the decorator on the source line',
                source: item.source,
              },
            ],
      ),
    );
  }
  return {
    item: item.id,
    status: gates.every((g) => g.status === 'passed') ? 'done' : 'failed',
    gates,
  };
}
