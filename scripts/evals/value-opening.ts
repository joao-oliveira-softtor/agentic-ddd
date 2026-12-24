import { lstat, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import { object } from './adapters/native';
import { linesOf } from './value-bill';
import { table } from './value-pilot-report';

/**
 * What each session of a run started with, by the raw output of the CLI (#398): `compile` writes a `CLAUDE.md`
 * and an `AGENTS.md` in the project of F, and the prompts say that no file is loaded by itself.
 */
export interface Opening {
  arm: string;
  session: string;
  stage: string;
  step: string;
  model: string;
  /** Everything the model received in its first request; `null` when it made none. */
  firstRequestTokens: number | null;
  promptChars: number;
  /** Of the two files, when the session began; `null` when one of them is not a file. */
  filesBytes: number | null;
  /** The skills and agents that the CLI listed. */
  listed: string[];
}
const FILES = ['CLAUDE.md', 'AGENTS.md'];
const started = z.object({
  id: z.string(),
  stage: z.string(),
  step: z.string(),
  model: z.string(),
  started: z.string(),
  promptChars: z.number(),
  /** The copy of the project as the session began. The runs before #418 do not tell it. */
  from: z.string().optional(),
});
const names = z.array(z.string()).catch([]);
const usage = z.object({
  input_tokens: z.number(),
  cache_creation_input_tokens: z.number(),
  cache_read_input_tokens: z.number(),
});

function openingIn(stdout: string) {
  const events = [...linesOf(stdout)];
  const init = events.find((e) => e.subtype === 'init');
  const first = events.find((e) => e.type === 'assistant');
  const used = usage.safeParse(object(first?.message)?.usage);
  return {
    listed: [...names.parse(init?.skills), ...names.parse(init?.agents)],
    // Zero is an answer that the CLI wrote itself, with no request.
    firstRequestTokens: used.success
      ? used.data.input_tokens +
          used.data.cache_creation_input_tokens +
          used.data.cache_read_input_tokens || null
      : null,
  };
}
/** A session can leave anything under these names, so nothing is opened. */
async function bytesOf(project: string) {
  let bytes = 0;
  for (const name of FILES) {
    const found = await lstat(join(project, name)).catch(() => null);
    if (found && !found.isFile()) return null;
    bytes += found?.size ?? 0;
  }
  return bytes;
}
export async function openingsOf(
  arm: string,
  outDir: string,
): Promise<Opening[]> {
  const sessions = [
    ...linesOf(await readFile(join(outDir, 'sessions.jsonl'), 'utf8')),
  ].flatMap((line) => started.safeParse(line).data ?? []);
  const openings: Opening[] = [];
  for (const [
    i,
    { id, stage, step, model, promptChars, from },
  ] of sessions.entries()) {
    const before = sessions[i - 1];
    // The copy that the runner kept just before.
    const project = join(
      outDir,
      from ??
        (before?.stage === stage
          ? join('sessions', before.id, 'project')
          : `${stage}-start`),
    );
    const stdout = await readFile(
      join(outDir, 'sessions', id, 'stdout.log'),
      'utf8',
    );
    openings.push({
      arm,
      session: id,
      stage,
      step,
      model,
      promptChars,
      filesBytes: await bytesOf(project),
      ...openingIn(stdout),
    });
  }
  return openings;
}

/** Roughly, in a text of ours. */
const tokensIn = (chars: number) => Math.round(chars / 4);
const besidesPrompt = (o: Opening | undefined) =>
  o?.firstRequestTokens == null
    ? null
    : o.firstRequestTokens - tokensIn(o.promptChars);

/**
 * How much more F started with than P in the change, less the same in the build, where neither has the files.
 * Only the sessions that prepare a stage: their prompts have no task inside.
 */
export function extraOfFiles(openings: readonly Opening[]): number | null {
  const at = (arm: string, stage: string) =>
    besidesPrompt(
      openings.find(
        (o) => o.arm === arm && o.stage === stage && o.step === 'prepare',
      ),
    );
  const over = (stage: string) => {
    const [f, p] = [at('F', stage), at('P', stage)];
    return f === null || p === null ? null : f - p;
  };
  const [build, change] = [over('build'), over('change')];
  return build === null || change === null ? null : change - build;
}
const shown = (value: number | null) => (value === null ? '?' : String(value));

export function openingText(openings: readonly Opening[]): string {
  // P has nothing of the framework: what it lists is the CLI's own.
  const own = new Set(
    openings.find((o) => o.arm === 'P' && o.listed.length)?.listed,
  );
  const rows = openings.map((o) => [
    `${o.arm} ${o.session}`,
    o.model,
    shown(o.firstRequestTokens),
    shown(besidesPrompt(o)),
    o.filesBytes === null ? '?' : String(tokensIn(o.filesBytes)),
    o.listed.filter((name) => !own.has(name)).join(', ') || 'none',
  ]);
  return `## What each session of the practice started with

\`compile\` writes a \`CLAUDE.md\` and an \`AGENTS.md\` in the project of F, and no session should load them. The CLI does not say which files it loads, so this compares the sessions that prepare each stage. From the build, where neither team has the files, to the change, F grew **${shown(extraOfFiles(openings))} tokens** more than P, besides the prompts. If the files were loaded, that would be near the tokens of the two files in the row of F that prepares the change.

The last column has the skills and agents that the CLI listed to a session and did not list to P. A "?" is what could not be read. The tokens of the prompts and of the files are estimates, at 4 characters each.

${table(
  [
    'Session',
    'Model',
    'Tokens of the first request',
    'Besides the prompt',
    'The two files',
    'Skills and agents that P does not have',
  ],
  rows,
)}
`;
}
