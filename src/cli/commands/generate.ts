import { realpath, mkdir, rm } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { analyzeProject } from '../../compiler/compile';
import type { IR } from '../../contracts/ir';
import { DEFAULT_CONVENTIONS, loadConfig, type ModuleConfig } from '../../compiler/config';
import { inside, realInside, replaceFile } from '../../compiler/bundle/index';
import {
  generateModule,
  loadModuleText,
  moduleFiles,
  sourcesOf,
  type CheckOk,
  type GenerateResult,
} from '../../compiler/lang/generate';
import { breakCycles } from '../../compiler/lang/import-cycle';
import {
  checkPair,
  compilerOptionsOf,
  renameModule,
  type RenamePair,
} from '../../compiler/lang/rename';
import { AgenticError, formatCoded } from '../../contracts/codes';
import { parseArgs } from '../args';
import { USAGE } from '../usage';
import type { LangError } from '../../compiler/lang/tokens';

const fail = (message: string): number => {
  console.error(`agentic-ddd: ${message}`);
  return 2;
};

/** Prints the errors of the text of a module; the exit code. */
function reportText(
  module: ModuleConfig,
  errors: readonly LangError[],
): number {
  for (const e of errors)
    console.error(
      `${module.path}/${module.text}:${e.line}:${e.column}: ${formatCoded(e)}`,
    );
  return 1;
}

type Config = Awaited<ReturnType<typeof loadConfig>>;
type Planned = { module: ModuleConfig; result: GenerateResult };

/** The result of every module, or the exit code after printing the first text error: nothing is written yet. */
export async function planModules(
  config: Config,
  ir: IR,
  modules: readonly ModuleConfig[],
  allowRemove: boolean,
): Promise<Planned[] | number> {
  const results: Planned[] = [];
  for (const module of modules) {
    const text = await loadModuleText(config.root, module);
    if (!text.ok) return reportText(module, text.errors);
    const result = generateModule({
      module,
      text,
      codeIR: ir,
      files: await moduleFiles(config.root, module.path),
      allowRemove,
      conventions: config.conventions ?? DEFAULT_CONVENTIONS,
    });
    results.push({ module, result });
  }
  return results;
}

/** Every write and every deletion stays inside its module folder, links resolved (the bundle's guards); all checked before the first one. */
export async function resolveTargets(
  root: string,
  results: readonly Planned[],
) {
  const targets: {
    path: string;
    target: string;
    /** The path of the file itself: a link is deleted, not the file it points to. */
    link: string;
    content?: string;
  }[] = [];
  for (const { module, result } of results) {
    const top = await realpath(resolve(root, module.path));
    const guarded = async (path: string, content?: string) =>
      targets.push({
        path,
        target: await realInside(top, inside(root, path)),
        link: inside(root, path),
        content,
      });
    for (const f of result.write) await guarded(f.path, f.content);
    for (const path of result.remove) await guarded(path);
  }
  return targets;
}

const THEN =
  'then: bun run typecheck and bun run agentic verify <NNNN>; old ids fail there';

function printNext(module: ModuleConfig, result: GenerateResult): void {
  if (result.write.length + result.remove.length + result.removed.length === 0)
    return console.log(`${module.name}: nothing to generate`);
  const draft = `--draft-change ${module.name}-from-text`;
  // Value fields, entity data and method parameters are not in the IR: alone they give no proposal (ADR-0014).
  console.log(
    `next: bun run agentic compile ${result.changed.length > 0 ? draft : `(with ${draft} if a change is still without a proposal)`}`,
  );
  if (result.removed.length > 0) console.log(THEN);
}

/** Resolves every target first, then writes and deletes. */
async function writeAll(
  root: string,
  results: readonly Planned[],
): Promise<void> {
  const targets = await resolveTargets(root, results);
  for (const t of targets) {
    if (t.content === undefined) {
      await rm(t.link);
      console.log(`removed ${t.path}`);
      continue;
    }
    await mkdir(dirname(t.target), { recursive: true });
    await replaceFile(t.target, t.content);
    console.log(`wrote ${t.path}`);
  }
  for (const { module, result } of results) printNext(module, result);
  for (const { result } of results)
    for (const hint of result.hints) console.log(hint);
}

