import { expect, test } from 'bun:test';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { CLI_TEST_TIMEOUT_MS } from '../../test/helpers/timeouts';
import { MOTIVO_PLACEHOLDER } from '../compiler/changes/proposal';

const ROOT = resolve(import.meta.dir, '../..');

const COUNTER = `import { AggregateRoot } from '@agentic-ddd/core';
import { AgentEntity, AgentMethod } from '@agentic-ddd/decorators';
@AgentEntity({ description: 'Contador.' })
export class Counter extends AggregateRoot<string> {
  value = 0;
  @AgentMethod({ description: 'Soma um.' })
  bump(): void { this.value += 1; }
}
`;
const TEST = (assertion: string) => `import { test, expect } from 'bun:test';
import { covers } from '@agentic-ddd/testing';
import { Counter } from './app/counter';
test(covers(['entity:Counter', 'method:Counter.bump'], 'bump'), () => {
  const c = new Counter('1');
  c.bump();
  ${assertion}
});
`;

test(
  'verify NNNN: a void method whose only test never looks at the result fails; with an assertion it is done',
  async () => {
    const dir = await mkdtemp(join(tmpdir(), 'agentic-exercise-'));
    try {
      await mkdir(join(dir, 'app'));
      await writeFile(
        join(dir, 'tsconfig.json'),
        JSON.stringify({
          compilerOptions: {
            experimentalDecorators: true,
            paths: {
              '@agentic-ddd/*': [join(ROOT, 'src/*/index.ts')],
              zod: [join(ROOT, 'node_modules/zod')],
            },
          },
        }),
      );
      await writeFile(
        join(dir, 'agentic.config.ts'),
        `export default { modules: [{ name: 'app', path: 'app' }], verify: { test: ['bun', 'test', 'app.test.ts'], commands: { typecheck: ['bun', '-e', 'process.exit(0)'] } } };`,
      );
      await writeFile(join(dir, 'app/counter.ts'), COUNTER);
      await writeFile(join(dir, 'app.test.ts'), TEST(''));
      const run = (...args: string[]) => {
        const r = Bun.spawnSync(
          [
            'bun',
            join(ROOT, 'src/cli/main.ts'),
            ...args,
            '--config',
            join(dir, 'agentic.config.ts'),
          ],
          { cwd: dir, stdout: 'pipe', stderr: 'pipe' },
        );
        return { code: r.exitCode, err: r.stderr.toString() };
      };
      expect(run('compile').code).toBe(0);
      expect(run('compile', '--draft-change', 'contador').code).toBe(0);
      const proposal = join(dir, 'changes/0001-contador/proposal.md');
      await writeFile(
        proposal,
        (await readFile(proposal, 'utf8')).replace(
          MOTIVO_PLACEHOLDER,
          'Because.',
        ),
      );
      expect(run('compile').code).toBe(0);

      const survived = run('verify', '0001');
      expect(survived.code).toBe(1);
      expect(survived.err).toContain(
        'method:Counter.bump: every covering test still passes with its body removed [verify.rule-not-exercised]',
      );

      await writeFile(
        join(dir, 'app.test.ts'),
        TEST('expect(c.value).toBe(1);'),
      );
      const done = run('verify', '0001');
      expect(done.err).toContain('G4 Rules: passed');
      expect(done.code).toBe(0);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  },
  CLI_TEST_TIMEOUT_MS * 4,
);
