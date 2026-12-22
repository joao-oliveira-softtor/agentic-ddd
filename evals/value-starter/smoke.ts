/**
 * `bun run smoke`: the sample calls of `smoke.json`, in order, on one new system. It shows each answer
 * and fails when the system is not wired to the contract.
 */
interface Sample {
  call: string;
  input: Record<string, unknown>;
  expect: Record<string, unknown>;
}
/** Object literals, lists, text, finite numbers, booleans and null; a field may be `undefined`. */
const isPlain = (value: unknown): boolean => {
  if (value === null || ['string', 'boolean'].includes(typeof value))
    return true;
  if (typeof value !== 'object') return Number.isFinite(value);
  if (Array.isArray(value)) return value.every((item) => isPlain(item));
  return (
    [Object.prototype, null].includes(Object.getPrototypeOf(value)) &&
    Object.values(value).every((item) => item === undefined || isPlain(item))
  );
};

const path = (name: string) => `${import.meta.dir}/${name}`;
const samples = (await Bun.file(path('smoke.json')).json()) as Sample[];
const { createApp } = await import(path('src/app.ts'));
const app = createApp();
let failed = false;
for (const { call, input, expect } of samples) {
  const answer: unknown = app[call](input);
  const problem = !isPlain(answer)
    ? 'NOT PLAIN DATA'
    : !Bun.deepMatch({ answer: expect }, { answer })
      ? 'NOT AS EXPECTED'
      : null;
  failed ||= problem !== null;
  console.log(problem ?? 'ok', call, input, '->', answer);
  if (problem) console.log('expected', expect);
}
process.exit(failed ? 1 : 0);