/** The modules with `text` to generate (all, or the one named), or the exit code after printing why not. */
function selectModules(
  config: Config,
  only: string | undefined,
): ModuleConfig[] | number {
  if (only !== undefined && !config.modules.some((m) => m.name === only))
    return fail(`no module "${only}" in agentic.config.ts`);
  const modules = config.modules.filter(
    (m) => m.text !== undefined && (only === undefined || m.name === only),
  );
  return modules.length === 0 ? fail('no module declares `text`') : modules;
}

// --- --rename ---

/** Every value of every `--rename` (the flag repeats; `parseArgs` keeps one value per flag). */
const renamesOf = (args: readonly string[]): string[] =>
  args.filter((_, i) => args[i - 1] === '--rename');

const withoutRenames = (args: readonly string[]): string[] =>
  args.filter((a, i) => a !== '--rename' && args[i - 1] !== '--rename');

const invalid = (message: string): number =>
  fail(formatCoded({ code: 'lang.rename-invalid', message }));

type TextOk = Map<string, CheckOk>;

/** The pairs of `renames`, each with the module that holds the old id, or the exit code after printing why not. */
function pairsByModule(
  modules: readonly ModuleConfig[],
  ir: IR,
  texts: TextOk,
  renames: readonly string[],
): Map<ModuleConfig, RenamePair[]> | number {
  const code = sourcesOf(ir);
  const byModule = new Map<ModuleConfig, RenamePair[]>();
  const taken = new Set<string>();
  for (const arg of renames) {
    const source = code.get(arg.split('=')[0]!);
    const owner = modules.find((m) => source?.startsWith(`${m.path}/`));
    if (owner === undefined)
      return invalid(
        `${arg}: the old id is not in the code of a module with a text`,
      );
    const pair = checkPair(
      arg,
      code,
      sourcesOf(texts.get(owner.name)!.ir),
      taken,
    );
    if (typeof pair === 'string') return invalid(pair);
    taken.add(pair.to);
    byModule.set(owner, [...(byModule.get(owner) ?? []), pair]);
  }
  return byModule;
}

/** The text of every module, or the exit code after printing the first error. */
async function loadTexts(
  root: string,
  modules: readonly ModuleConfig[],
): Promise<TextOk | number> {
  const texts: TextOk = new Map();
  for (const module of modules) {
    const text = await loadModuleText(root, module);
    if (!text.ok) return reportText(module, text.errors);
    texts.set(module.name, text);
  }
  return texts;
}

interface Renamed {
  /** The files the rename changes, ready for `resolveTargets`. */
  readonly plan: Planned[];
  /** Their contents before. */
  readonly before: ReadonlyMap<string, string>;
}

/** The module files after the renames, or the exit code: nothing is written yet. */
async function renameAll(
  config: Config,
  ir: IR,
  modules: readonly ModuleConfig[],
  renames: readonly string[],
): Promise<Renamed | number> {
  const texts = await loadTexts(config.root, modules);
  if (typeof texts === 'number') return texts;
  const pairs = pairsByModule(modules, ir, texts, renames);
  if (typeof pairs === 'number') return pairs;
  const options = compilerOptionsOf(config.root);
  const before = new Map<string, string>();
  const plan: Renamed['plan'] = [];
  for (const [module, list] of pairs) {
    const files = await moduleFiles(config.root, module.path);
    let after: Map<string, string>;
    try {
      const withData = new Set(texts.get(module.name)!.extras.data.keys());
      after = renameModule(files, list, sourcesOf(ir), options, withData);
    } catch (error) {
      if (error instanceof AgenticError) return invalid(error.message);
      throw error;
    }
    const write = [...after]
      .filter(([path, content]) => files.get(path) !== content)
      .map(([path, content]) => ({ path, content }));
    write.forEach((w) => before.set(w.path, files.get(w.path)!));
    plan.push({
      module,
      result: { write, remove: [], changed: [], removed: [], hints: [] },
    });
  }
  return { plan, before };
}

/** The exit code of the child: a missing code, or a signal, is a failure. */
export const exitOf = (code: number | null, signal: string | null): number =>
  code === 0 && !signal ? 0 : code || 1;

/** Runs `generate` in a new process: this one has imported the module files once and would plan over the old names. */
async function generateAgain(args: readonly string[]) {
  const child = Bun.spawn(
    [
      process.execPath,
      Bun.resolveSync('../main', import.meta.dir),
      'generate',
      ...args,
    ],
    { stdout: 'pipe', stderr: 'pipe' },
  );
  const [out, err, code] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  return { out, err, code: exitOf(code, child.signalCode) };
}

