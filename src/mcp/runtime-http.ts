// Runtime MCP over HTTP: one tool per mounted Operator, behind the shared OAuth resource server.
// Loaded dynamically by the NestJS module, so the MCP SDK and `jose` stay optional peers.
import {
  ProtocolError,
  ProtocolErrorCode,
  Server,
  createMcpHandler,
  getOAuthProtectedResourceMetadataUrl,
  type AuthInfo,
} from '@modelcontextprotocol/server';
import { z } from 'zod';
import { createResourceServer } from '../auth/resource-server';
import { moduleAccess } from '../auth/scopes';
import { AgenticError } from '../contracts/codes';
import { isSecureOrLoopbackUrl } from '../contracts/url';
import type {
  OperatorRunResult,
  OperatorRuntime,
  UseCaseCallResult,
} from '@agentic-ddd/runtime';
import { rejectHostOrigin } from './host-origin';
import { MCP_SERVER_VERSION } from './version';

export interface RuntimeMcpOptions {
  /** Authorization server issuer; tokens must carry exactly this `iss`. */
  readonly issuer: string;
  /** Resource identifier (RFC 8707); must be `https` (or loopback `http`) and end in exactly `/mcp`. */
  readonly resource: string;
  /** Skips JWKS discovery when set. */
  readonly jwksUri?: string;
  /** Operators exposed over MCP. A name containing `:` is refused: it would make the scope grammar ambiguous. */
  readonly operatorAllowlist: readonly string[];
  /** Builds the run context from the verified JWT claims; without it runs get no context. */
  readonly resolveContext?: (
    claims: Readonly<Record<string, unknown>>,
  ) => unknown;
  /** Adds the run's domain events to the tool result (default: off). */
  readonly includeEvents?: boolean;
  /** Also exposes each use-case of an allowlisted Operator as the tool `<operator>__<use_case>`: a direct path to the use-cases; see `docs/distribution.md`. */
  readonly useCaseTools?: boolean;
}

export interface RuntimeMcpHandler {
  fetch(request: Request, parsedBody?: unknown): Promise<Response>;
  close(): Promise<void>;
  /** Throws when the use-case tools are misconfigured; a no-op without `useCaseTools`. */
  checkTools(): void;
}

const MCP_PATH = '/mcp';
const capability = (name: string) => `operator:run:${name}`;
// Strict: any other key (context, runId, approval...) is a control field the client may not set.
const nonblank = /\S/;
const callInput = z.strictObject({ message: z.string().regex(nonblank) });
const INPUT_SCHEMA = {
  type: 'object' as const,
  properties: { message: { type: 'string', pattern: nonblank.source } },
  required: ['message'],
  additionalProperties: false,
};
// One answer for an Operator that is absent, not allowlisted or not granted: it reveals nothing.
const unknownTool = () =>
  new ProtocolError(ProtocolErrorCode.InvalidParams, 'Unknown tool');
const invalidInput = () =>
  new ProtocolError(ProtocolErrorCode.InvalidParams, 'Invalid arguments');
const internalError = () =>
  new ProtocolError(ProtocolErrorCode.InternalError, 'Internal error');

function invalidConfig(message: string): AgenticError {
  return new AgenticError('config.mcp-url-invalid', message);
}

function validate(options: RuntimeMcpOptions): URL {
  const urlFor = (field: 'issuer' | 'resource' | 'jwksUri') => {
    const value = options[field];
    if (typeof value !== 'string' || !URL.canParse(value))
      throw invalidConfig(`${field} must be an absolute URL`);
    const url = new URL(value);
    if (!isSecureOrLoopbackUrl(url))
      throw invalidConfig(`${field} must use HTTPS or loopback HTTP`);
    if (
      url.username ||
      url.password ||
      url.hash ||
      (field !== 'jwksUri' && url.search)
    )
      throw invalidConfig(`Invalid credentials, fragment or query in ${field}`);
    return url;
  };
  urlFor('issuer');
  if (options.jwksUri !== undefined) urlFor('jwksUri');
  const resource = urlFor('resource');
  if (resource.pathname !== MCP_PATH)
    throw invalidConfig(`resource must have the path ${MCP_PATH}`);
  if (options.operatorAllowlist.some((name) => !name || /[:\s]/.test(name)))
    throw new AgenticError(
      'config.not-text-list',
      'Operator names in operatorAllowlist must be nonempty and contain no whitespace or colon',
    );
  return resource;
}

// Absent, hidden by the allowlist and ungranted Operators are all simply not in this list.
function visibleOperators(
  runtime: OperatorRuntime,
  allowlist: ReadonlySet<string>,
  scopes: readonly string[],
) {
  return runtime.listOperators().filter(({ name, module }) => {
    if (!allowlist.has(name)) return false;
    const access = moduleAccess(scopes, capability(name));
    return access === 'all' || access?.has(module) === true;
  });
}

function claimsOf(info: AuthInfo | undefined): Record<string, unknown> {
  const claims = info?.extra?.claims;
  if (typeof claims !== 'object' || claims === null || Array.isArray(claims))
    throw internalError();
  return claims as Record<string, unknown>;
}

