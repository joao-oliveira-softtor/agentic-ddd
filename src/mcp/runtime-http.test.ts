import { expect, test } from 'bun:test';
import { AgenticError } from '../contracts/codes';
import { OperatorRuntime } from '@agentic-ddd/runtime';
import { FakeLlm } from '@agentic-ddd/testing';
import { createRuntimeMcpHandler, useCaseToolProblem } from './runtime-http';

test('refuses insecure URLs, credentials in the public URL and ambiguous scope names at startup', () => {
  const runtime = new OperatorRuntime({ modules: [], llm: new FakeLlm([]) });
  const options = {
    issuer: 'https://auth.example',
    resource: 'https://runtime.example/mcp',
    operatorAllowlist: ['agent'],
  };
  for (const invalid of [
    { resource: 'https://runtime.example/other' },
    { resource: 'https://runtime.example/mcp/' },
    { resource: 'http://runtime.example/mcp' },
    { resource: 'https://user:pass@runtime.example/mcp' },
    // JavaScript callers can omit the issuer even when the TypeScript type requires it.
    {
      issuer: undefined as unknown as string,
      jwksUri: 'https://auth.example/keys',
    },
    { issuer: 'https://user:password@auth.example' },
    { issuer: 'https://user@auth.example' },
    { issuer: 'https://:secret@auth.example' },
    { issuer: 'https://auth.example#section' },
    // A URL object parses as an absolute URL but is not the text a configuration must hold.
    { issuer: new URL('https://auth.example') as unknown as string },
    { issuer: 'https://auth.example?tenant=A' },
    { issuer: 'http://auth.example' },
    { jwksUri: 'http://auth.example/keys' },
    { operatorAllowlist: ['foo:bar'] },
  ]) {
    expect(() =>
      createRuntimeMcpHandler(runtime, { ...options, ...invalid }),
    ).toThrow();
  }
});

test('useCaseToolProblem reports the first invalid, repeated or non-object tool', () => {
  const ok = { name: 'agent__tool', inputSchema: { type: 'object' } };
  expect(useCaseToolProblem([ok], ['agent'])).toBeNull();
  const long = { ...ok, name: 'a'.repeat(129) };
  expect(useCaseToolProblem([long], [])).toContain('name');
  expect(useCaseToolProblem([{ ...ok, name: 'a b' }], [])).toContain('name');
  expect(useCaseToolProblem([ok, ok], [])).toContain('duplicate');
  expect(useCaseToolProblem([ok], ['agent__tool'])).toContain('duplicate');
  expect(
    useCaseToolProblem([{ ...ok, inputSchema: { type: 'string' } }], []),
  ).toContain('object');
});

test('useCaseToolProblem quotes at most the first 40 characters of a bad name', () => {
  const name = `${'a'.repeat(40)}!tail`;
  expect(
    useCaseToolProblem([{ name, inputSchema: { type: 'object' } }], []),
  ).toBe(`tool name "${'a'.repeat(40)}" must match [A-Za-z0-9_-]{1,128}`);
});

test('checkTools fails startup when a use-case tool name collides with an allowlisted operator', () => {
  const stub = {
    listOperators: () => [
      { name: 'a', module: 'm' },
      { name: 'a__b', module: 'm' },
    ],
    useCaseTools: (operator: string) =>
      operator === 'a'
        ? [{ name: 'b', description: '', inputSchema: { type: 'object' } }]
        : [],
  } as unknown as OperatorRuntime;
  const handler = createRuntimeMcpHandler(stub, {
    issuer: 'https://auth.example',
    resource: 'https://runtime.example/mcp',
    operatorAllowlist: ['a', 'a__b'],
    useCaseTools: true,
  });
  expect(() => handler.checkTools()).toThrow(AgenticError);
  expect(() => handler.checkTools()).toThrow(
    expect.objectContaining({ code: 'config.mcp-tool-invalid' }),
  );
});
