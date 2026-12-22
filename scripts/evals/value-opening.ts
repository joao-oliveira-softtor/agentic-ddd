import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import { object } from './adapters/native';
import { linesOf } from './value-bill';
import { readIfThere } from './value-evidence';
import { table } from './value-pilot-report';

/**
 * What each session of a run started with, by the raw output of the CLI (#398): `compile` writes a `CLAUDE.md`
 * and an `AGENTS.md` in the project of F, and the prompts say that no file is loaded by itself.
 */
export interface Opening {
  arm: string;
  session: string;
  model: string;
  /** Everything the model received in its first request; `null` when it made none. */
  firstRequestTokens: number | null;
  promptChars: number;
  /** Of the two files, when the session began. */
  filesChars: number;
  /** The skills and agents that the CLI listed. */
  listed: string[];
}
const FILES = ['CLAUDE.md', 'AGENTS.md'];
const started = z.object({
  id: z.string(),
  stage: z.string(),
  model: z.string(),
  started: z.string(),
  promptChars: z.number(),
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
    firstRequestTokens: used.success
      ? used.data.input_tokens +
        used.data.cache_creation_input_tokens +
        used.data.cache_read_input_tokens
      : null,
  };
}
export async function openingsOf(
  arm: string,
  outDir: string,
): Promise<Opening[]> {
  const sessions = [
    ...linesOf(await readFile(join(outDir, 'sessions.jsonl'), 'utf8')),
  ].flatMap((line) => started.safeParse(line).data ?? []);
  const openings: Opening[] = [];
  for (const [i, { id, stage, model, promptChars }] of sessions.entries()) {
    const before = sessions[i - 1];
    // The copy that the runner kept just before.
    const project =
      before?.stage === stage
        ? join(outDir, 'sessions', before.id, 'project')
        : join(outDir, `${stage}-start`);
    let filesChars = 0;
    for (const name of FILES)
      filesChars += (await readIfThere(join(project, name)))?.length ?? 0;
    const stdout = await readFile(
      join(outDir, 'sessions', id, 'stdout.log'),
      'utf8',
    );
    openings.push({
      arm,
      session: id,
      model,
      promptChars,
      filesChars,
      ...openingIn(stdout),
    });
  }
  return openings;
}

/** Roughly, in a text of ours. */
const tokensIn = (chars: number) => Math.round(chars / 4);
export function openingText(openings: readonly Opening[]): string {
  // What the CLI lists by itself.
  const own = new Set(openings[0]?.listed);
  const rows = openings.map((o) => {
    const { firstRequestTokens: tokens } = o;
    return [
      `${o.arm} ${o.session}`,
      o.model,
      String(tokens ?? '-'),
      tokens === null ? '-' : String(tokens - tokensIn(o.promptChars)),
      String(tokensIn(o.filesChars)),
      o.listed.filter((name) => !own.has(name)).join(', ') || 'none',
    ];
  });
  return `## What each session of the practice started with

\`compile\` writes a \`CLAUDE.md\` and an \`AGENTS.md\` in the project of F, and no session should load them. If one did, "besides the prompt" would be higher than in the sessions of the same model that began without the two files, by about the tokens of the files. The best to compare are the "work" sessions of F and P, whose prompts are nearly the same. A name in the last column was listed to that session and not to the first one. The tokens of the prompt and of the files are estimates, at 4 characters each.

${table(
  [
    'Session',
    'Model',
    'Tokens of the first request',
    'Besides the prompt',
    'The two files',
    'Skills and agents not in the first session',
  ],
  rows,
)}
`;
}
