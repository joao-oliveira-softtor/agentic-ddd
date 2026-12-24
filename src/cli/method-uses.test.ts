import { afterAll, expect, test } from 'bun:test';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { CLI_TEST_TIMEOUT_MS } from '../../test/helpers/timeouts';

const ROOT = resolve(import.meta.dir, '../..');
let dir = '';
afterAll(() => rm(dir, { recursive: true, force: true }));

const BEFORE = `module zoo

entity Zoo "A zoo." {
  states open | shut
  shut() "Shuts the zoo." {
    open -> shut
  }
}

entity Gate "The gate." {
  close(zoo: Zoo) "Closes the gate."
}
`;
const AFTER = BEFORE.replace(
  '"Closes the gate."',
  '"Closes the gate." {\n    uses Zoo.shut\n  }',
);

test(
  '`uses` added to a method that has a body reaches its decorator, keeps the body, and the order and the gate follow',
  async () => {
    await mkdir(join(ROOT, '.tmp'), { recursive: true });
    dir = await mkdtemp(join(ROOT, '.tmp', 'method-uses-'));
    await mkdir(join(dir, 'zoo'));
    const text = join(dir, 'zoo/zoo.agentic');
    const gate = join(dir, 'zoo/domain/gate.ts');
    const config = join(dir, 'agentic.config.ts');
    await writeFile(
      config,
      `export default { modules: [{ name: 'zoo', path: 'zoo', text: 'zoo.agentic' }] };\n`,
    );
    // A process each: one process would keep the classes it imported before `generate`.
    const run = async (...args: string[]) => {
      const child = Bun.spawn(
        [process.execPath, 'src/cli/main.ts', ...args, '--config', config],
        { cwd: ROOT, stdout: 'pipe', stderr: 'pipe' },
      );
      const [out, err, code] = await Promise.all([
        new Response(child.stdout).text(),
        new Response(child.stderr).text(),
        child.exited,
      ]);
      return { code, out: out + err };
    };

    await writeFile(text, BEFORE);
    expect((await run('generate')).code).toBe(0);
    const skeleton = await readFile(gate, 'utf8');
    expect(skeleton).not.toContain('uses');
    await writeFile(
      gate,
      skeleton.replace('return notImplemented();', 'zoo.shut(); // by hand'),
    );

    await writeFile(text, AFTER);
    const drift = await run('compile', '--check');
    expect(drift.code).toBe(1);
    expect(drift.out).toContain('modified method:Gate.close');
    expect((await run('generate')).code).toBe(0);
    const code = await readFile(gate, 'utf8');
    expect(code).toContain("uses: ['method:Zoo.shut'],");
    expect(code).toContain('zoo.shut(); // by hand');
    expect((await run('compile', '--check')).out).not.toContain('lang.drift');
    expect((await run('generate')).out).toContain('nothing to generate');
    expect((await run('status', '--static')).out).toContain(
      'blocked by: entity:Gate, method:Zoo.shut',
    );
  },
  CLI_TEST_TIMEOUT_MS,
);
