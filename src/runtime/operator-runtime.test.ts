import { fixture } from '../../test/helpers/runtime';
import { expect, test } from 'bun:test';
import { rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { FakeLlm } from '@agentic-ddd/testing';
import { DomainError, type UseCase } from '@agentic-ddd/core';
import type { ApprovalPort } from './ports';
import { OperatorRuntime, createRuntime } from './index';
import { StepFailure } from './execute-step';

test('registration loads matching skill; request uses instructions, allowlist, schema and model', async () => {
  const f = fixture();
  const llm = new FakeLlm([
    { content: [{ type: 'text', text: 'done' }], stopReason: 'end' },
  ]);
  const runtime = new OperatorRuntime({ ...f, llm });
  await runtime.register(
    f.Agent,
    new Map([[f.Tool, { execute: async (input: unknown) => input }]]),
  );
  const result = await runtime.run('agent', {
    message: 'work',
    context: { customer: '7' },
  });
  expect(result.status).toBe('completed');
  const req = llm.requests[0]!;
  expect(req.model).toBe('test-model');
  expect(req.system).toBe(
    'Follow instructions\n\n# Runtime skill\nUse tool with care.\n',
  );
  expect(req.messages).toEqual([
    { role: 'user', text: 'work' },
    { role: 'user', text: 'Context: {"customer":"7"}' },
  ]);
  expect(req.tools).toEqual([
    {
      name: 'tool',
      description:
        'Do work\nWhen to use: For work\nWhen not to use: For leisure',
      inputSchema: {
        type: 'object',
        properties: { value: { type: 'string' } },
        required: ['value'],
      },
    },
  ]);
  expect(req.toolChoice).toBe('auto');
});

test('listOperators returns detached name, description and module of mounted operators only', async () => {
  const f = fixture();
  const runtime = new OperatorRuntime({ ...f, llm: new FakeLlm([]) });
  expect(runtime.listOperators()).toEqual([]);
  await runtime.register(
    f.Agent,
    new Map([[f.Tool, { execute: async (input: unknown) => input }]]),
  );
  const [listed] = runtime.listOperators();
  expect(listed).toEqual({
    name: 'agent',
    description: 'Agent',
    module: 'app',
  });
  listed!.description = 'mutated';
  expect(runtime.listOperators()[0]!.description).toBe('Agent');
});

for (const variant of [
  'missing',
  'stale',
  'no-hash',
  'changed-registry',
] as const) {
  test(`registration rejects ${variant} skill and recommends compile`, async () => {
    const f = fixture();
    if (variant === 'missing') rmSync(join(f.skillDir, 'SKILL.md'));
    if (variant === 'stale')
      writeFileSync(
        join(f.skillDir, 'SKILL.md'),
        f.skill.replace(/[a-f0-9]{64}/, '0'.repeat(64)),
      );
    if (variant === 'no-hash')
      writeFileSync(join(f.skillDir, 'SKILL.md'), '# no metadata');
    if (variant === 'changed-registry')
      f.registry.useCases[0] = {
        ...f.registry.useCases[0]!,
        description: 'changed',
      };
    const runtime = new OperatorRuntime({ ...f, llm: new FakeLlm([]) });
    expect(
      runtime.register(
        f.Agent,
        new Map([[f.Tool, { execute: async (input: unknown) => input }]]),
      ),
    ).rejects.toThrow('compile');
  });
}

test('registration fails without injected allowlisted instance or for unknown operator', async () => {
  const f = fixture();
  const runtime = new OperatorRuntime({ ...f, llm: new FakeLlm([]) });
  expect(runtime.register(f.Agent, new Map())).rejects.toThrow('instance');
  expect(runtime.run('missing', { message: 'x' })).rejects.toThrow(
    'Unknown operator',
  );
});

test('concurrent registrations of the same operator reject one instead of overwriting instances', async () => {
  const f = fixture();
  const runtime = new OperatorRuntime({ ...f, llm: new FakeLlm([]) });
  const instances = new Map([
    [f.Tool, { execute: async (input: unknown) => input }],
  ]);
  const results = await Promise.allSettled([
    runtime.register(f.Agent, instances),
    runtime.register(f.Agent, instances),
  ]);
  expect(
    results.filter((result) => result.status === 'fulfilled'),
  ).toHaveLength(1);
  const rejected = results.find((result) => result.status === 'rejected');
  expect(rejected?.status === 'rejected' && String(rejected.reason)).toContain(
    'Duplicate operator',
  );
});

test('useCase finds the declaration of its own class in the runtime registry and nothing for other classes', () => {
  const f = fixture();
  const runtime = createRuntime({ ...f, llm: new FakeLlm([]) });
  expect(runtime.useCase(f.Tool)).toBe(f.registry.useCases[0]);
  expect(runtime.useCase(f.registry.useCases[1]!.target)).toBe(
    f.registry.useCases[1]!,
  );
  expect(runtime.useCase(f.Agent)).toBeUndefined();
});

test('registration refuses a timeoutMs above the setTimeout maximum and names the reason', async () => {
  const f = fixture();
  f.registry.operators[0] = {
    ...f.registry.operators[0]!,
    limits: { ...f.registry.operators[0]!.limits, timeoutMs: 2_147_483_648 },
  };
  const runtime = new OperatorRuntime({ ...f, llm: new FakeLlm([]) });
  expect(
    runtime.register(
      f.Agent,
      new Map([[f.Tool, { execute: async (input: unknown) => input }]]),
    ),
  ).rejects.toThrow('timeoutMs must not exceed 2147483647');
});

test('the constructor refuses an invalid useCaseTimeoutMs and names the option', () => {
  const f = fixture();
  for (const useCaseTimeoutMs of [0, -1, Number.NaN, Infinity, 2_147_483_648]) {
    expect(
      () =>
        new OperatorRuntime({ ...f, llm: new FakeLlm([]), useCaseTimeoutMs }),
    ).toThrow('useCaseTimeoutMs must');
  }
  expect(
    new OperatorRuntime({ ...f, llm: new FakeLlm([]), useCaseTimeoutMs: 500 })
      .useCaseTimeoutMs,
  ).toBe(500);
  expect(
    new OperatorRuntime({ ...f, llm: new FakeLlm([]) }).useCaseTimeoutMs,
  ).toBeUndefined();
});

test('an operator may require approval for its own use-cases, never for one outside its allowlist', async () => {
  const register = (approval: 'Tool' | 'Outside') => {
    const f = fixture();
    f.registry.operators[0] = {
      ...f.registry.operators[0]!,
      requiresApproval: [f[approval]],
    };
    f.compileSkill();
    const runtime = new OperatorRuntime({ ...f, llm: new FakeLlm([]) });
    return runtime.register(
      f.Agent,
      new Map([[f.Tool, { execute: async (input: unknown) => input }]]),
    );
  };
  expect(await register('Tool')).toBeUndefined();
  // Settled to the message: an un-awaited `.rejects` can end the test before it checks.
  expect(
    await register('Outside').then(
      () => 'resolved',
      (error: Error) => error.message,
    ),
  ).toBe('Approval target outside allowlist');
});

async function mountTool(
  execute: UseCase<unknown, unknown>['execute'],
  opts: {
    protectedTool?: boolean;
    approval?: ApprovalPort;
    timeoutMs?: number;
  } = {},
) {
  const f = fixture();
  f.registry.operators[0] = {
    ...f.registry.operators[0]!,
    requiresApproval: opts.protectedTool ? [f.Tool] : [],
    limits: { maxSteps: 8, timeoutMs: opts.timeoutMs ?? 1000 },
  };
  f.compileSkill();
  const runtime = new OperatorRuntime({
    ...f,
    llm: new FakeLlm([]),
    ...(opts.approval ? { approval: opts.approval } : {}),
  });
  await runtime.register(f.Agent, new Map([[f.Tool, { execute }]]));
  return runtime;
}

test('a completed call carries the output and the ids of the call', async () => {
  const runtime = await mountTool(async (input) => input);
  const r = await runtime.callUseCase('agent', 'tool', { value: 'x' });
  expect(r).toMatchObject({
    operator: 'agent',
    useCase: 'tool',
    status: 'completed',
    result: { isError: false, content: { output: { value: 'x' } } },
    events: [],
  });
  expect(r.runId).toBeString();
});

test('an invalid input is refused without running the use-case', async () => {
  let ran = false;
  const runtime = await mountTool(async (input) => {
    ran = true;
    return input;
  });
  const r = await runtime.callUseCase('agent', 'tool', { value: 1 });
  expect(r.status).toBe('completed');
  expect(r.result).toMatchObject({
    isError: true,
    content: { code: 'invalid_input' },
  });
  expect(ran).toBe(false);
});

test('a protected use-case without an ApprovalPort is denied and does not run', async () => {
  let ran = false;
  const runtime = await mountTool(
    async (input) => {
      ran = true;
      return input;
    },
    { protectedTool: true },
  );
  const r = await runtime.callUseCase('agent', 'tool', { value: 'x' });
  expect(r.result).toMatchObject({
    isError: true,
    content: { code: 'approval_denied' },
  });
  expect(ran).toBe(false);
});

test('an approving ApprovalPort lets it run and receives the runId of the result', async () => {
  const requests: unknown[] = [];
  const runtime = await mountTool(async (input) => input, {
    protectedTool: true,
    approval: {
      request: async (req) => {
        requests.push(req);
        return { approved: true };
      },
    },
  });
  const r = await runtime.callUseCase('agent', 'tool', { value: 'x' });
  expect(r.result?.isError).toBe(false);
  expect(requests).toEqual([
    {
      operator: 'agent',
      runId: r.runId,
      useCase: 'tool',
      input: { value: 'x' },
    },
  ]);
});

test('a DomainError is the code and message of the result', async () => {
  const runtime = await mountTool(async () => {
    throw new DomainError('nope', 'not allowed');
  });
  const r = await runtime.callUseCase('agent', 'tool', { value: 'x' });
  expect(r.result).toEqual({
    isError: true,
    content: { code: 'nope', message: 'not allowed' },
  });
});

test('limits.timeoutMs bounds the call: status timeout and the signal is aborted', async () => {
  let signal: AbortSignal | undefined;
  const runtime = await mountTool(
    (_input, ctx) => {
      signal = ctx.signal;
      return new Promise(() => {});
    },
    { timeoutMs: 30 },
  );
  const r = await runtime.callUseCase('agent', 'tool', { value: 'x' });
  expect(r.status).toBe('timeout');
  expect(r.result).toBeUndefined();
  expect(signal?.aborted).toBe(true);
});

test('a call that ends before its deadline leaves the signal unaborted', async () => {
  let signal: AbortSignal | undefined;
  const runtime = await mountTool(
    async (input, ctx) => {
      signal = ctx.signal;
      return input;
    },
    { timeoutMs: 30 },
  );
  const r = await runtime.callUseCase('agent', 'tool', { value: 'x' });
  expect(r.status).toBe('completed');
  await new Promise((resolve) => setTimeout(resolve, 60));
  expect(signal?.aborted).toBe(false);
});

test('an ApprovalPort that throws rejects with StepFailure approval_error', async () => {
  const runtime = await mountTool(async (input) => input, {
    protectedTool: true,
    approval: {
      request: async () => {
        throw new Error('port down');
      },
    },
  });
  const error = await runtime
    .callUseCase('agent', 'tool', { value: 'x' })
    .catch((e: unknown) => e);
  expect(error).toBeInstanceOf(StepFailure);
  expect((error as StepFailure).reason).toBe('approval_error');
});

test('an unknown operator throws, like run', async () => {
  const runtime = await mountTool(async (input) => input);
  expect(runtime.callUseCase('missing', 'tool', {})).rejects.toThrow(
    'Unknown operator',
  );
  expect(() => runtime.useCaseTools('missing')).toThrow('Unknown operator');
});

test('useCaseTools lists the use-cases of the operator', async () => {
  const runtime = await mountTool(async (input) => input);
  expect(runtime.useCaseTools('agent').map((t) => t.name)).toEqual(['tool']);
});