/** Puts every file back; one that cannot be written does not stop the others. Returns the paths that failed. */
export async function restoreFiles(
  originals: ReadonlyMap<string, string>,
): Promise<string[]> {
  const settled = await Promise.allSettled(
    [...originals].map(([target, content]) => replaceFile(target, content)),
  );
  return [...originals.keys()].filter(
    (_, i) => settled[i]!.status === 'rejected',
  );
}

/** Writes the renamed files, then plans and writes the rest in a new process; if that refuses, every renamed file goes back. */
async function renameThenGenerate(
  root: string,
  renamed: Renamed,
  args: readonly string[],
): Promise<number> {
  const targets = await resolveTargets(root, renamed.plan);
  const restore = async () => {
    const originals = new Map(
      targets.map((t) => [t.target, renamed.before.get(t.path)!]),
    );
    for (const path of await restoreFiles(originals))
      console.error(`agentic-ddd: could not put ${path} back`);
  };
  try {
    for (const t of targets) await replaceFile(t.target, t.content!);
    const next = await generateAgain(withoutRenames(args));
    if (next.code !== 0) {
      await restore();
      console.error(next.err.trimEnd());
      return next.code;
    }
    for (const t of targets) console.log(`wrote ${t.path}`);
    process.stdout.write(next.out);
    if (!next.out.includes(THEN)) console.log(THEN);
    return 0;
  } catch (error) {
    await restore();
    throw error;
  }
}

async function renameCommand(
  config: Config,
  ir: IR,
  modules: readonly ModuleConfig[],
  renames: readonly string[],
  args: readonly string[],
): Promise<number> {
  const renamed = await renameAll(config, ir, modules, renames);
  return typeof renamed === 'number'
    ? renamed
    : renameThenGenerate(config.root, renamed, args);
}

/** The files of the module whose signatures keep it from loading (import-cycle.ts), mended. */
async function mendedOf(root: string, module: ModuleConfig): Promise<Planned> {
  const mended = breakCycles(await moduleFiles(root, module.path));
  const write = [...mended].map(([path, content]) => ({ path, content }));
  return {
    module,
    result: { write, remove: [], changed: [], removed: [], hints: [] },
  };
}

/** `generate` reads the code by loading it, and classes that import each other may not load: their signatures are mended first. No body changes. */
async function mendCycles(
  root: string,
  modules: readonly ModuleConfig[],
): Promise<void> {
  const plan = await Promise.all(modules.map((m) => mendedOf(root, m)));
  for (const t of await resolveTargets(root, plan.filter((p) => p.result.write.length > 0))) {
    await replaceFile(t.target, t.content!);
    console.log(
      `wrote ${t.path} (it is in an import cycle: its signatures say \`import('...')\`)`,
    );
  }
}

/** A module left out by `--module` is loaded too, and is not written: says when it may be the one that does not load. */
async function hintCycles(
  { root, modules }: Config,
  chosen: readonly ModuleConfig[],
): Promise<void> {
  for (const module of modules.filter((m) => m.text !== undefined)) {
    if (chosen.includes(module)) continue;
    if ((await mendedOf(root, module)).result.write.length > 0)
      console.error(
        `hint: classes of module "${module.name}" import each other and may not load; run generate without --module`,
      );
  }
}

export async function generateCommand(
  args: readonly string[],
): Promise<number> {
  const parsed = parseArgs(args, {
    booleans: ['--allow-remove'],
    values: ['--module', '--rename', '--config'],
    positionals: 0,
  });
  if (typeof parsed === 'string') {
    console.error(`${parsed}\n${USAGE}`);
    return 2;
  }
  const configPath = parsed.values.get('--config') ?? 'agentic.config.ts';
  const early = await loadConfig(configPath);
  const modules = selectModules(early, parsed.values.get('--module'));
  if (typeof modules === 'number') return modules;
  await mendCycles(early.root, modules);
  const { config, ir, errors } = await analyzeProject({ configPath }).catch(
    async (error: unknown) => {
      await hintCycles(early, modules);
      throw error;
    },
  );
  for (const e of errors)
    console.error(`${e.source ?? '-'}: ${formatCoded(e)}`);
  if (errors.length > 0) return 1;
  const renames = renamesOf(args);
  if (renames.length > 0)
    return renameCommand(config, ir, modules, renames, args);
  const results = await planModules(
    config,
    ir,
    modules,
    parsed.flags.has('--allow-remove'),
  );
  if (typeof results === 'number') return results;
  await writeAll(config.root, results);
  return 0;
}
