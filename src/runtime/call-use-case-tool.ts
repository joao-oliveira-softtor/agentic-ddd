import type { DomainEvent } from '@agentic-ddd/core';
import type { Deadline } from './deadline';
import { executeStep, StepFailure } from './execute-step';
import type { MountedOperator } from './operator-runtime';
import type { ApprovalPort, EventBus } from './ports';
import type { ToolStep } from './types';

export interface ToolCallScope {
  runId: string;
  causationId: string;
  deadline: Deadline;
  approval?: ApprovalPort;
  eventBus: EventBus;
  /** Called for each published batch, before it goes to the bus (the loop collects step and run events here). */
  onEvents?: (batch: readonly DomainEvent[]) => void;
  /** True for the caller's own deadline error (RunTimeout in the loop, UseCaseCallTimeout in callUseCase). */
  isExpiry: (error: unknown) => boolean;
}

/** Fills `trace.approval` and returns the decision; a port failure is a StepFailure, the caller's own expiry passes through. */
async function decideApproval(
  operator: MountedOperator,
  useCase: string,
  input: unknown,
  scope: ToolCallScope,
  trace: ToolStep,
): Promise<boolean> {
  try {
    const decision = scope.approval
      ? await scope.deadline.wait(() =>
          scope.approval!.request({
            operator: operator.record.name,
            runId: scope.runId,
            useCase,
            input,
          }),
        )
      : { approved: false, reason: 'ApprovalPort is not configured' };
    // The only read of approved; an undefined or null decision throws here: approval_error.
    const approved: unknown = decision.approved;
    // A decision that follows the type is kept by reference, as returned; outside it, a copy with approved false. Only a literal true approves.
    trace.approval =
      typeof approved === 'boolean'
        ? decision
        : {
            // The other fields, without reading approved again; text is not spread.
            ...(typeof decision === 'object'
              ? Object.fromEntries(
                  Reflect.ownKeys(decision)
                    .filter(
                      (key) =>
                        key !== 'approved' &&
                        Object.prototype.propertyIsEnumerable.call(
                          decision,
                          key,
                        ),
                    )
                    .map((key) => [
                      key,
                      (decision as unknown as Record<PropertyKey, unknown>)[
                        key
                      ],
                    ]),
                )
              : {}),
            ...(decision.reason === undefined
              ? {}
              : { reason: decision.reason }),
            approved: false,
          };
    return approved === true;
  } catch (error) {
    // A port that resolves with no decision is still the port's failure.
    if (scope.isExpiry(error)) throw error;
    throw new StepFailure('approval_error', error);
  }
}

/** One use-case tool call for the loop and the Runtime MCP: lookup, input schema, approval, executeStep. */
export async function callUseCaseTool(
  operator: MountedOperator,
  call: { name: string; input: unknown },
  scope: ToolCallScope,
  trace: ToolStep,
): Promise<{ content: unknown; isError: boolean }> {
  const tool = operator.useCases.get(call.name);
  if (!tool)
    return {
      content: { code: 'unknown_tool', name: call.name },
      isError: true,
    };
  const parsed = tool.record.input.safeParse(call.input);
  if (!parsed.success)
    return {
      content: { code: 'invalid_input', issues: parsed.error.issues },
      isError: true,
    };
  const { deadline } = scope;
  trace.policy = operator.record.requiresApproval.includes(tool.record.target)
    ? 'require_approval'
    : 'allow';
  if (trace.policy === 'require_approval') {
    const approved = await decideApproval(
      operator,
      tool.record.name,
      parsed.data,
      scope,
      trace,
    );
    if (!approved)
      return {
        content: {
          code: 'approval_denied',
          ...(trace.approval!.reason === undefined
            ? {}
            : { reason: trace.approval!.reason }),
        },
        isError: true,
      };
  }
  const outcome = await executeStep(tool.record, tool.instance, parsed.data, {
    correlationId: scope.runId,
    causationId: scope.causationId,
    signal: deadline.signal,
    check: deadline.check,
    wait: deadline.wait,
    schemaFor: operator.schemaFor,
    // One call per batch, under the caller's deadline: after timeout no later publication is admitted.
    publishEvent: async (batch) => {
      trace.events.push(...batch);
      scope.onEvents?.(batch);
      await deadline.wait(() => scope.eventBus.publish(batch));
    },
  });
  if ('domainError' in outcome)
    return {
      content: {
        code: outcome.domainError.code,
        message: outcome.domainError.message,
      },
      isError: true,
    };
  return {
    content: {
      output: outcome.output,
      events: trace.events.map(({ name, payload }) => ({ name, payload })),
    },
    isError: false,
  };
}
