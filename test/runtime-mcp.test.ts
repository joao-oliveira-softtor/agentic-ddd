import 'reflect-metadata';
import { afterAll, afterEach, beforeAll, expect, test } from 'bun:test';
import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { OperatorRuntime } from '@agentic-ddd/runtime';
import { BunAdapter } from '@nestbun/platform';
import { SignJWT } from 'jose';
import { z } from 'zod';
import { spyOn } from 'bun:test';
import type { UseCaseContext } from '@agentic-ddd/core';
import { DomainError } from '@agentic-ddd/core';
import { AgenticModule, AgenticHttpModule } from '@agentic-ddd/nestjs';
import {
  FakeApproval,
  FakeLlm,
  type LlmScriptEntry,
} from '@agentic-ddd/testing';
import { Changed, fixture } from './helpers/runtime';
import {
  makeSigner,
  startAuthServer,
  type Signer,
  type TestAuthServer,
} from './helpers/auth-server';

const resource = 'https://runtime.example/mcp';
const host = 'runtime.example';
const metadata = '/.well-known/oauth-protected-resource/mcp';
const capability = 'operator:run:agent';
let auth: TestAuthServer;
let signer: Signer;
let app: INestApplication;
let base: string;
beforeAll(async () => {
  signer = await makeSigner('ES256', 'runtime-test');
  auth = startAuthServer('oauth');
  auth.published.push(signer.jwk);
});
afterEach(async () => {
  await app?.close();
});
afterAll(() => auth.stop());

async function token(scope = capability, sub = 'alice', aud = resource) {
  return new SignJWT({ scope })
    .setSubject(sub)
    .setIssuer(auth.issuer)
    .setAudience(aud)
    .setExpirationTime('5m')
    .setProtectedHeader({ alg: signer.alg, kid: signer.kid })
    .sign(signer.privateKey);
}

async function start(
  script: LlmScriptEntry[] = [],
  options: {
    http?: boolean;
    allowlist?: string[];
    approvalRequired?: boolean;
    approval?: FakeApproval;
    includeEvents?: boolean;
    timeoutMs?: number;
    resolverError?: Error;
    useCaseTools?: boolean;
    toolBehavior?: 'hang' | 'domain-error';
    publishBeforeHang?: boolean;
    mutate?: (f: ReturnType<typeof fixture>) => void;
  } = {},
) {
  const f = fixture();
  options.mutate?.(f);
  const op = f.registry.operators[0]!;
  if (options.approvalRequired || options.timeoutMs) {
    f.registry.operators[0] = {
      ...op,
      requiresApproval: options.approvalRequired ? [f.Tool] : [],
      limits: {
        ...op.limits,
        timeoutMs: options.timeoutMs ?? op.limits.timeoutMs,
      },
    };
    f.compileSkill();
  }
  const llm = new FakeLlm(script);
  const calls: unknown[] = [];
  const claimsSeen: Readonly<Record<string, unknown>>[] = [];
  const module = await Test.createTestingModule({
    imports: [
      AgenticModule.forRoot({ ...f, llm, approval: options.approval }),
      AgenticModule.forFeature({
        operators: [f.Agent],
        useCases: [
          {
            provide: f.Tool,
            useValue: {
              async execute(input: unknown, ctx: UseCaseContext) {
                if (options.publishBeforeHang)
                  await ctx.publish([new Changed(input)]);
                if (options.toolBehavior === 'hang')
                  await new Promise(() => {});
                if (options.toolBehavior === 'domain-error')
                  throw new DomainError('stock_out', 'No stock left');
                calls.push(input);
                await ctx.publish([new Changed(input)]);
                return input;
              },
            },
          },
        ],
      }),
      ...(options.http === false
        ? []
        : [
            AgenticHttpModule.forRoot({
              issuer: auth.issuer,
              resource,
              operatorAllowlist: options.allowlist ?? ['agent'],
              includeEvents: options.includeEvents,
              useCaseTools: options.useCaseTools,
              resolveContext: async (claims) => {
                claimsSeen.push(claims);
                if (options.resolverError) throw options.resolverError;
                return { userId: claims.sub };
              },
            }),
          ]),
    ],
  }).compile();
  app = module.createNestApplication(new BunAdapter({ bodyLimit: '8kb' }));
  app.setGlobalPrefix('api', {
    exclude: ['mcp', '.well-known/oauth-protected-resource/mcp'],
  });
  await app.listen(0, '127.0.0.1');
  base = await app.getUrl();
  return { llm, calls, claimsSeen };
}

