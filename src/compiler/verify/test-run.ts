import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseCovers } from '@agentic-ddd/testing';
import { run } from '../bundle/candidate';

export const VERIFY_ENV = 'AGENTIC_DDD_VERIFY';

export type TestStatus = 'passed' | 'failed' | 'skipped';

export interface TestCaseResult {
  readonly name: string;
  readonly file: string;
  readonly line: number;
  readonly status: TestStatus;
  readonly covers: string[];
}

export interface TestRun {
  readonly emptySuite?: boolean;
  readonly collectionError?: string;
  /** The run died or Bun printed an unhandled error: its result says nothing about the tests. */
  readonly crashed?: true;
  /** The run hit its deadline and was killed (only a run given one). */
  readonly timedOut?: true;
  readonly exitCode: number;
  readonly cases: TestCaseResult[];
}

const NAMED: Readonly<Record<string, string>> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
};
// Document order: a `<testsuite>` opens a file or a `describe`, a `<testcase>` is a test. A `<testsuites` root does not match (`\b`).
const TOKEN =
  /<testsuite\b([^>]*?)(\/)?>|<\/testsuite>|<testcase\b([^>]*?)(?:\/>|>([\s\S]*?)<\/testcase>)/g;
const ATTRIBUTE = /(\w+)="([^"]*)"/g;

export function unescapeXml(text: string): string {
  return text.replace(
    /&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi,
    (_match, entity: string) => {
      if (/^#x/i.test(entity))
        return String.fromCodePoint(Number.parseInt(entity.slice(2), 16));
      if (entity.startsWith('#'))
        return String.fromCodePoint(Number(entity.slice(1)));
      return NAMED[entity.toLowerCase()] ?? '';
    },
  );
}

/** Where a case sits in the JUnit nesting. Kept off `TestCaseResult` so that type, and everything `verify --item` and the evals harness serialize, keep the keys of main. */
export interface CaseScope {
  /** Labels of the enclosing `describe`s, outermost first (what `bun test -t` joins). */
  readonly labels: readonly string[];
  /** One id per enclosing `describe` (its order in the document), unique within one run. */
  readonly ids: readonly number[];
}

const scopes = new WeakMap<TestCaseResult, CaseScope>();

/** The `describe` nesting of a case parsed from JUnit; empty for a case built by hand. */
export const scopeOf = (c: TestCaseResult): CaseScope =>
  scopes.get(c) ?? { labels: [], ids: [] };

const attributesOf = (text: string): Record<string, string> =>
  Object.fromEntries(
    [...text.matchAll(ATTRIBUTE)].map((a) => [a[1]!, unescapeXml(a[2]!)]),
  );

function caseOf(attrs: string, body: string): TestCaseResult {
  const attributes = attributesOf(attrs);
  const status: TestStatus = /<(failure|error)\b/.test(body)
    ? 'failed'
    : /<skipped\b/.test(body)
      ? 'skipped'
      : 'passed';
  const name = attributes.name ?? '';
  return {
    name,
    file: attributes.file ?? '',
    line: Number(attributes.line ?? 0),
    status,
    covers: parseCovers(name),
  };
}

export function parseJUnit(xml: string): TestCaseResult[] {
  const cases: TestCaseResult[] = [];
  // Open `<testsuite>`s: the first is the file, the rest are `describe`s.
  const open: { id: number; label: string }[] = [];
  let next = 0;
  for (const match of xml.matchAll(TOKEN)) {
    if (match[0].startsWith('</')) open.pop();
    else if (match[0].startsWith('<testsuite')) {
      if (!match[2])
        open.push({ id: next++, label: attributesOf(match[1]!).name ?? '' });
    } else {
      const result = caseOf(match[3]!, match[4] ?? '');
      const describes = open.slice(1);
      scopes.set(result, {
        labels: describes.map((d) => d.label),
        ids: describes.map((d) => d.id),
      });
      cases.push(result);
    }
  }
  return cases;
}

const UNHANDLED_ERROR = /(?:^|\n)# Unhandled error between tests\b/;
// Bun 1.4.2+744846f84 prints `error: 0 test files matching` when no test file
// exists; other builds print `Ran 0 tests across N file(s).` or `No tests found!`.
const EMPTY_SUITE_PHRASES: readonly RegExp[] = [
  /(?:^|\n)No tests found!/,
  /(?:^|\n)Ran 0 tests across \d+ files?\./,
  /(?:^|\n)error: 0 test files matching /,
];

export function isEmptySuite(run: {
  readonly stderr: string;
  readonly cases: readonly TestCaseResult[];
}): boolean {
  return (
    run.cases.length === 0 &&
    !UNHANDLED_ERROR.test(run.stderr) &&
    EMPTY_SUITE_PHRASES.some((phrase) => phrase.test(run.stderr))
  );
}

// With a deadline, `run` kills the whole process tree and does not wait for a grandchild that holds the pipes; without one the spawn is the plain one, so a base run keeps its old interrupt behavior.
async function execute(
  args: string[],
  cwd: string,
  env: Record<string, string>,
  timeoutMs: number | undefined,
): Promise<{ exitCode: number; stderr: string; timedOut?: true }> {
  if (timeoutMs !== undefined) {
    const result = await run(args, cwd, { env, timeoutMs });
    return {
      exitCode: result.code ?? 1,
      stderr: result.stderr,
      ...(result.timedOut ? { timedOut: true as const } : {}),
    };
  }
  const proc = Bun.spawn(args, {
    cwd,
    env,
    stdout: 'ignore',
    stderr: 'pipe',
  });
  // Drain concurrently: a large suite can fill the pipe before exiting.
  const stderr = new Response(proc.stderr).text();
  return { exitCode: await proc.exited, stderr: await stderr };
}

// What the run says about itself, from its JUnit file and stderr.
function summarize(exitCode: number, stderr: string, xml: string): TestRun {
  const cases = parseJUnit(xml);
  const valid =
    /<testsuites?\b/.test(xml) && /<\/testsuites?>\s*$/.test(xml.trim());
  // Bun omits import/setup errors from JUnit, even when other tests pass.
  const unhandled = UNHANDLED_ERROR.test(stderr);
  const crashed = !valid || unhandled;
  const incomplete =
    crashed || (exitCode !== 0 && !cases.some((c) => c.status === 'failed'));
  const emptySuite = isEmptySuite({ stderr, cases });
  return {
    exitCode,
    cases,
    ...(emptySuite ? { emptySuite: true } : {}),
    ...(crashed ? { crashed: true as const } : {}),
    ...(incomplete || emptySuite
      ? {
          collectionError:
            'JUnit collection is missing, invalid or incomplete; cannot verify completion',
        }
      : {}),
  };
}

export async function runTests(
  command: readonly string[],
  cwd: string,
  env: Record<string, string> = {},
  timeoutMs?: number,
): Promise<TestRun> {
  const dir = await mkdtemp(join(tmpdir(), 'agentic-verify-'));
  const outfile = join(dir, 'junit.xml');
  try {
    const { exitCode, stderr, timedOut } = await execute(
      [...command, '--reporter=junit', `--reporter-outfile=${outfile}`],
      cwd,
      { ...process.env, [VERIFY_ENV]: '1', ...env },
      timeoutMs,
    );
    const xml = await readFile(outfile, 'utf8').catch(() => '');
    return {
      ...summarize(exitCode, stderr, xml),
      ...(timedOut ? { timedOut } : {}),
    };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
