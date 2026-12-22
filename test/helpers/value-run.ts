import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  createScriptedAdapter,
  type ScriptedAction,
} from '../../scripts/evals/adapters/scripted';
import {
  emptyUsage,
  type AdapterRequest,
  type EvalAdapter,
  type ModelUsage,
  type Usage,
} from '../../scripts/evals/contracts';
import { loadPricing } from '../../scripts/evals/pricing';
import { PROVISIONAL_PROMPTS } from '../../scripts/evals/value-prompts';
import {
  runProject,
  type RunInput,
  type RunResult,
} from '../../scripts/evals/value-runner';
import {
  loadDocuments,
  prepareStarters,
  type Starters,
} from '../../scripts/evals/value-starters';
import { frozenSource } from './evals';

/** Runs of the value measurement (#364) with a scripted model, for its tests. */
export const SAMPLE = join(import.meta.dir, '../../evals/value-sample');
export const sandboxed =
  process.platform === 'linux' && Boolean(Bun.which('bwrap'));
export const HAIKU = 'claude-haiku-5-5';
export const SONNET = 'claude-sonnet-5-5';

const temps: string[] = [];
export const temp = async (name: string) => {
  const dir = await mkdtemp(join(tmpdir(), `eval-value-${name}-`));
  temps.push(dir);
  return dir;
};
export const removeTemps = async () => {
  for (const dir of temps.splice(0))
    await rm(dir, { recursive: true, force: true });
};

export const tokens = (output: number): ModelUsage => ({
  uncachedInputTokens: 1000,
  cacheWriteInputTokens: 0,
  cacheReadInputTokens: 0,
  outputTokens: output,
});
export const usage = (model: string, output: number): Usage => ({
  ...emptyUsage(),
  byModel: { [model]: tokens(output) },
});

/** A session that runs a script inside its closed area, as a model with a shell would. */
export const act = (
  script: string,
  rest: Partial<ScriptedAction> = {},
): ScriptedAction => ({ argv: ['sh', '-c', script], ...rest });
export const write = (path: string, text: string) =>
  `mkdir -p "$(dirname '${path}')"; cat > '${path}' <<'EOF'\n${text}\nEOF\n`;

export interface Played {
  result: RunResult;
  requests: AdapterRequest[];
  outDir: string;
  /** What a session printed, by the end of its name. */
  said(session: string): Promise<string>;
}
export interface Stand {
  starters: Starters;
  /** Plays a run; a session past the end of the script fails at once and costs nothing. */
  run(script: ScriptedAction[], options?: Partial<RunInput>): Promise<Played>;
  close(): Promise<void>;
}
export async function openStand(): Promise<Stand> {
  const { source, cleanup } = await frozenSource();
  const starters = await prepareStarters(source);
  const documents = await loadDocuments(SAMPLE);
  const pricing = await loadPricing();
  return {
    starters,
    async run(script, options = {}) {
      const scripted = createScriptedAdapter(script);
      const requests: AdapterRequest[] = [];
      const adapter: EvalAdapter = {
        probe: () => scripted.probe(),
        run: (request, control) => {
          requests.push(request);
          return scripted.run(request, control);
        },
      };
      const outDir = options.outDir ?? join(await temp('out'), 'run');
      const result = await runProject({
        arm: 'S',
        project: 'sample',
        run: 1,
        documents,
        starters,
        adapter,
        prompts: PROVISIONAL_PROMPTS,
        pricing,
        outsideFailure: () => Promise.resolve(null),
        signal: new AbortController().signal,
        ...options,
        outDir,
      });
      return {
        result,
        requests,
        outDir,
        said: (session) => {
          const { id } = requests.find((r) => r.id.endsWith(session))!;
          return readFile(join(outDir, 'sessions', id, 'stdout.log'), 'utf8');
        },
      };
    },
    async close() {
      await starters.dispose();
      await cleanup();
      await removeTemps();
    },
  };
}
export const recordOf = ({ result }: Pick<Played, 'result'>) => {
  if (result.status !== 'finished') throw Error(result.cause);
  return result.record;
};
