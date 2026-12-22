/**
 * The proof of concept on the framework: does the code that `generate` writes from a text pass the
 * `compile --check` that compares both? One entity, four states, one method for each of the 64 ordered
 * lists of states a transition can start from; the real commands run on it in a temporary project.
 */
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { textDrift } from '../../../../src/compiler/lang/drift';
import { checkLang } from '../../../../src/compiler/lang/check';
import { analyzeProject } from '../../../../src/compiler/compile';
import type { IR } from '../../../../src/contracts/ir';

const ROOT = resolve(import.meta.dir, '../../../..');
const STATES = ['draft', 'active', 'paused', 'closed'];

/** Every ordered list with no repeated state, from one state to all of them. */
const lists = (left: string[]): string[][] =>
  left.flatMap((s) => {
    const rest = lists(left.filter((x) => x !== s));
    return [[s], ...rest.map((r) => [s, ...r])];
  });
const all = lists(STATES);
const sorted = (l: string[]) => l.every((s, i) => i === 0 || l[i - 1]! < s);
const nameOf = (l: string[]) =>
  `to${l.map((s) => s[0]!.toUpperCase() + s.slice(1)).join('')}`;

const text = `module demo

entity Thing "A thing." {
  states ${STATES.join(' | ')}

  static open(): Thing "Opens it." {}
${all.map((l) => `\n  ${nameOf(l)}() "Moves it." {\n    ${l.join(' | ')} -> closed\n  }`).join('\n')}
}
`;

/** A temporary project with one module, and the real commands on it. */
async function project(source: string) {
  await mkdir(join(ROOT, '.tmp'), { recursive: true });
  const dir = await mkdtemp(join(ROOT, '.tmp', 'r02-'));
  const config = join(dir, 'agentic.config.ts');
  const write = (body: string) =>
    writeFile(join(dir, 'demo/demo.agentic'), body);
  await mkdir(join(dir, 'demo'));
  await write(source);
  await writeFile(
    config,
    `import { defineConfig } from '@agentic-ddd/compiler';
export default defineConfig({ modules: [{ name: 'demo', path: 'demo', text: 'demo.agentic' }] });
`,
  );
  const run = (...args: string[]) => {
    const r = Bun.spawnSync(
      ['bun', 'src/cli/main.ts', ...args, '--config', config],
      { cwd: ROOT, stdout: 'pipe', stderr: 'pipe' },
    );
    return {
      code: r.exitCode,
      out: `${String(r.stdout)}${String(r.stderr)}`.trim(),
    };
  };
  return { dir, config, write, run };
}

/** What the code declares and what the text declares: the two sides of the drift gate. */
async function bothSides(
  configPath: string,
  source: string,
): Promise<[IR, IR]> {
  const read = checkLang(source);
  if (!read.ok) throw Error(JSON.stringify(read.errors));
  return [(await analyzeProject({ configPath })).ir, read.ir];
}

/** The same comparison with the start states of both sides put in one order. */
const inOrder = (ir: IR): IR => ({
  ...ir,
  entities: ir.entities.map((e) => ({
    ...e,
    methods: e.methods.map((m) => ({
      ...m,
      transition: m.transition && {
        ...m.transition,
        from: [...m.transition.from].sort(),
      },
    })),
  })),
});

const { dir, config, run } = await project(text);
try {
  const generated = run('generate');
  if (generated.code !== 0) throw Error(generated.out);
  const check = run('compile', '--check');
  const drifted = new Set(
    [...check.out.matchAll(/^modified method:Thing\.(\w+)$/gm)].map(
      (m) => m[1],
    ),
  );
  const expected = new Set(all.filter((l) => !sorted(l)).map(nameOf));
  const same =
    drifted.size === expected.size &&
    [...drifted].every((n) => expected.has(n!));
  console.log(
    `${all.length} lists of start states: ${drifted.size} fail compile --check right after generate (exit ${check.code})`,
  );
  console.log(
    `they are exactly the ${expected.size} lists not in alphabetical order: ${same}`,
  );
  console.log(`a second generate says: ${run('generate').out}`);

  const [code, read] = await bothSides(config, text);
  const before = textDrift(code, read, 'demo').length;
  const after = textDrift(inOrder(code), inOrder(read), 'demo').length;
  console.log(
    `textDrift on the same pair: ${before} items; with both sides in one order: ${after}`,
  );
  if (!same || before !== expected.size || after !== 0) process.exitCode = 1;
} finally {
  await rm(dir, { recursive: true });
}

// The other direction: a text that changes and code that does not follow it.
const box = (field: string) =>
  `module demo\n\nvalue Box "A box." {\n  ${field}\n}\n\nentity Thing "A thing." {\n  static open(box: Box): Thing "Opens it." {}\n}\n`;
const value = await project(box('width: number'));
try {
  value.run('generate');
  const changed = box('label: string');
  await value.write(changed);
  const drift = textDrift(...(await bothSides(value.config, changed)), 'demo');
  const again = value.run('generate').out;
  console.log(
    `a value field renamed and retyped in the text: ${drift.length} items of drift; generate says: ${again}`,
  );
  if (drift.length || !again.endsWith('nothing to generate'))
    process.exitCode = 1;
} finally {
  await rm(value.dir, { recursive: true });
}
