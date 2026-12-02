import { afterEach, describe, expect, mock, spyOn, test } from 'bun:test';
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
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

  test('--next prints the waves like the next command, exit 0', async () => {
    const io = capture();
    expect(await specCommand([ORDERS, '--next'])).toBe(0);
    const lines = io.out().trimEnd().split('\n');
    expect(lines).toHaveLength(4);
    expect(lines[0]).toBe(
      '1. entity:Order, valueobject:CreateOrderProps, valueobject:OrderItem, valueobject:OrderItemInput',
    );
  });

  test('--graph prints the work items as JSON, exit 0', async () => {
    const io = capture();
    expect(await specCommand([ORDERS, '--graph'])).toBe(0);
    expect(JSON.parse(io.out()).map((i: { id: string }) => i.id)).toEqual([
      'entity:Order',
      'method:Order.cancel',
      'method:Order.confirm',
      'operator:order-operator',
      'usecase:cancel_order',
      'usecase:confirm_order',
      'usecase:create_order',
      'valueobject:CreateOrderProps',
      'valueobject:OrderItem',
      'valueobject:OrderItemInput',
    ]);
  });

  test('two output options are refused, exit 2', async () => {
    const io = capture();
    expect(await specCommand([ORDERS, '--ir', '--next'])).toBe(2);
    expect(io.err()).toContain('use only one of --ir, --graph, --next');
    expect(io.out()).toBe('');
  });

  test('--next needs no agentic.config.ts nor domain code (R5)', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'spec-r5-'));
    const cwd = process.cwd();
    try {
      copyFileSync(ORDERS, join(dir, 'orders.agentic'));
      process.chdir(dir);
      const io = capture();
      expect(await specCommand(['orders.agentic', '--next'])).toBe(0);
      expect(io.out().split('\n')[0]).toStartWith('1. entity:Order');
    } finally {
      process.chdir(cwd);
      rmSync(dir, { recursive: true, force: true });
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