function postBody(
  message: object,
  bearer?: string,
  extra: Record<string, string> = {},
) {
  return fetch(base + '/mcp', {
    method: 'POST',
    headers: {
      host,
      accept: 'application/json, text/event-stream',
      'content-type': 'application/json',
      ...(bearer && { authorization: 'Bearer ' + bearer }),
      ...extra,
    },
    body: JSON.stringify(message),
  });
}
function post(
  method: string,
  params: object,
  bearer?: string,
  extra?: Record<string, string>,
) {
  return postBody({ jsonrpc: '2.0', id: 1, method, params }, bearer, extra);
}
function modern(
  method: string,
  params: Record<string, unknown>,
  bearer: string,
) {
  const version = '2026-07-28';
  return post(
    method,
    {
      ...params,
      _meta: {
        'io.modelcontextprotocol/protocolVersion': version,
        'io.modelcontextprotocol/clientCapabilities': {},
        'io.modelcontextprotocol/clientInfo': { name: 'test', version: '1' },
      },
    },
    bearer,
    {
      'mcp-protocol-version': version,
      'mcp-method': method,
      ...(typeof params.name === 'string' && { 'mcp-name': params.name }),
    },
  );
}
async function readReply(response: Response) {
  expect(response.status).toBe(200);
  const data = await response.text();
  const sse = data.split('\n').find((line) => line.startsWith('data:'));
  return JSON.parse(sse ? sse.slice(5) : data);
}
const rpc = async (method: string, params: object, bearer: string) =>
  readReply(await post(method, params, bearer));
const call = (
  bearer: string,
  name = 'agent',
  args: Record<string, unknown> = { message: 'hello' },
) => rpc('tools/call', { name, arguments: args }, bearer);

test('Nest exposes the runtime and metadata routes only when imported', async () => {
  await start([], { http: false });
  expect((await post('tools/list', {})).status).toBe(404);
  expect((await fetch(base + metadata, { headers: { host } })).status).toBe(
    404,
  );
});

test('metadata, OAuth challenges, authority checks and body limits survive the Nest adapter', async () => {
  const { llm } = await start();
  const doc = await fetch(base + metadata, { headers: { host } });
  expect(doc.status).toBe(200);
  expect(await doc.json()).toMatchObject({
    resource,
    authorization_servers: [auth.issuer],
    scopes_supported: [capability],
  });
  for (const bearer of [
    undefined,
    'invalid',
    await token(capability, 'alice', 'https://other.example/mcp'),
  ]) {
    const response = await post('tools/list', {}, bearer);
    expect(response.status).toBe(401);
    expect(response.headers.get('www-authenticate')).toContain(
      'https://runtime.example' + metadata,
    );
  }
  for (const headers of [
    { host: 'other.example', 'x-forwarded-host': host },
    { origin: 'https://other.example' },
  ] as Record<string, string>[]) {
    expect((await post('tools/list', {}, undefined, headers)).status).toBe(403);
    expect(
      (await fetch(base + metadata, { headers: { host, ...headers } })).status,
    ).toBe(403);
  }
  const valid = await token();
  const stream = await post('tools/list', {}, valid, {
    origin: 'https://' + host,
  });
  expect(stream.status).toBe(200);
  expect(stream.headers.get('content-type')).toContain('text/event-stream');
  expect(await stream.text()).toContain('data:');
  expect(
    (
      await post(
        'tools/call',
        { name: 'agent', arguments: { message: 'x'.repeat(10000) } },
        valid,
      )
    ).status,
  ).toBe(413);
  expect(llm.requests).toHaveLength(0);
});

test('list and call apply identical per-request operator and module scopes', async () => {
  const { llm, claimsSeen } = await start();
  const scoped = await token(capability + ':app');
  const other = await token(capability + ':other');
  const absent = (await call(scoped, 'unknown')).error;
  expect(absent).toMatchObject({ code: -32602, message: 'Unknown tool' });
  expect(llm.requests).toHaveLength(0);
  expect(claimsSeen).toHaveLength(0);
  for (const [bearer, names] of [
    [scoped, ['agent']],
    [other, []],
    [await token(), ['agent']],
    [await token('domain:read'), []],
  ] as const) {
    const list = (await rpc('tools/list', {}, bearer)).result.tools;
    expect(list.map((tool: { name: string }) => tool.name)).toEqual(names);
    if (!names.length) expect((await call(bearer)).error).toEqual(absent);
  }
  await app.close();
  await start([], { allowlist: [] });
  expect((await rpc('tools/list', {}, scoped)).result.tools).toEqual([]);
  expect((await call(scoped)).error).toEqual(absent);
});

