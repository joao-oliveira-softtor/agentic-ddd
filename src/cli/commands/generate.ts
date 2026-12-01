import { readdir, readFile, realpath, mkdir, rm } from 'node:fs/promises';
import { dirname, join, posix, resolve } from 'node:path';
import { analyzeProject } from '../../compiler/compile';
import type { IR } from '../../contracts/ir';
import { DEFAULT_CONVENTIONS, type ModuleConfig } from '../../compiler/config';
import { inside, realInside, replaceFile } from '../../compiler/bundle/index';
import {
  generateModule,
  loadModuleText,
  type GenerateResult,
} from '../../compiler/lang/generate';
import { formatCoded } from '../../contracts/codes';
import { parseArgs } from '../args';
import { USAGE } from '../usage';

const fail = (message: string): number => {
  console.error(`agentic-ddd: ${message}`);
  return 2;
};

/** The .ts files of the module folder, by path relative to the root. */
async function moduleFiles(
  root: string,
  modulePath: string,
): Promise<Map<string, string>> {
  const names = await readdir(resolve(root, modulePath), {
    recursive: true,
  }).catch(() => []);
  const files = new Map<string, string>();
  for (const name of names.filter((n) => n.endsWith('.ts'))) {
    const path = posix.join(modulePath, name.split('\\').join('/'));
    files.set(path, await readFile(join(root, path), 'utf8').catch(() => ''));
  }
  return files;
}

type Config = Awaited<ReturnType<typeof analyzeProject>>['config'];
type Planned = { module: ModuleConfig; result: GenerateResult };

/** The result of every module, or the exit code after printing the first text error: nothing is written yet. */
async function planModules(
  config: Config,
  ir: IR,
  modules: readonly ModuleConfig[],
  allowRemove: boolean,
): Promise<Planned[] | number> {
  const results: Planned[] = [];
  for (const module of modules) {
    const text = await loadModuleText(config.root, module);
    if (!text.ok) {
      for (const e of text.errors)
        console.error(
          `${module.path}/${module.text}:${e.line}:${e.column}: ${formatCoded(e)}`,
        );
      return 1;
    }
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

function printNext(module: ModuleConfig, result: GenerateResult): void {
  if (result.write.length + result.remove.length + result.removed.length === 0)
    return console.log(`${module.name}: nothing to generate`);
  console.log(
    `next: bun run agentic compile --draft-change ${module.name}-from-text`,
  );
  if (result.removed.length > 0)
    console.log(
      'then: bun run typecheck and bun run agentic verify <NNNN>; old ids fail there',
    );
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

export async function generateCommand(
  args: readonly string[],
): Promise<number> {
  const parsed = parseArgs(args, {
    booleans: ['--allow-remove'],
    values: ['--module', '--config'],
    positionals: 0,
  });
  if (typeof parsed === 'string') {
    console.error(`${parsed}\n${USAGE}`);
    return 2;
  }
  const { config, ir, errors } = await analyzeProject({
    configPath: parsed.values.get('--config') ?? 'agentic.config.ts',
  });
  const modules = selectModules(config, parsed.values.get('--module'));
  if (typeof modules === 'number') return modules;
  for (const e of errors)
    console.error(`${e.source ?? '-'}: ${formatCoded(e)}`);
  if (errors.length > 0) return 1;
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
