import { cp, mkdir, readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import { object } from './adapters/native';
import { sha256 } from './isolation';
import { linesOf } from './value-bill';
import { runFolder, type State } from './value-campaign';
import { closedPath, type ReadersKey } from './value-closed';
import { readJson, writeJson } from './value-evidence';

/**
 * The systems for the readers (#398, section 6 of the design): numbered, with the recorded commands, and with no
 * team name. A reader can still recognise F by its decorators; the key stays in `closed/`.
 */
interface Command {
  tool: unknown;
  input: unknown;
}
/** The tool calls of an output; the CLI may print one more than once. */
function callsIn(stdout: string): Command[] {
  const calls = new Map<unknown, Command>();
  for (const event of linesOf(stdout)) {
    const content =
      event.type === 'assistant' ? object(event.message)?.content : null;
    for (const item of Array.isArray(content) ? content : []) {
      const call = object(item);
      if (call?.type === 'tool_use')
        calls.set(call.id, { tool: call.name, input: call.input });
    }
  }
  return [...calls.values()];
}
const processEnd = z.object({ transport: z.string() });
/** The commands of a run, one list per stage: how many sessions it had would tell the team. */
async function commandsOf(outDir: string) {
  const stages: Record<string, Command[]> = { build: [], change: [] };
  let whole = true;
  for (const id of (await readdir(join(outDir, 'sessions'))).sort()) {
    const folder = join(outDir, 'sessions', id);
    const { transport } = processEnd.parse(
      await readJson(join(folder, 'process.json')),
    );
    whole &&= transport === 'finished';
    const stage = id.split('-')[1]!;
    stages[stage]!.push(
      ...callsIn(await readFile(join(folder, 'stdout.log'), 'utf8')),
    );
  }
  return { whole, ...stages };
}

/** Writes `out` for the readers, and the key apart. `hidden` are the folders whose path is taken out. */
export async function exportSystems(
  folder: string,
  state: State,
  out: string,
  hidden: readonly string[],
): Promise<number> {
  const hide = (value: unknown): unknown =>
    JSON.parse(
      hidden
        .reduce(
          (text, path) => text.replaceAll(path, '<folder>'),
          JSON.stringify(value),
        )
        .replaceAll(/sonnet|haiku/gi, '<model>'),
    );
  // By a hash that only the campaign has: the number says nothing of the team or of the order.
  const places = state.places
    .filter((p) => p.finished)
    .map((p) => ({ ...p, by: sha256(p.finished!.files + p.number) }))
    .sort((a, b) => a.by.localeCompare(b.by));
  await mkdir(out);
  const key: ReadersKey = {};
  for (const [i, { slot, number, finished }] of places.entries()) {
    const system = `S${String(i + 1).padStart(2, '0')}`;
    const outDir = runFolder(folder, number, finished!.attempt);
    for (const [copy, name] of [
      ['build', 'after-the-build'],
      ['change', 'at-the-end'],
    ] as const)
      await cp(join(outDir, copy), join(out, system, name), {
        recursive: true,
        verbatimSymlinks: true,
        filter: (path) => !path.endsWith('/node_modules'),
      });
    await writeJson(
      join(out, system, 'commands.json'),
      hide(await commandsOf(outDir)),
    );
    const { project, arm, run } = slot;
    key[system] = { project, arm, run };
  }
  await mkdir(closedPath(folder), { recursive: true, mode: 0o700 });
  await writeJson(closedPath(folder, 'readers.json'), key);
  return places.length;
}
