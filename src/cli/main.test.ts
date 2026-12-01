import { afterEach, describe, expect, mock, spyOn, test } from 'bun:test';
import { USAGE, main } from './main';

function captureErrors() {
  const lines: string[] = [];
  spyOn(console, 'error').mockImplementation((...args) => {
    lines.push(args.join(' '));
  });
  return lines;
}

describe('main', () => {
  afterEach(() => mock.restore());

  test('no command prints the usage, exit 2', async () => {
    const lines = captureErrors();
    expect(await main([])).toBe(2);
    expect(lines).toEqual([USAGE]);
  });

  test('an unknown command prints the usage, exit 2', async () => {
    const lines = captureErrors();
    expect(await main(['nope'])).toBe(2);
    expect(lines).toEqual([USAGE]);
  });

  test('a name inherited from Object.prototype is not a command', async () => {
    const lines = captureErrors();
    expect(await main(['toString'])).toBe(2);
    expect(lines).toEqual([USAGE]);
  });

  test('a coded error prints its message with the code, exit 1', async () => {
    const lines = captureErrors();
    expect(await main(['apply', '/nonexistent-bundle'])).toBe(1);
    expect(lines).toEqual([
      'agentic-ddd: the bundle is not intact: bundle.json is missing [apply.hash-mismatch]',
    ]);
  });

  test('any other error prints its message, exit 1', async () => {
    const lines = captureErrors();
    expect(
      await main(['ir', '--config', '/nonexistent/agentic.config.ts']),
    ).toBe(1);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toStartWith('agentic-ddd: Cannot find module');
  });
});