const TIMEOUT_TEXT =
  'Outcome unknown: the use-case may have completed. Check before retrying.';
const toolName = (operator: string, useCase: string) =>
  `${operator}__${useCase}`;

interface UseCaseToolEntry {
  name: string;
  operator: string;
  useCase: string;
  description: string;
  inputSchema: { type?: unknown };
}

/** First problem in the use-case tool names or schemas, or null. Names are never split back on `__`. */
export function useCaseToolProblem(
  entries: readonly { name: string; inputSchema: { type?: unknown } }[],
  messageToolNames: readonly string[],
): string | null {
  const seen = new Set(messageToolNames);
  for (const { name, inputSchema } of entries) {
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(name))
      return `tool name "${name.slice(0, 40)}" must match [A-Za-z0-9_-]{1,128}`;
    if (seen.has(name)) return `duplicate tool name "${name}"`;
    seen.add(name);
    if (inputSchema.type !== 'object')
      return `tool "${name}" input is not an object`;
  }
  return null;
}

// The only place that builds the list: every mounted allowlisted Operator is checked, visible to the token or not.
function useCaseToolsOf(
  runtime: OperatorRuntime,
  allowlist: ReadonlySet<string>,
): UseCaseToolEntry[] {
  const mounted = runtime
    .listOperators()
    .filter(({ name }) => allowlist.has(name));
  const entries = mounted.flatMap(({ name: operator }) =>
    runtime.useCaseTools(operator).map((tool) => ({
      name: toolName(operator, tool.name),
      operator,
      useCase: tool.name,
      description: tool.description,
      inputSchema: tool.inputSchema,
    })),
  );
  const problem = useCaseToolProblem(
    entries,
    mounted.map(({ name }) => name),
  );
  if (problem !== null)
    throw new AgenticError('config.mcp-tool-invalid', problem);
  return entries;
}

function projectEvents(events: UseCaseCallResult['events']) {
  return events.map((event) => ({
    name: event.name,
    payload: event.payload,
    eventId: event.eventId,
    occurredAt: event.occurredAt,
    correlationId: event.correlationId,
    causationId: event.causationId,
  }));
}

// Never spreads `content` (it always carries events) and never passes an approval `reason`.
function useCaseEnvelope(call: UseCaseCallResult, includeEvents: boolean) {
  const { runId, operator, useCase } = call;
  const head = { runId, operator, useCase };
  const events = includeEvents ? { events: projectEvents(call.events) } : {};
  if (call.status === 'timeout' || !call.result)
    return {
      isError: true,
      body: {
        ...head,
        status: 'timeout',
        code: 'timeout',
        message: TIMEOUT_TEXT,
        ...events,
      },
    };
  const content = call.result.content as Record<string, unknown>;
  if (!call.result.isError)
    return {
      isError: false,
      body: {
        ...head,
        status: 'completed',
        output: content.output,
        ...events,
      },
    };
  return {
    isError: true,
    body: {
      ...head,
      status: 'failed',
      code: content.code,
      ...(content.code === 'invalid_input' && Array.isArray(content.issues)
        ? {
            issues: content.issues.map(
              ({ path, message }: { path: unknown; message: unknown }) => ({
                path,
                message,
              }),
            ),
          }
        : {}),
      ...(typeof content.message === 'string'
        ? { message: content.message }
        : {}),
      ...events,
    },
  };
}

// JSON round-trip: the result is plain data, never a live domain object.
function project(result: OperatorRunResult, includeEvents: boolean) {
  return JSON.parse(
    JSON.stringify({
      runId: result.runId,
      operator: result.operator,
      status: result.status,
      reason: result.reason,
      output: result.output,
      ...(includeEvents ? { events: projectEvents(result.events) } : {}),
    }),
  ) as Record<string, unknown>;
}

interface Deps {
  runtime: OperatorRuntime;
  allowlist: ReadonlySet<string>;
  options: RuntimeMcpOptions;
  toolList: () => UseCaseToolEntry[];
}

type CallInfo = AuthInfo | undefined;

function reply(server: Server, body: unknown, isError: boolean) {
  const structuredContent = JSON.parse(JSON.stringify(body));
  return server.projectCallToolResult(
    {
      content: [{ type: 'text', text: JSON.stringify(structuredContent) }],
      structuredContent,
      ...(isError ? { isError } : {}),
    },
    undefined,
  );
}

function listTools(
  { runtime, allowlist, options, toolList }: Deps,
  info: CallInfo,
) {
  const visible = visibleOperators(runtime, allowlist, info?.scopes ?? []);
  const byMessage = visible.map(({ name, description }) => ({
    name,
    description,
    inputSchema: INPUT_SCHEMA,
  }));
  if (options.useCaseTools !== true) return { tools: byMessage };
  const names = new Set(visible.map(({ name }) => name));
  const direct = toolList()
    .filter(({ operator }) => names.has(operator))
    .map(({ name, description, inputSchema }) => ({
      name,
      description,
      // useCaseToolProblem checked `type === 'object'`.
      inputSchema: inputSchema as { type: 'object' },
    }));
  return { tools: [...byMessage, ...direct] };
}

