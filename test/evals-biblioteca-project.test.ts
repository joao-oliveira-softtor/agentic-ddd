import { expect, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createSkillsExample } from '../scripts/create-skills-example';
import { SOLUTIONS } from '../scripts/evals/solutions/biblioteca';
import { completeItem } from '../scripts/evals/solutions/matriculas';

const ROOT = resolve(import.meta.dir, '..');
const TIMEOUT = 600_000;

test(
  'biblioteca com as soluções de referência: verify 0001 dá done, sem avisos',
  async () => {
    const dir = await mkdtemp(join(tmpdir(), 'biblioteca-'));
    try {
      const root = join(dir, 'ws');
      await createSkillsExample(root, 'biblioteca');
      // A ordem importa: a entidade preenche a primeira vaga do arquivo, o método a seguinte.
      for (const [id, solution] of Object.entries(SOLUTIONS))
        await completeItem(root, id, solution);
      const cli = async (...args: string[]) => {
        const proc = Bun.spawn(
          [
            process.execPath,
            join(ROOT, 'src/cli/main.ts'),
            ...args,
            '--config',
            join(root, 'agentic.config.ts'),
          ],
          { cwd: root, stdout: 'pipe', stderr: 'pipe' },
        );
        const stdout = await new Response(proc.stdout).text();
        return { code: await proc.exited, stdout };
      };
      expect((await cli('compile')).code).toBe(0);
      const verify = await cli('verify', '0001');
      const report = JSON.parse(verify.stdout) as {
        status: string;
        gates: { id: string; status: string; warnings: unknown[] }[];
      };
      expect({ code: verify.code, status: report.status }).toEqual({
        code: 0,
        status: 'done',
      });
      expect(report.gates.flatMap((g) => g.warnings)).toEqual([]);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  },
  TIMEOUT,
);
