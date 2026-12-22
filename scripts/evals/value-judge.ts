import { randomUUID } from 'node:crypto';
import { cp, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { match, P } from 'ts-pattern';
import { z } from 'zod';
import type { ProcessResult } from './contracts';
import { sandboxCommand, sha256 } from './isolation';
import { parseReplies } from './p0-protocol';
import { runProcess, verifierInfraError } from './process';
import type { Score } from './value-record';

/**
 * The judge of the value measurement (#361): which rules a finished system obeys. The submitted code
 * runs in a closed area, one process per rule, and only answers; the comparison is made here.
 */

/**
 * A whole text (or key) such as `$ana` names an identifier: each draw gives it a new value. The values
 * sort as the names do, so a case about another order must not name them in the order it expects.
 */
const DRAWN = /"\$[a-z][\w-]*"/gi;
/** What an operation must answer. Fields the case does not name are not compared; lists are, whole. */
const expected = z.discriminatedUnion('ok', [
  z.strictObject({ ok: z.literal(true), value: z.json().optional() }),
  z.strictObject({ ok: z.literal(false), error: z.string().min(1) }),
]);
export const step = z.strictObject({
  call: z.string().min(1),
  input: z.record(z.string(), z.json()),
  /** Without it the call only prepares the next ones. */
  expect: expected.optional(),
});
/** Calls on one new system. */
const testCase = z
  .array(step)
  .refine((steps) => steps.some((s) => s.expect), 'a case must check a call');
const rule = z.strictObject({
  id: z.string().regex(/^[A-Za-z][\w-]*$/),
  /** When the rule is in force. A rule the change alters is two rules: one `build`, one `final`. */
  stage: z.enum(['build', 'final', 'both']),
  acts: z.array(testCase).min(1),
  doesNotAct: z.array(testCase).min(1),
});
const ruleList = z
  .array(rule)
  .min(1)
  .refine(
    (rules) => new Set(rules.map((r) => r.id)).size === rules.length,
    'rule ids must be unique',
  );
export type Rule = z.infer<typeof rule>;
type Step = z.infer<typeof step>;
type Json = z.infer<ReturnType<typeof z.json>>;

export const parseRules = (value: unknown): Rule[] => ruleList.parse(value);
export const inForce = (rules: readonly Rule[], stage: 'build' | 'final') =>
  rules.filter((r) => r.stage === stage || r.stage === 'both');

/** What the driver receives for one call: never the rule, the kind of case or what is expected. */
export interface Request {
  id: string;
  call: string;
  input: Record<string, Json>;
}

/** The case with its identifiers drawn. */
function withIdentifiers(steps: readonly Step[]): Step[] {
  const text = JSON.stringify(steps);
  const names = [...new Set(text.match(DRAWN))].sort();
  const ids = names.map(() => JSON.stringify(randomUUID())).sort();
  return JSON.parse(text.replace(DRAWN, (name) => ids[names.indexOf(name)]!));
}
const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const agrees = (want: unknown, got: unknown): boolean =>
  match(want)
    .with(
      P.array(P._),
      (items) =>
        Array.isArray(got) &&
        got.length === items.length &&
        items.every((item, i) => agrees(item, got[i])),
    )
    .when(
      isObject,
      (fields) =>
        isObject(got) &&
        Object.entries(fields).every(
          ([key, item]) => Object.hasOwn(got, key) && agrees(item, got[key]),
        ),
    )
    .otherwise((scalar) => scalar === got);

/** One reading of a rule: the calls to make, and whether the answers obey it. */
export function draw(rule: Rule): {
  requests: Request[][];
  /** Throws when the harness, not the submission, failed. */
  obeyed: (result: ProcessResult) => boolean;
} {
  // By hash: the order is the same in every reading and says nothing about which cases act.
  const ordered = [...rule.acts, ...rule.doesNotAct]
    .map((steps) => ({ steps, hash: sha256(JSON.stringify(steps)) }))
    .sort((a, b) => a.hash.localeCompare(b.hash));
  let calls = 0;
  const cases = ordered.map(({ steps }) =>
    withIdentifiers(steps).map((s) => ({ ...s, id: String(++calls) })),
  );
  return {
    requests: cases.map((steps) =>
      steps.map(({ id, call, input }) => ({ id, call, input })),
    ),
    obeyed: (result) => {
      const steps = cases.flat();
      const { started, replies, findings } = parseReplies(
        // Two lines past the last answer are enough to refuse a flood without reading it.
        result.stdout.split('\n', steps.length + 3).join('\n'),
        steps.map((s) => s.id),
      );
      // Before the handshake no submitted code has run, and only the harness cancels.
      if (
        !started ||
        result.transport === 'cancelled' ||
        verifierInfraError(result)
      )
        throw Error(
          `value judge: ${rule.id} was not read: ${result.transport} ${result.diagnostic ?? result.stderr}`,
        );
      return (
        result.transport === 'finished' &&
        findings.length === 0 &&
        steps.every(({ id, expect }) => {
          const reply = replies.get(id)!;
          return !expect || ('ok' in reply && agrees(expect, reply.ok));
        })
      );
    },
  };
}

export const RULE_TIMEOUT_MS = 10_000;
/** Bun takes the decorator mode from the working folder; the framework needs this one. */
const TSCONFIG = JSON.stringify({
  compilerOptions: {
    experimentalDecorators: true,
    emitDecoratorMetadata: true,
  },
});
/** Private memory of each process, in KiB: about 2 GB, of which Bun itself takes more than half. */
const MEMORY_LIMIT = 2_000_000;
const DRIVER = ['value-driver.ts', 'value-reply.ts'];
export interface JudgeInput {
  /** The system's folder: `src/app.ts` exports `createApp`. */
  submission: string;
  /** The rules in force at the stage of that system. */
  rules: readonly Rule[];
  /** Folders outside it that it links to, such as its dependencies. */
  readOnly?: readonly string[];
  /** Outside the submission. Each rule leaves here what was asked and what was answered. */
  evidenceDir: string;
  signal: AbortSignal;
  timeoutMs?: number;
}
async function obeys(rule: Rule, input: JudgeInput): Promise<boolean> {
  const { requests, obeyed } = draw(rule);
  // The closed area has only physical paths: a link would look like an empty system.
  const submission = await realpath(input.submission);
  // The working folder is ours: Bun would run a `bunfig.toml` or `.env` of the project before the driver.
  const root = await mkdtemp(join(tmpdir(), 'eval-value-'));
  try {
    for (const file of DRIVER)
      await cp(join(import.meta.dir, file), join(root, file));
    await writeFile(join(root, 'tsconfig.json'), TSCONFIG);
    const asked = join(root, 'requests.json');
    await writeFile(asked, JSON.stringify(requests));
    const app = join(submission, 'src/app.ts');
    const evidenceDir = join(input.evidenceDir, rule.id);
    const argv = await sandboxCommand(
      // `skills` is the mode whose working folder is read-only.
      { root, configPath: '', baseline: '', frameworkRoot: '', mode: 'skills' },
      // The answers get the original stdout; what the submission prints goes to stderr.
      [
        'sh',
        '-c',
        `ulimit -d ${MEMORY_LIMIT}; exec 3>&1 1>&2 bun "$@"`,
        'sh',
        join(root, DRIVER[0]!),
        app,
        asked,
      ],
      {
        network: false,
        framework: false,
        extraReadOnly: [submission, ...(input.readOnly ?? [])],
      },
    );
    const result = await runProcess(
      {
        argv,
        cwd: root,
        env: { PATH: '/tools:/usr/bin:/bin', HOME: '/home/eval' },
        timeoutMs: input.timeoutMs ?? RULE_TIMEOUT_MS,
        evidenceDir,
      },
      { signal: input.signal },
    );
    await cp(asked, join(evidenceDir, 'requests.json'));
    return obeyed(result);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}
/** Whether the system obeys each rule. Throws when the harness, not the system, failed. */
export async function judgeSystem(input: JudgeInput): Promise<Score> {
  const score: Score = {};
  for (const rule of input.rules) score[rule.id] = await obeys(rule, input);
  return score;
}
