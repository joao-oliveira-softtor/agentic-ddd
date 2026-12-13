import { expect, test } from 'bun:test';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { CLI_TEST_TIMEOUT_MS } from './helpers/timeouts';

const ROOT = resolve(import.meta.dir, '..');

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
  'verify --item: a void method whose only test never looks at the result fails I4; with an assertion it is done',
  async () => {
    const dir = await mkdtemp(join(tmpdir(), 'agentic-item-exercise-'));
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
        return { code: r.exitCode, out: r.stdout.toString() };
      };
      const hash = /specHash: `([a-f0-9]{64})`/.exec(
        run('packet', 'method:Counter.bump').out,
      )![1]!;
      const verify = () =>
        run(
          'verify',
          '--item',
          'method:Counter.bump',
          '--spec-hash',
          hash,
          '--json',
        );

      const survived = verify();
      expect(survived.code).toBe(1);
      const i4 = JSON.parse(survived.out).gates.find(
        (g: { id: string }) => g.id === 'I4',
      );
      expect(i4.status).toBe('failed');
      expect(i4.findings).toEqual([
        {
          code: 'verify.rule-not-exercised',
          message:
            'method:Counter.bump: every covering test still passes with its body removed',
          fix: 'make a test that covers it fail when the rule is not applied',
          source: expect.stringContaining('counter.ts'),
        },
      ]);

      await writeFile(
        join(dir, 'app.test.ts'),
        TEST('expect(c.value).toBe(1);'),
      );
      expect(verify().code).toBe(0);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  },
  CLI_TEST_TIMEOUT_MS * 4,
);
