import { expect, spyOn, test } from 'bun:test';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { CLI_TEST_TIMEOUT_MS } from '../../test/helpers/timeouts';
import { MOTIVO_PLACEHOLDER } from '../compiler/changes/proposal';
import * as exercise from '../compiler/verify/exercise';
import { verify } from '../compiler/verify/index';
import { verifyCommand } from './commands/verify';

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

// A project whose only test never looks at the result of `bump`, with its proposal ready to verify.
async function project(dir: string) {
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
    `export default { modules: [{ name: 'app', path: 'app' }], verify: { test: ['bun', 'test', './app.test.ts'], commands: { typecheck: ['bun', '-e', 'process.exit(0)'] } } };`,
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
    (await readFile(proposal, 'utf8')).replace(MOTIVO_PLACEHOLDER, 'Because.'),
  );
  expect(run('compile').code).toBe(0);
  return run;
}

test(
  'verify NNNN: a void method whose only test never looks at the result is done with a warning; with an assertion there is none',
  async () => {
    const dir = await mkdtemp(join(tmpdir(), 'agentic-exercise-'));
    try {
      const run = await project(dir);
      const survived = run('verify', '0001');
      expect(survived.code).toBe(0);
      expect(survived.err).toContain('G4 Rules: passed');
      expect(survived.err).toContain(
        'method:Counter.bump: every covering test still passes with its body removed [verify.rule-not-exercised]',
      );

      await writeFile(
        join(dir, 'app.test.ts'),
        TEST('expect(c.value).toBe(1);'),
      );
      const done = run('verify', '0001');
      expect(done.err).toContain('G4 Rules: passed');
      expect(done.err).not.toContain('verify.rule-');
      expect(done.code).toBe(0);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  },
  CLI_TEST_TIMEOUT_MS * 4,
);

test(
  'verify NNNN: if the exercise check throws, the report is the same and the rules warn with the error',
  async () => {
    const dir = await mkdtemp(join(tmpdir(), 'agentic-exercise-throw-'));
    const configPath = join(dir, 'agentic.config.ts');
    try {
      await project(dir);
      const normal = await verify({ configPath, change: '0001' });
      const spy = spyOn(exercise, 'exerciseRules').mockRejectedValue(
        new Error('disk gone\nsecond line'),
      );
      try {
        const thrown = await verify({ configPath, change: '0001' });
        expect(thrown.status).toBe(normal.status);
        expect(thrown.gates.map((g) => [g.id, g.status, g.findings])).toEqual(
          normal.gates.map((g) => [g.id, g.status, g.findings]),
        );
        expect(
          thrown.gates
            .find((g) => g.id === 'G4')!
            .warnings.map((w) => w.message),
        ).toEqual([
          'method:Counter.bump: not checked: the check itself failed (disk gone)',
        ]);
        const printed: string[] = [];
        const err = spyOn(console, 'error').mockImplementation((m) => {
          printed.push(String(m));
        });
        const out = spyOn(process.stdout, 'write').mockReturnValue(true);
        try {
          const args = ['0001', '--config', configPath];
          expect(await verifyCommand(args)).toBe(0);
          expect(printed.join('\n')).toContain(
            'method:Counter.bump: not checked: the check itself failed (disk gone) [verify.rule-not-checked]',
          );
        } finally {
          err.mockRestore();
          out.mockRestore();
        }
      } finally {
        spy.mockRestore();
      }
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  },
  CLI_TEST_TIMEOUT_MS * 4,
);

test(
  'verify NNNN: a throw keeps the outcomes already produced; only the rules without one get error',
  async () => {
    const dir = await mkdtemp(join(tmpdir(), 'agentic-exercise-partial-'));
    const configPath = join(dir, 'agentic.config.ts');
    try {
      await project(dir);
      const spy = spyOn(exercise, 'exerciseRules').mockImplementation(
        async (input) => {
          input.outcomes!.set('method:Counter.bump', 'killed');
          throw new Error('disk gone');
        },
      );
      try {
        const report = await verify({ configPath, change: '0001' });
        const g4 = report.gates.find((g) => g.id === 'G4')!;
        expect(
          g4.warnings.filter((w) => w.message.includes('method:Counter.bump')),
        ).toEqual([]);
      } finally {
        spy.mockRestore();
      }
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  },
  CLI_TEST_TIMEOUT_MS * 4,
);
