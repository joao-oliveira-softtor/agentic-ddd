import { expect, test } from 'bun:test';
import { copyFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CLI_TEST_TIMEOUT_MS } from './helpers/timeouts';

type Job = {
  strategy: { matrix: { shard: number[] } };
  steps: { run?: string }[];
};

const TIMINGS = 'test/evals-timings.json';

// The evals job runs in parallel shards. This runs the shard command of the
// workflow over stubs with the real file names: each file must run exactly once.
test(
  'the evals shards of ci.yml run every test/evals-* file exactly once',
  async () => {
    const { jobs } = Bun.YAML.parse(
      await Bun.file('.github/workflows/ci.yml').text(),
    ) as { jobs: { 'evals-shard': Job } };
    const job = jobs['evals-shard'];
    const command = job.steps.at(-1)?.run ?? '';
    // Forward slashes: Windows returns `test\\x`, which breaks inside the stubs.
    const files = [...new Bun.Glob('test/evals-*.test.ts').scanSync('.')].map(
      (file) => file.replaceAll('\\', '/'),
    );
    const dir = await mkdtemp(join(tmpdir(), 'evals-shards-'));
    try {
      await mkdir(join(dir, 'test'));
      await copyFile(TIMINGS, join(dir, TIMINGS));
      // A file that has no timing yet must still land in a shard.
      files.push('test/evals-not-timed.test.ts');
      for (const file of files)
        await writeFile(
          join(dir, file),
          `import { test } from 'bun:test';\nconsole.log('RAN ${file}');\ntest('t', () => {});\n`,
        );
      const ran = job.strategy.matrix.shard.flatMap((shard) => {
        const [, ...args] = command
          .replace('${{ matrix.shard }}', String(shard))
          .split(' ');
        const result = Bun.spawnSync([process.execPath, ...args], { cwd: dir });
        expect(result.exitCode).toBe(0);
        return [...result.stdout.toString().matchAll(/^RAN (.+)$/gm)].map(
          (m) => m[1],
        );
      });
      expect(ran.sort()).toEqual(files.sort());
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  },
  CLI_TEST_TIMEOUT_MS,
);
