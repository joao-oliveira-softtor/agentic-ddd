import { afterAll, describe, expect, test } from 'bun:test';
import { rm } from 'node:fs/promises';
import { createMcpHandler } from '@modelcontextprotocol/server';
import { parseSseData } from '../../scripts/sse-data';
import { shopProposal, shopRepo } from '../../test/helpers/shop-repo';
import { createDomainServer } from './index';

const repo = await shopRepo();
afterAll(() => rm(repo.root, { recursive: true, force: true }));
const handler = createMcpHandler(() =>
  createDomainServer({ root: repo.root }, false),
);
const published = createMcpHandler(() =>
  createDomainServer({ published: {} as never }, false),
);

async function rpc(h: typeof handler, args: object): Promise<any> {
  const response = await h.fetch(
    new Request('http://127.0.0.1/mcp', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: { name: 'propose_change', arguments: args },
      }),
    }),
  );
  return parseSseData(await response.text());
}
const proposal = shopProposal();
const call = async (h: typeof handler, args: object) => {
  const { result } = await rpc(h, { proposal, ...args });
  return { isError: result.isError, text: result.content[0].text as string };
};

const OPERATOR = `module shop

entity Refund "r." {
  states a | b
  close() "c." {
    a -> b
  }
}

usecase close_refund "c." {
  when "w."
  uses Refund.close
}

operator refund-operator "o." {
  instructions "i."
  can close_refund
}
`;
const CONTAINS = `module shop

entity Refund "r." {
  states a | b
  contains Line
}

entity Line "l." {
  states x | y
}
`;

describe('propose_change with text', () => {
  test('input over 256 KiB is refused before anything is read', async () => {
    const r = await call(handler, { text: 'x'.repeat(300 * 1024) });
    expect(r.isError).toBe(true);
    expect(r.text).toContain('[mcp.input-too-large]');
  });

  test('exactly one of delta and text', async () => {
    for (const args of [
      { delta: { module: 'shop' }, text: 'module shop\n' },
      {},
    ]) {
      const r = await call(handler, args);
      expect(r.isError).toBe(true);
      expect(r.text).toContain('[mcp.propose-input-invalid]');
    }
  });

  test('a file key is refused by the schema', async () => {
    const r = await call(handler, {
      text: 'module shop\n',
      file: '/etc/passwd',
    });
    expect(r.isError).toBe(true);
  });

  test('a non-breaking space is shown as U+00A0 at its position', async () => {
    const r = await call(handler, { text: 'module shop\n' });
    expect(r.isError).toBe(true);
    expect(r.text).toContain('1:7:');
    expect(r.text).toContain('U+00A0');
  });

  test('operators and relations are not proposable', async () => {
    for (const text of [OPERATOR, CONTAINS]) {
      const r = await call(handler, { text });
      expect(r.isError).toBe(true);
      expect(r.text).toContain('[lang.not-proposable]');
    }
  });

  test('a syntax error comes back in the language of the text', async () => {
    const r = await call(handler, { text: 'módulo shop\n\nentidade {\n' });
    expect(r.isError).toBe(true);
    expect(r.text).toContain('[lang.syntax]');
    expect(r.text).toMatch(/esper|inválid|esperava/i);
  });

  test('a published lock refuses before reading the text', async () => {
    const r = await call(published, { text: 'not a language at all {{{' });
    expect(r.isError).toBe(true);
    expect(r.text).toContain('[mcp.propose-unavailable]');
  });
});