test('only a nonempty message reaches the resolver and operator', async () => {
  const { llm, claimsSeen } = await start();
  const bearer = await token();
  for (const args of [
    {},
    { message: 7 },
    { message: '' },
    { message: '  ' },
    ...[
      'context',
      'approval',
      'approvals',
      'allowlist',
      'policy',
      'includeEvents',
    ].map((key) => ({ message: 'hello', [key]: {} })),
  ]) {
    expect((await call(bearer, 'agent', args)).error.code).toBe(-32602);
  }
  expect(llm.requests).toHaveLength(0);
  expect(claimsSeen).toHaveLength(0);
});

const done: LlmScriptEntry = {
  stopReason: 'end',
  content: [{ type: 'text', text: 'done' }],
};
const toolCall: LlmScriptEntry = {
  stopReason: 'tool_calls',
  content: [
    { type: 'tool_call', name: 'tool', id: 't', input: { value: 'ok' } },
  ],
};

for (const protocol of ['legacy', 'modern'])
  test(`concurrent ${protocol} calls resolve only their own claims and hide request traces`, async () => {
    const finish: LlmScriptEntry = (req) => ({
      stopReason: 'end',
      content: [{ type: 'text', text: JSON.stringify(req.messages) }],
    });
    const { claimsSeen } = await start([finish, finish]);
    const subjects = ['alice', 'bob'];
    await Promise.all(
      subjects.map(async (sub) => {
        const bearer = await token(capability, sub);
        const { result } =
          protocol === 'modern'
            ? await readReply(
                await modern(
                  'tools/call',
                  { name: 'agent', arguments: { message: 'hello' } },
                  bearer,
                ),
              )
            : await call(bearer);
        expect(result.structuredContent).toEqual({
          runId: expect.any(String),
          operator: 'agent',
          status: 'completed',
          output: JSON.stringify([
            { role: 'user', text: 'hello' },
            {
              role: 'user',
              text: 'Context: ' + JSON.stringify({ userId: sub }),
            },
          ]),
        });
        expect(JSON.stringify(result)).not.toContain(bearer);
      }),
    );
    expect(new Set(claimsSeen.map((c) => c.sub))).toEqual(new Set(subjects));
    for (const claims of claimsSeen) {
      expect(claims.iss).toBe(auth.issuer);
      expect(claims.aud).toBe(resource);
      expect(claims).not.toHaveProperty('token');
    }
  });

test('a failed context resolver returns a generic protocol error before the model runs', async () => {
  const { llm } = await start([], {
    resolverError: new Error('private diagnostic'),
  });
  const reply = await call(await token());
  expect(reply.error.code).toBe(-32603);
  expect(JSON.stringify(reply)).not.toContain('private diagnostic');
  expect(llm.requests).toHaveLength(0);
});

test('the runtime only handles single messages and does not open subscription streams', async () => {
  await start();
  const bearer = await token();
  const batch = await postBody(
    [{ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }],
    bearer,
  );
  expect(batch.status).toBe(400);
  expect(await batch.json()).toMatchObject({ error: { code: -32600 } });
  const subscription = await modern(
    'subscriptions/listen',
    { notifications: {} },
    bearer,
  );
  try {
    expect(subscription.headers.get('content-type')).toContain(
      'application/json',
    );
    expect(await subscription.json()).toHaveProperty('error');
  } finally {
    if (!subscription.bodyUsed) await subscription.body?.cancel();
  }
});

test('the default approval port prevents execution', async () => {
  const { calls, llm } = await start([toolCall, done], {
    approvalRequired: true,
  });
  const { result } = await call(await token());
  expect(result.structuredContent.status).toBe('completed');
  expect(calls).toEqual([]);
  expect(llm.requests[1]?.messages.at(-1)).toMatchObject({
    role: 'tool',
    results: [{ isError: true, content: { code: 'approval_denied' } }],
  });
});

