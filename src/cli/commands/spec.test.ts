import { afterEach, describe, expect, mock, spyOn, test } from 'bun:test';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { main } from '../main';
import { specCommand } from './spec';

const ORDERS = join(import.meta.dir, '../../../examples/orders/orders.agentic');

function capture() {
  const out: string[] = [];
  const err: string[] = [];
  spyOn(process.stdout, 'write').mockImplementation(((
    chunk: unknown,
    done?: () => void,
  ) => {
    out.push(String(chunk));
    done?.();
    return true;
  }) as typeof process.stdout.write);
  spyOn(console, 'error').mockImplementation((...args) => {
    err.push(args.join(' '));
  });
  return { out: () => out.join(''), err: () => err.join('\n') };
}

describe('specCommand', () => {
  afterEach(() => mock.restore());

  test('a valid file prints the neutral model as JSON with exit 0', async () => {
    const io = capture();
    expect(await specCommand([ORDERS])).toBe(0);
    const model = JSON.parse(io.out());
    expect(model.module).toBe('orders');
    expect(model.transitions).toHaveLength(2);
    expect(model.invariants).toHaveLength(3);
  });

  test('--ir prints the IR as JSON with exit 0', async () => {
    const io = capture();
    expect(await specCommand([ORDERS, '--ir'])).toBe(0);
    const ir = JSON.parse(io.out());
    expect(ir.irVersion).toBe(1);
    expect(ir.modules[0].name).toBe('orders');
    expect(ir.useCases).toHaveLength(3);
    expect(ir.operators.map((o: { id: string }) => o.id)).toEqual([
      'operator:order-operator',
    ]);
  });

  test('--ir with an invalid file reports the error, exit 1', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'spec-'));
    try {
      const file = join(dir, 'bad.agentic');
      await writeFile(file, 'module orders\n\n    @@@\n');
      const io = capture();
      expect(await specCommand([file, '--ir'])).toBe(1);
      expect(io.err()).toContain('[lang.syntax]');
      expect(io.out()).toBe('');
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  test('main routes spec to the command', async () => {
    const io = capture();
    expect(await main(['spec', ORDERS])).toBe(0);
    expect(JSON.parse(io.out()).module).toBe('orders');
  });

  test('a file with an error reports file:line:column and the code, exit 1', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'spec-'));
    try {
      const file = join(dir, 'bad.agentic');
      await writeFile(file, 'module orders\n\n    @@@\n');
      const io = capture();
      expect(await specCommand([file])).toBe(1);
      expect(io.err()).toBe(`${file}:3:5: unknown character "@" [lang.syntax]`);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  test('a file starting with módulo reports the error in Portuguese, exit 1', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'spec-'));
    try {
      const file = join(dir, 'pt.agentic');
      await writeFile(
        file,
        'módulo m\nentity Order "d" {\n  states pending | done\n  go() "d" {\n    pending -> shipped\n  }\n}\n',
      );
      const io = capture();
      expect(await specCommand([file])).toBe(1);
      expect(io.err()).toBe(
        `${file}:5:16: o estado "shipped" não está nos estados desta entidade [delta.reference-unknown]`,
      );
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  test('a missing file reports lang.file-unreadable, exit 1', async () => {
    const io = capture();
    expect(await specCommand(['/nonexistent/x.agentic'])).toBe(1);
    expect(io.err()).toBe(
      '/nonexistent/x.agentic: cannot read the file [lang.file-unreadable]',
    );
  });

  test('without an argument prints the usage, exit 2', async () => {
    const io = capture();
    expect(await specCommand([])).toBe(2);
    expect(io.err()).toContain('agentic-ddd spec <file.agentic>');
  });
});
