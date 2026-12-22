import { expect } from 'bun:test';
import { parseJUnit } from '@agentic-ddd/compiler';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import {
  completeItem,
  type Solution,
} from '../../scripts/evals/solutions/matriculas';
import { TUTORIALS, type Benchmark } from '../../scripts/evals/tutorials';

export const ROOT = resolve(import.meta.dir, '../..');

export async function run(cwd: string, argv: string[]) {
  const proc = Bun.spawn(argv, { cwd, stdout: 'pipe', stderr: 'pipe' });
  const [stdout, stderr] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
  ]);
  return { exitCode: await proc.exited, stdout, stderr };
}

/** A tutorial workspace with every solution in place, and the private judge run over it. */
export function oracleHarness(
  benchmark: Benchmark,
  solutions: Record<string, Solution>,
  temps: string[],
) {
  const workspace = async (planted: Record<string, Solution> = {}) => {
    const dir = await mkdtemp(join(tmpdir(), `${benchmark}-oracle-`));
    temps.push(dir);
    const root = join(dir, 'ws');
    const made = await run(ROOT, [
      process.execPath,
      'scripts/create-skills-example.ts',
      '--root',
      root,
      '--tutorial',
      benchmark,
    ]);
    expect(made.exitCode).toBe(0);
    // A ordem das chaves importa: a entidade preenche a primeira vaga do arquivo.
    for (const id of Object.keys(solutions))
      await completeItem(root, id, planted[id] ?? solutions[id]);
    return root;
  };
  const oracle = async (root: string, id: string) => {
    const name = id.replaceAll(/[:.]/g, '-') + '.test.ts.txt';
    const template = await readFile(
      join(ROOT, TUTORIALS[benchmark].referenceDir, name),
      'utf8',
    );
    await mkdir(join(root, '.eval-reference'), { recursive: true });
    await writeFile(
      join(root, '.eval-reference/behavior.test.ts'),
      template.replaceAll('__WORKSPACE__', root),
    );
    // JUnit, not the console: Bun hides passing names when it detects an agent.
    const outfile = join(root, '.eval-reference/junit.xml');
    const result = await run(root, [
      process.execPath,
      'test',
      '--reporter=junit',
      `--reporter-outfile=${outfile}`,
      join(root, '.eval-reference/behavior.test.ts'),
    ]);
    const cases = parseJUnit(await readFile(outfile, 'utf8'));
    const names = (status: 'passed' | 'failed') =>
      cases.filter((c) => c.status === status).map((c) => c.name);
    return { ...result, failed: names('failed'), passed: names('passed') };
  };
  return { workspace, oracle };
}