test('the configured approval port, not the client, approves execution', async () => {
  const approval = new FakeApproval(true);
  const { calls } = await start([toolCall, done], {
    approvalRequired: true,
    approval,
  });
  const { result } = await call(await token());
  expect(result.structuredContent.status).toBe('completed');
  expect(calls).toEqual([{ value: 'ok' }]);
  expect(approval.requests).toHaveLength(1);
});

for (const includeEvents of [false, true]) {
  test(
    'domain event projection with includeEvents=' + includeEvents,
    async () => {
      await start([toolCall, done], { includeEvents });
      const { result } = await call(await token());
      const run = result.structuredContent;
      expect(run.status).toBe('completed');
      expect(run).not.toHaveProperty('steps');
      if (includeEvents) {
        expect(run.events).toHaveLength(1);
        expect(run.events[0]).toMatchObject({
          name: 'Changed',
          payload: { value: 'ok' },
          eventId: expect.any(String),
          occurredAt: expect.any(String),
          correlationId: run.runId,
          causationId: expect.any(String),
        });
      } else {
        expect(run).not.toHaveProperty('events');
        expect(JSON.stringify(result)).not.toContain('Changed');
      }
    },
  );
}

test('failed and timed-out runs are MCP successes without internal errors', async () => {
  await start(
    [
      () => {
        throw new Error('private provider diagnostic');
      },
      () => new Promise(() => {}),
    ],
    { timeoutMs: 35 },
  );
  const bearer = await token();
  for (const status of ['failed', 'timeout']) {
    const { result } = await call(bearer);
    expect(result.isError).not.toBe(true);
    expect(result.structuredContent).toEqual({
      runId: expect.any(String),
      operator: 'agent',
      status,
      ...(status === 'failed' ? { reason: 'provider_error' } : {}),
    });
    expect(JSON.stringify(result)).not.toContain('private provider diagnostic');
  }
});

test('a tool call with invalid input during the run is refused and the run completes', async () => {
  const badInput: LlmScriptEntry = {
    stopReason: 'tool_calls',
    content: [
      { type: 'tool_call', name: 'tool', id: 't', input: { value: 1 } },
    ],
  };
  const { calls, llm } = await start([badInput, done]);
  const { result } = await call(await token());
  expect(result.structuredContent.status).toBe('completed');
  expect(calls).toEqual([]);
  expect(llm.requests[1]?.messages.at(-1)).toMatchObject({
    role: 'tool',
    results: [{ isError: true, content: { code: 'invalid_input' } }],
  });
});

// --- use-case tools (issue #295) ---
const TIMEOUT_TEXT =
  'Outcome unknown: the use-case may have completed. Check before retrying.';
const callTool = (
  bearer: string,
  args: Record<string, unknown> = { value: 'ok' },
) => call(bearer, 'agent__tool', args);
const toolOn = { useCaseTools: true };

test('without the option the use-case tool is not listed and gets the uniform answer', async () => {
  await start();
  const bearer = await token();
  const list = (await rpc('tools/list', {}, bearer)).result.tools;
  expect(list.map((t: { name: string }) => t.name)).toEqual(['agent']);
  expect((await callTool(bearer)).error).toEqual({
    code: -32602,
    message: 'Unknown tool',
  });
});

test('with the option the list adds agent__tool and a valid call completes', async () => {
  const { calls } = await start([], toolOn);
  const bearer = await token();
  const list = (await rpc('tools/list', {}, bearer)).result.tools;
  expect(list.map((t: { name: string }) => t.name)).toEqual([
    'agent',
    'agent__tool',
  ]);
  const tool = list[1];
  expect(tool.inputSchema.properties).toHaveProperty('value');
  expect(tool.inputSchema.properties).not.toHaveProperty('other');
  const { result } = await callTool(bearer);
  expect(result.structuredContent).toEqual({
    runId: expect.any(String),
    operator: 'agent',
    useCase: 'tool',
    status: 'completed',
    output: { value: 'ok' },
  });
  expect(JSON.parse(result.content[0].text)).toEqual(result.structuredContent);
  expect(result.isError).toBeUndefined();
  expect(calls).toEqual([{ value: 'ok' }]);
});

test('a call that is not granted, absent, outside the operator or not allowlisted gets one identical answer', async () => {
  const { calls } = await start([], toolOn);
  const reference = await call(await token(), 'nao-existe');
  expect(reference.error).toEqual({ code: -32602, message: 'Unknown tool' });
  expect(await callTool(await token('domain:read'))).toEqual(reference);
  expect(await call(await token(), 'other__tool', { value: 'ok' })).toEqual(
    reference,
  );
  expect(await call(await token(), 'agent__outside', { other: 1 })).toEqual(
    reference,
  );
  await app.close();
  const second = await start([], { ...toolOn, allowlist: [] });
  expect(await callTool(await token())).toEqual(reference);
  expect(calls).toEqual([]);
  expect(second.calls).toEqual([]);
});

