import { readdir, readFile, realpath, mkdir } from 'node:fs/promises';
import { dirname, join, posix, resolve } from 'node:path';
import { analyzeProject } from '../../compiler/compile';
import { DEFAULT_CONVENTIONS } from '../../compiler/config';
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

export async function generateCommand(
  args: readonly string[],
): Promise<number> {
  const parsed = parseArgs(args, {
    booleans: [],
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
  const only = parsed.values.get('--module');
  if (only !== undefined && !config.modules.some((m) => m.name === only))
    return fail(`no module "${only}" in agentic.config.ts`);
  const modules = config.modules.filter(
    (m) => m.text !== undefined && (only === undefined || m.name === only),
  );
  if (modules.length === 0) return fail('no module declares `text`');
  for (const e of errors)
    console.error(`${e.source ?? '-'}: ${formatCoded(e)}`);
  if (errors.length > 0) return 1;
  const results: {
    module: (typeof modules)[number];
    result: GenerateResult;
  }[] = [];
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
      allowRemove: false,
      conventions: config.conventions ?? DEFAULT_CONVENTIONS,
    });
    results.push({ module, result });
  }
  // Every write stays inside its module folder, links resolved (the bundle's guards); all checked before the first write.
  const targets: { path: string; target: string; content: string }[] = [];
  for (const { module, result } of results) {
    const top = await realpath(resolve(config.root, module.path));
    for (const f of result.write)
      targets.push({
        path: f.path,
        target: await realInside(top, inside(config.root, f.path)),
        content: f.content,
      });
  }
  for (const t of targets) {
    await mkdir(dirname(t.target), { recursive: true });
    await replaceFile(t.target, t.content);
    console.log(`wrote ${t.path}`);
  }
  for (const { module, result } of results)
    if (result.write.length === 0)
      console.log(`${module.name}: nothing to generate`);
    else
      console.log(
        `next: bun run agentic compile --draft-change ${module.name}-from-text`,
      );
  return 0;
}
