import type { DomainEvent } from '@agentic-ddd/core';
import { createDeadline } from './deadline';
import { callUseCaseTool } from './call-use-case-tool';
import { StepFailure } from './execute-step';
import type { ApprovalPort, EventBus, LlmPort } from './ports';
import type { MountedOperator } from './operator-runtime';
import type {
  LlmMessage,
  LlmRequest,
  OperatorRunResult,
  RunInput,
  RunStatus,
  Step,
  TerminationReason,
  ToolResult,
  ToolStep,
} from './types';

class RunTimeout extends Error {
  constructor() {
    super('Operator timeout');
  }
}

/** A single deadline covers provider, approval, execution and event delivery. */
export async function runOperator(
  operator: MountedOperator,
  input: RunInput,
  ports: { llm: LlmPort; approval?: ApprovalPort; eventBus: EventBus },
): Promise<OperatorRunResult> {
  const runId = crypto.randomUUID();
  const steps: Step[] = [];
  const events: DomainEvent[] = [];
  const messages: LlmMessage[] = [{ role: 'user', text: input.message }];
  const deadline = createDeadline(
    operator.record.limits.timeoutMs,
    () => new RunTimeout(),
  );
  const { check, wait } = deadline;
  const finish = (
    status: RunStatus,
    reason?: TerminationReason,
    output?: string,
    ...caught: [error?: unknown]
  ): OperatorRunResult => ({
    runId,
    operator: operator.record.name,
    status,
    ...(reason ? { reason } : {}),
    ...(output !== undefined ? { output } : {}),
    ...(caught.length ? { error: caught[0] } : {}),
    steps,
    events,
  });
  let failure: TerminationReason = 'invalid_context';
  try {
    if (input.context !== undefined) {
      const context = JSON.stringify(input.context);
      if (context === undefined)
        throw new TypeError('Context has no JSON representation');
      messages.push({ role: 'user', text: `Context: ${context}` });
    }
    failure = 'provider_error';
    for (let turn = 0; turn < operator.record.limits.maxSteps; turn++) {
      check();
      const request: LlmRequest = {
        model: operator.record.model,
        system: operator.system,
        tools: operator.tools,
        toolChoice: 'auto',
        messages: [...messages],
      };
      const step: Step = {
        id: crypto.randomUUID(),
        request,
        tools: [],
        events: [],
      };
      steps.push(step);
      failure = 'provider_error';
      const response = await wait(() =>
        ports.llm.complete(request, deadline.signal),
      );
      step.response = response;
      if (response.stopReason === 'max_tokens')
        return finish('failed', 'max_tokens');
      if (response.stopReason === 'refusal') return finish('failed', 'refused');
      messages.push({
        role: 'assistant',
        content: response.content,
        ...(response.providerPayload === undefined
          ? {}
          : { providerPayload: response.providerPayload }),
      });
      const calls = response.content.filter((b) => b.type === 'tool_call');
      if (!calls.length && response.stopReason === 'end')
        return finish(
          'completed',
          undefined,
          response.content
            .filter((b) => b.type === 'text')
            .map((b) => b.text)
            .join('\n'),
        );
      if (!calls.length && response.stopReason === 'tool_calls')
        return finish('failed', 'provider_error');
      const results: ToolResult[] = [];
      for (const call of calls) {
        check();
        failure = 'use_case_error';
        const trace: ToolStep = { call, events: [] };
        step.tools.push(trace);
        const outcome = await callUseCaseTool(
          operator,
          call,
          {
            runId,
            causationId: step.id,
            deadline,
            ...(ports.approval ? { approval: ports.approval } : {}),
            eventBus: ports.eventBus,
            isExpiry: (error) => error instanceof RunTimeout,
            onEvents: (batch) => {
              step.events.push(...batch);
              events.push(...batch);
            },
          },
          trace,
        ).catch((error: unknown) => {
          if (error instanceof StepFailure) return error;
          throw error;
        });
        if (outcome instanceof StepFailure)
          return finish('failed', outcome.reason, undefined, outcome.error);
        const value = { toolCallId: call.id, ...outcome };
        trace.result = value;
        results.push(value);
      }
      messages.push({ role: 'tool', results });
    }
    return finish('step_limit');
  } catch (error) {
    return error instanceof RunTimeout
      ? finish('timeout')
      : finish('failed', failure, undefined, error);
  } finally {
    deadline.dispose();
  }
}