test('a module-scoped token sees the use-case tool only for its module', async () => {
  await start([], toolOn);
  const names = async (bearer: string) =>
    (await rpc('tools/list', {}, bearer)).result.tools.map(
      (t: { name: string }) => t.name,
    );
  expect(await names(await token(capability + ':app'))).toContain(
    'agent__tool',
  );
  expect(await names(await token(capability + ':other'))).toEqual([]);
});

test('invalid input reports only path and message, never the sent value', async () => {
  const { calls } = await start([], toolOn);
  const { result } = await callTool(await token(), { value: 123456789 });
  expect(result.isError).toBe(true);
  expect(result.structuredContent).toEqual({
    runId: expect.any(String),
    operator: 'agent',
    useCase: 'tool',
    status: 'failed',
    code: 'invalid_input',
    issues: [{ path: ['value'], message: expect.any(String) }],
  });
  expect(JSON.stringify(result)).not.toContain('123456789');
  expect(calls).toEqual([]);
});

test('a protected use-case is denied by the default port without a reason and does not run', async () => {
  const { calls } = await start([], { ...toolOn, approvalRequired: true });
  const { result } = await callTool(await token());
  expect(result.isError).toBe(true);
  expect(result.structuredContent).toEqual({
    runId: expect.any(String),
    operator: 'agent',
    useCase: 'tool',
    status: 'failed',
    code: 'approval_denied',
  });
  expect(JSON.stringify(result)).not.toContain('reason');
  expect(calls).toEqual([]);
});

test("the operator's timeoutMs bounds a use-case that never finishes", async () => {
  await start([], { ...toolOn, timeoutMs: 35, toolBehavior: 'hang' });
  const { result } = await callTool(await token());
  expect(result.isError).toBe(true);
  expect(result.structuredContent).toEqual({
    runId: expect.any(String),
    operator: 'agent',
    useCase: 'tool',
    status: 'timeout',
    code: 'timeout',
    message: TIMEOUT_TEXT,
  });
});

test('a failing context resolver gives the generic error and the use-case does not run', async () => {
  const { calls } = await start([], {
    ...toolOn,
    resolverError: new Error('private diagnostic'),
  });
  const reply = await callTool(await token());
  expect(reply.error).toEqual({ code: -32603, message: 'Internal error' });
  expect(JSON.stringify(reply)).not.toContain('private diagnostic');
  expect(calls).toEqual([]);
});

test('a domain error returns its code and message', async () => {
  await start([], { ...toolOn, toolBehavior: 'domain-error' });
  const { result } = await callTool(await token());
  expect(result.isError).toBe(true);
  expect(result.structuredContent).toEqual({
    runId: expect.any(String),
    operator: 'agent',
    useCase: 'tool',
    status: 'failed',
    code: 'stock_out',
    message: 'No stock left',
  });
});

test('startup refuses a use-case input that is not an object, but only with the option on', async () => {
  const bad = (f: ReturnType<typeof fixture>) => {
    (f.registry.useCases[0] as { input: unknown }).input = z.string();
    f.compileSkill();
  };
  const refused = await start([], { ...toolOn, mutate: bad }).catch(
    (error: unknown) => error,
  );
  expect(refused).toMatchObject({ code: 'config.mcp-tool-invalid' });
  await app.close();
  await start([], { mutate: bad });
});

test('events appear on a use-case call only with includeEvents', async () => {
  await start([], { ...toolOn, includeEvents: true });
  const on = (await callTool(await token())).result.structuredContent;
  expect(on.events).toEqual([
    {
      name: 'Changed',
      payload: { value: 'ok' },
      eventId: expect.any(String),
      occurredAt: expect.any(String),
      correlationId: expect.any(String),
      causationId: expect.any(String),
    },
  ]);
  await app.close();
  await start([], toolOn);
  const off = (await callTool(await token())).result.structuredContent;
  expect(off).not.toHaveProperty('events');
});

