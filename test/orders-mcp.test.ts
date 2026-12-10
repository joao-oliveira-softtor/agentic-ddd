import 'reflect-metadata';
import { afterAll, beforeAll, expect, spyOn, test } from 'bun:test';
import { NestFactory } from '@nestjs/core';
import { decodeJwt } from 'jose';
import * as issuerModule from '../scripts/local-issuer';
import { LOOPBACK } from '../scripts/local-issuer';
import { startOrdersMcp } from '../scripts/orders-mcp';
import { parseSseData } from '../scripts/sse-data';

let server: Awaited<ReturnType<typeof startOrdersMcp>>;
beforeAll(async () => {
  server = await startOrdersMcp();
});
afterAll(async () => {
  await server?.stop();
});

async function rpc(token: string, method: string, params: object) {
  const response = await fetch(server.url, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
  return { status: response.status, body: parseSseData(await response.text()) };
}
const call = (token: string, name: string, args: object) =>
  rpc(token, 'tools/call', { name, arguments: args });
const names = (body: any) => body.result.tools.map((t: any) => t.name).sort();

test('the URL is on loopback and both tokens carry the expected claims', () => {
  expect(server.url.startsWith(`http://${LOOPBACK}:`)).toBe(true);
  const a = decodeJwt(server.token);
  const b = decodeJwt(server.tokenWithoutPermission);
  expect(a.scope).toBe('operator:run:order-operator');
  expect(b.scope).toBe('domain:read');
  for (const c of [a, b]) {
    expect(c.aud).toBe(server.url);
    expect(c.exp! - c.iat!).toBe(600);
  }
  expect(a.iss).toBe(b.iss as string);
});

test('tools/list exposes the message tool and one tool per use-case', async () => {
  const { status, body } = await rpc(server.token, 'tools/list', {});
  expect(status).toBe(200);
  expect(names(body)).toEqual([
    'order-operator',
    'order-operator__cancel_order',
    'order-operator__confirm_order',
    'order-operator__create_order',
  ]);
});

test('create_order then confirm_order complete', async () => {
  const created = await call(server.token, 'order-operator__create_order', {
    order_id: 'o-1',
    customer_id: 'c-1',
    items: [{ sku: 'sku-1', quantity: 1, unit_price: 10 }],
  });
  expect(created.body.result.isError).toBeUndefined();
  expect(created.body.result.structuredContent.status).toBe('completed');
  expect(created.body.result.structuredContent.output.order_id).toBe('o-1');
  const confirmed = await call(server.token, 'order-operator__confirm_order', {
    order_id: 'o-1',
  });
  expect(confirmed.body.result.structuredContent.output.status).toBe(
    'confirmed',
  );
});

test('cancel_order is refused because approval is denied', async () => {
  const { body } = await call(server.token, 'order-operator__cancel_order', {
    order_id: 'o-1',
    reason: 'test',
  });
  expect(body.result.isError).toBe(true);
  expect(body.result.structuredContent.code).toBe('approval_denied');
});

test('a token without the operator permission sees no tools and gets the uniform refusal', async () => {
  const list = await rpc(server.tokenWithoutPermission, 'tools/list', {});
  expect(list.status).toBe(200);
  expect(list.body.result.tools).toEqual([]);
  const denied = await call(
    server.tokenWithoutPermission,
    'order-operator__create_order',
    {
      order_id: 'd-1',
      customer_id: 'c-1',
      items: [{ sku: 'ABC', quantity: 1, unit_price: 1 }],
    },
  );
  expect(denied.status).toBe(200);
  expect(denied.body.error).toMatchObject({
    code: -32602,
    message: 'Unknown tool',
  });
});

test('the message tool fails with provider_error: the proof does not go through it', async () => {
  const { body } = await call(server.token, 'order-operator', {
    message: 'create an order',
  });
  const out = body.result.structuredContent;
  expect(out.status).toBe('failed');
  expect(out.reason).toBe('provider_error');
});

test('bun scripts/orders-mcp.ts prints exactly one JSON line on stdout', async () => {
  const child = Bun.spawn(['bun', 'scripts/orders-mcp.ts'], {
    cwd: `${import.meta.dir}/..`,
    stdout: 'pipe',
    stderr: 'ignore',
  });
  try {
    const reader = child.stdout.getReader();
    const decoder = new TextDecoder();
    let out = '';
    const deadline = Date.now() + 20_000;
    while (!out.includes('\n') && Date.now() < deadline) {
      const { value, done } = await Promise.race([
        reader.read(),
        Bun.sleep(deadline - Date.now()).then(() => ({
          value: undefined,
          done: true,
        })),
      ]);
      if (done) break;
      out += decoder.decode(value);
    }
    child.kill('SIGTERM');
    const exited = await Promise.race([
      child.exited.then(() => true),
      Bun.sleep(20_000).then(() => false),
    ]);
    if (!exited) {
      child.kill('SIGKILL');
      await child.exited;
    }
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      out += decoder.decode(value);
    }
    expect(exited).toBe(true);
    const lines = out.split('\n');
    expect(lines.length).toBe(2);
    expect(lines[1]).toBe('');
    expect(Object.keys(JSON.parse(lines[0] as string)).sort()).toEqual([
      'token',
      'tokenWithoutPermission',
      'url',
    ]);
  } finally {
    child.kill('SIGKILL');
  }
}, 60_000);

test('a startup failure rejects with the original error', async () => {
  const failure = new Error('boom');
  const spy = spyOn(NestFactory, 'create').mockRejectedValue(failure);
  const realStart = issuerModule.startLocalIssuer;
  let stops = 0;
  const issuerSpy = spyOn(issuerModule, 'startLocalIssuer').mockImplementation(
    async () => {
      const real = await realStart();
      const stop = real.stop.bind(real);
      real.stop = () => {
        stops++;
        return stop();
      };
      return real;
    },
  );
  try {
    await expect(startOrdersMcp()).rejects.toBe(failure);
    expect(stops).toBe(1);
  } finally {
    issuerSpy.mockRestore();
    spy.mockRestore();
  }
});