async function callUseCaseDirect(
  { runtime, options }: Deps,
  server: Server,
  direct: UseCaseToolEntry,
  info: CallInfo,
  args: unknown,
) {
  try {
    if (options.resolveContext) await options.resolveContext(claimsOf(info));
    const call = await runtime.callUseCase(
      direct.operator,
      direct.useCase,
      args ?? {},
    );
    const { isError, body } = useCaseEnvelope(
      call,
      options.includeEvents === true,
    );
    return reply(server, body, isError);
  } catch {
    throw internalError();
  }
}

async function callOperator(
  { runtime, options }: Deps,
  server: Server,
  target: string,
  info: CallInfo,
  args: unknown,
) {
  const input = callInput.safeParse(args);
  if (!input.success) throw invalidInput();
  try {
    const context = options.resolveContext
      ? await options.resolveContext(claimsOf(info))
      : undefined;
    const result = await runtime.run(target, {
      message: input.data.message,
      ...(context === undefined ? {} : { context }),
    });
    return reply(
      server,
      project(result, options.includeEvents === true),
      false,
    );
  } catch {
    // Never echo a resolver, provider or runtime error to the caller.
    throw internalError();
  }
}

async function callTool(
  deps: Deps,
  server: Server,
  info: CallInfo,
  name: string,
  args: unknown,
) {
  const { runtime, allowlist, options, toolList } = deps;
  // A misconfigured tool list fails every call, including the one by message.
  const tools = options.useCaseTools === true ? toolList() : [];
  const visible = visibleOperators(runtime, allowlist, info?.scopes ?? []);
  const target = visible.find((operator) => operator.name === name);
  if (target) return callOperator(deps, server, target.name, info, args);
  if (options.useCaseTools !== true) throw unknownTool();
  const names = new Set(visible.map((operator) => operator.name));
  const direct = tools.find(
    (entry) => entry.name === name && names.has(entry.operator),
  );
  if (!direct) throw unknownTool();
  return callUseCaseDirect(deps, server, direct, info, args);
}

export function createRuntimeMcpHandler(
  runtime: OperatorRuntime,
  options: RuntimeMcpOptions,
): RuntimeMcpHandler {
  const resource = validate(options);
  const allowlist = new Set(options.operatorAllowlist);
  const resourceServer = createResourceServer({
    issuer: options.issuer,
    resource: options.resource,
    jwksUri: options.jwksUri,
    requiredScopes: [],
    supportedScopes: [...allowlist].map(capability),
  });
  const metadataPath = new URL(getOAuthProtectedResourceMetadataUrl(resource))
    .pathname;
  // A misconfiguration fails loudly: nothing is listed or run, and the cause goes to the server log only.
  const toolList = () => {
    try {
      return useCaseToolsOf(runtime, allowlist);
    } catch (error) {
      console.error(error);
      throw internalError();
    }
  };
  const deps: Deps = { runtime, allowlist, options, toolList };
  const allowed = {
    hosts: new Set([resource.host]),
    origins: new Set([resource.origin]),
  };

  // A fresh Server per request: nothing is shared between callers, so tokens cannot bleed over.
  const handler = createMcpHandler(
    () => {
      const server = new Server(
        { name: 'agentic-ddd-runtime', version: MCP_SERVER_VERSION },
        { capabilities: { tools: {} } },
      );
      server.setRequestHandler('tools/list', (_request, ctx) =>
        listTools(deps, ctx.http?.authInfo),
      );
      server.setRequestHandler('tools/call', (request, ctx) =>
        callTool(
          deps,
          server,
          ctx.http?.authInfo,
          request.params.name,
          request.params.arguments,
        ),
      );
      return server;
    },
    // Operators return their events in the call result; there is no subscription feed.
    { legacy: 'stateless', maxSubscriptions: 0 },
  );

  return {
    async fetch(request, parsedBody) {
      const { pathname } = new URL(request.url);
      if (pathname !== MCP_PATH && pathname !== metadataPath)
        return new Response('Not found', { status: 404 });
      const denied = rejectHostOrigin(request, allowed);
      if (denied) return denied;
      if (pathname === metadataPath) return resourceServer.metadata(request);
      const gated = await resourceServer.gate(request);
      if (gated instanceof Response) return gated;
      if (Array.isArray(parsedBody))
        return Response.json(
          {
            jsonrpc: '2.0',
            id: null,
            error: {
              code: ProtocolErrorCode.InvalidRequest,
              message: 'Send one MCP message per request',
            },
          },
          { status: 400 },
        );
      return handler.fetch(request, { authInfo: gated, parsedBody });
    },
    close: () => handler.close(),
    checkTools() {
      if (options.useCaseTools === true) useCaseToolsOf(runtime, allowlist);
    },
  };
}
