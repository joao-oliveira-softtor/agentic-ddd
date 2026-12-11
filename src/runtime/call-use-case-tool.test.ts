import { describe, expect, test } from 'bun:test';
import { DomainError, type DomainEvent, type UseCase } from '@agentic-ddd/core';
import { Changed, fixture } from '../../test/helpers/runtime';
import { callUseCaseTool, type ToolCallScope } from './call-use-case-tool';
import { createDeadline } from './deadline';
import { StepFailure } from './execute-step';
import type { MountedOperator } from './operator-runtime';
import type { ApprovalPort } from './ports';
import type { ApprovalDecision, ToolStep } from './types';

class Expired extends Error {}

function setup(
  execute: UseCase<unknown, unknown>['execute'] = async (input) => input,
  protectedTool = false,
  approval?: ApprovalPort,
  timeoutMs?: number,
) {
  const f = fixture();
  const operator = {
    record: {
      ...f.registry.operators[0]!,
      requiresApproval: protectedTool ? [f.Tool] : [],
    },
    module: 'app',
    system: '',
    schemaFor: () => undefined,
    tools: [],
    useCases: new Map([
      ['tool', { record: f.registry.useCases[0]!, instance: { execute } }],
    ]),
  } as unknown as MountedOperator;
  const published: DomainEvent[][] = [];
  const onEvents: DomainEvent[][] = [];
  const deadline = createDeadline(timeoutMs, () => new Expired());
  const scope: ToolCallScope = {
    runId: 'run-1',
    causationId: 'cause-1',
    deadline,
    ...(approval ? { approval } : {}),
    eventBus: {
      publish: async (batch) => void published.push([...batch]),
      subscribe: () => () => {},
    },
    onEvents: (batch) => void onEvents.push([...batch]),
    isExpiry: (e) => e instanceof Expired,
  };
  const call = (name: string, input: unknown) => {
    const trace: ToolStep = {
      call: { type: 'tool_call', id: 't1', name, input },
      events: [],
    };
    return {
      trace,
      run: () => callUseCaseTool(operator, { name, input }, scope, trace),
    };
  };
  return { call, published, onEvents, deadline, scope };
}