test('only a completed use-case call carries events, even with includeEvents', async () => {
  await start([], {
    ...toolOn,
    includeEvents: true,
    timeoutMs: 35,
    toolBehavior: 'hang',
    publishBeforeHang: true,
  });
  const timeout = (await callTool(await token())).result.structuredContent;
  expect(timeout.status).toBe('timeout');
  expect('events' in timeout).toBe(false);
  await app.close();
  await start([], { ...toolOn, includeEvents: true, approvalRequired: true });
  const denied = (await callTool(await token())).result.structuredContent;
  expect(denied.code).toBe('approval_denied');
  expect('events' in denied).toBe(false);
});

test('an operator registered after startup with a bad input fails every request and never runs', async () => {
  const f = fixture();
  const calls: unknown[] = [];
  const module = await Test.createTestingModule({
    imports: [
      AgenticModule.forRoot({ ...f, llm: new FakeLlm([]) }),
      AgenticHttpModule.forRoot({
        issuer: auth.issuer,
        resource,
        operatorAllowlist: ['agent'],
        useCaseTools: true,
      }),
    ],
  }).compile();
  app = module.createNestApplication(new BunAdapter({ bodyLimit: '8kb' }));
  app.setGlobalPrefix('api', {
    exclude: ['mcp', '.well-known/oauth-protected-resource/mcp'],
  });
  await app.listen(0, '127.0.0.1');
  base = await app.getUrl();
  (f.registry.useCases[0] as { input: unknown }).input = z.string();
  f.compileSkill();
  await app.get(OperatorRuntime).register(
    f.Agent,
    new Map([
      [
        f.Tool,
        {
          async execute(input: unknown) {
            calls.push(input);
            return input;
          },
        },
      ],
    ]) as never,
  );
  const bearer = await token();
  const generic = { code: -32603, message: 'Internal error' };
  expect((await rpc('tools/list', {}, bearer)).error).toEqual(generic);
  expect((await callTool(bearer, { value: 'ok' })).error).toEqual(generic);
  expect(calls).toEqual([]);
});

// Same scenario as the test above, as a helper for the tests below.
async function startWithBadInputOperator(useCaseTools = true) {
  const f = fixture();
  const calls: unknown[] = [];
  const module = await Test.createTestingModule({
    imports: [
      AgenticModule.forRoot({ ...f, llm: new FakeLlm([]) }),
      AgenticHttpModule.forRoot({
        issuer: auth.issuer,
        resource,
        operatorAllowlist: ['agent'],
        useCaseTools,
      }),
    ],
  }).compile();
  app = module.createNestApplication(new BunAdapter({ bodyLimit: '8kb' }));
  app.setGlobalPrefix('api', {
    exclude: ['mcp', '.well-known/oauth-protected-resource/mcp'],
  });
  await app.listen(0, '127.0.0.1');
  base = await app.getUrl();
  (f.registry.useCases[0] as { input: unknown }).input = z.string();
  f.compileSkill();
  await app.get(OperatorRuntime).register(
    f.Agent,
    new Map([
      [
        f.Tool,
        {
          async execute(input: unknown) {
            calls.push(input);
            return input;
          },
        },
      ],
    ]) as never,
  );
  return calls;
}

test('with a bad use-case tool the operator-by-message call also fails and does not run', async () => {
  const calls = await startWithBadInputOperator();
  const reply = await call(await token());
  expect(reply.error).toEqual({ code: -32603, message: 'Internal error' });
  expect(calls).toEqual([]);
});

test('the cause of a bad use-case tool list goes to the server log, not to the caller', async () => {
  await startWithBadInputOperator();
  const log = spyOn(console, 'error').mockImplementation(() => {});
  try {
    const reply = await rpc('tools/list', {}, await token());
    expect(reply.error).toEqual({ code: -32603, message: 'Internal error' });
    expect(log.mock.calls[0]?.[0]).toMatchObject({
      code: 'config.mcp-tool-invalid',
    });
  } finally {
    log.mockRestore();
  }
});

test('a failing context resolver wins over an invalid input on a use-case tool', async () => {
  await start([], {
    ...toolOn,
    resolverError: new Error('private diagnostic'),
  });
  const reply = await callTool(await token(), { value: 1 });
  expect(reply.error).toEqual({ code: -32603, message: 'Internal error' });
});

test('without the option a bad use-case tool is never computed and the call is unknown', async () => {
  await startWithBadInputOperator(false);
  expect((await callTool(await token())).error).toEqual({
    code: -32602,
    message: 'Unknown tool',
  });
});