describe('callUseCaseTool', () => {
  test('a use-case outside the operator is unknown_tool', async () => {
    const { call } = setup();
    const { run } = call('outside', {});
    expect(await run()).toEqual({
      content: { code: 'unknown_tool', name: 'outside' },
      isError: true,
    });
  });

  test('an input the schema refuses is invalid_input with the full zod issues', async () => {
    const { call } = setup();
    const out = await call('tool', { value: 1 }).run();
    expect(out.isError).toBe(true);
    const content = out.content as { code: string; issues: unknown[] };
    expect(content.code).toBe('invalid_input');
    expect(content.issues.length).toBeGreaterThan(0);
  });

  test('without a protected policy the trace says allow and the call runs', async () => {
    const { call } = setup();
    const { trace, run } = call('tool', { value: 'a' });
    expect(await run()).toEqual({
      content: { output: { value: 'a' }, events: [] },
      isError: false,
    });
    expect(trace.policy).toBe('allow');
    expect(trace.approval).toBeUndefined();
  });

  test('no ApprovalPort denies a protected tool and records the decision', async () => {
    const { call } = setup(undefined, true);
    const { trace, run } = call('tool', { value: 'a' });
    expect(await run()).toEqual({
      content: {
        code: 'approval_denied',
        reason: 'ApprovalPort is not configured',
      },
      isError: true,
    });
    expect(trace.policy).toBe('require_approval');
    expect(trace.approval).toEqual({
      approved: false,
      reason: 'ApprovalPort is not configured',
    });
  });

  test('an approved protected tool executes, publishes under the scope and returns the events', async () => {
    const approval: ApprovalPort = {
      request: async () => ({ approved: true }),
    };
    const { call, published, onEvents } = setup(
      async (input, ctx) => {
        await ctx.publish([new Changed('x')]);
        return input;
      },
      true,
      approval,
    );
    const { trace, run } = call('tool', { value: 'a' });
    const out = await run();
    expect(out.isError).toBe(false);
    expect((out.content as { events: { name: string }[] }).events).toHaveLength(
      1,
    );
    expect(trace.approval).toEqual({ approved: true });
    expect(trace.events).toHaveLength(1);
    expect(onEvents).toHaveLength(1);
    expect(published).toHaveLength(1);
    expect(published[0]![0]!.correlationId).toBe('run-1');
    expect(published[0]![0]!.causationId).toBe('cause-1');
  });

  test("only a literal true approves: approved 'false' is denied", async () => {
    const approval: ApprovalPort = {
      request: async () => ({ approved: 'false' as unknown as boolean }),
    };
    let ran = false;
    const { call } = setup(
      async (input) => {
        ran = true;
        return input;
      },
      true,
      approval,
    );
    const out = await call('tool', { value: 'a' }).run();
    expect(out.isError).toBe(true);
    expect((out.content as { code: string }).code).toBe('approval_denied');
    expect(ran).toBe(false);
  });

  test('the trace records the applied decision: approved is a boolean, the rest stays', async () => {
    const approval: ApprovalPort = {
      request: async () =>
        ({ approved: 'false', reason: 'why' }) as unknown as {
          approved: boolean;
        },
    };
    const { call } = setup(undefined, true, approval);
    const { trace, run } = call('tool', { value: 'a' });
    await run();
    expect(trace.approval?.approved).toBe(false);
    expect(trace.approval).toMatchObject({ reason: 'why' });
  });

  test('the trace keeps every field of the decision, as the port returned it', async () => {
    const decision: ApprovalDecision & { approvedBy: string } = {
      approved: true,
      reason: 'ok',
      approvedBy: 'ana',
    };
    const approval: ApprovalPort = { request: async () => decision };
    const { call } = setup(undefined, true, approval);
    const { trace, run } = call('tool', { value: 'a' });
    await run();
    expect(trace.approval).toStrictEqual(decision);
  });

  test('without a reason the trace has no reason key', async () => {
    const approval: ApprovalPort = {
      request: async () => ({ approved: true }),
    };
    const { call } = setup(undefined, true, approval);
    const { trace, run } = call('tool', { value: 'a' });
    await run();
    expect(trace.approval).toStrictEqual({ approved: true });
  });

  test('the trace keeps the approval reason of any decision object', async () => {
    class Busy {
      approved = false;
      get reason() {
        return 'busy';
      }
    }
    const approval: ApprovalPort = { request: async () => new Busy() };
    const { call } = setup(undefined, true, approval);
    const { trace, run } = call('tool', { value: 'a' });
    await run();
    expect(trace.approval?.approved).toBe(false);
    expect(trace.approval?.reason).toBe('busy');
  });

  test('a decision that follows the type is recorded as the very object the port returned', async () => {
    class Granted {
      approved = true;
    }
    const decision = new Granted();
    const approval: ApprovalPort = { request: async () => decision };
    const { call } = setup(undefined, true, approval);
    const { trace, run } = call('tool', { value: 'a' });
    await run();
    expect(trace.approval).toBe(decision);
  });

  test('a decision that follows the type is not read beyond approved, even a reason that throws', async () => {
    class Granted {
      approved = true;
      get reason(): string {
        throw new Error('boom');
      }
    }
    const decision = new Granted();
    const approval: ApprovalPort = { request: async () => decision };
    const { call } = setup(undefined, true, approval);
    const { trace, run } = call('tool', { value: 'a' });
    const out = await run();
    expect(out.isError).toBe(false);
    expect(trace.approval).toBe(decision);
  });

  test('a string decision, outside the type, is denied and recorded as approved false only', async () => {
    const approval: ApprovalPort = {
      request: async () => 'yes' as unknown as ApprovalDecision,
    };
    const { call } = setup(undefined, true, approval);
    const { trace, run } = call('tool', { value: 'a' });
    const out = await run();
    expect(out.content).toMatchObject({ code: 'approval_denied' });
    expect(trace.approval).toStrictEqual({ approved: false });
  });

  test('approved is read once: a getter that answers false and then true is denied', async () => {
    let reads = 0;
    const decision = {
      get approved() {
        reads += 1;
        return reads > 1;
      },
    };
    const approval: ApprovalPort = { request: async () => decision };
    let ran = false;
    const { call } = setup(
      async (input) => {
        ran = true;
        return input;
      },
      true,
      approval,
    );
    const { trace, run } = call('tool', { value: 'a' });
    const out = await run();
    // Assertions that read trace.approval.approved would add reads, so they come last.
    expect(reads).toBe(1);
    expect(out.content).toMatchObject({ code: 'approval_denied' });
    expect(out.content).not.toHaveProperty('reason');
    expect(ran).toBe(false);
    expect(trace.approval).toBe(decision);
  });

  test('approved is read once: a getter that answers true and then false is approved', async () => {
    let reads = 0;
    const decision = {
      get approved() {
        reads += 1;
        return reads === 1;
      },
    };
    const approval: ApprovalPort = { request: async () => decision };
    let ran = false;
    const { call } = setup(
      async (input) => {
        ran = true;
        return input;
      },
      true,
      approval,
    );
    const { trace, run } = call('tool', { value: 'a' });
    const out = await run();
    expect(reads).toBe(1);
    expect(out.isError).toBe(false);
    expect(ran).toBe(true);
    expect(trace.approval).toBe(decision);
  });

  test('approved is read once outside the type too: the copy skips it', async () => {
    let reads = 0;
    const decision = {
      get approved() {
        reads += 1;
        return 'yes';
      },
      reason: 'r',
      extra: 1,
    };
    const approval: ApprovalPort = {
      request: async () => decision as unknown as ApprovalDecision,
    };
    const { call } = setup(undefined, true, approval);
    const { trace, run } = call('tool', { value: 'a' });
    const out = await run();
    expect(reads).toBe(1);
    expect(out.content).toMatchObject({ code: 'approval_denied' });
    expect(trace.approval).toStrictEqual({
      reason: 'r',
      extra: 1,
      approved: false,
    } as ApprovalDecision);
  });

  test('the copy of a decision outside the type keeps its symbol-keyed fields', async () => {
    const tag = Symbol('tag');
    const decision = { approved: 'yes', [tag]: 1 };
    const approval: ApprovalPort = {
      request: async () => decision as unknown as ApprovalDecision,
    };
    const { call } = setup(undefined, true, approval);
    const { trace, run } = call('tool', { value: 'a' });
    const out = await run();
    expect(out.content).toMatchObject({ code: 'approval_denied' });
    expect(
      (trace.approval as unknown as Record<PropertyKey, unknown>)[tag],
    ).toBe(1);
    expect(trace.approval?.approved).toBe(false);
  });

  test('the copy of a decision outside the type leaves out non-enumerable fields', async () => {
    const decision = Object.defineProperty(
      { approved: 'yes', shown: 1 },
      'hidden',
      { value: 2, enumerable: false },
    );
    const approval: ApprovalPort = {
      request: async () => decision as unknown as ApprovalDecision,
    };
    const { call } = setup(undefined, true, approval);
    const { trace, run } = call('tool', { value: 'a' });
    const out = await run();
    expect(out.content).toMatchObject({ code: 'approval_denied' });
    expect(trace.approval).toStrictEqual({
      shown: 1,
      approved: false,
    } as unknown as ApprovalDecision);
  });

  test('a DomainError of the use-case is the code and message, isError true', async () => {
    const { call } = setup(async () => {
      throw new DomainError('nope', 'not allowed');
    });
    expect(await call('tool', { value: 'a' }).run()).toEqual({
      content: { code: 'nope', message: 'not allowed' },
      isError: true,
    });
  });

  test('an ApprovalPort that throws becomes StepFailure approval_error', async () => {
    const boom = new Error('down');
    const { call } = setup(undefined, true, {
      request: async () => {
        throw boom;
      },
    });
    const { trace, run } = call('tool', { value: 'a' });
    const error = await run().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(StepFailure);
    expect(error).toMatchObject({ reason: 'approval_error', error: boom });
    expect(trace.approval).toBeUndefined();
  });

  test('a deadline that expires during approval rethrows the deadline error, not StepFailure', async () => {
    const { call } = setup(
      undefined,
      true,
      { request: () => new Promise(() => {}) },
      5,
    );
    const error = await call('tool', { value: 'a' })
      .run()
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(Expired);
  });

  test('a scope without onEvents still publishes the events of the call', async () => {
    const { call, published, scope } = setup(async (input, ctx) => {
      await ctx.publish([new Changed('x')]);
      return input;
    });
    delete scope.onEvents;
    const out = await call('tool', { value: 'a' }).run();
    expect(out.isError).toBe(false);
    expect(published).toHaveLength(1);
  });
});
