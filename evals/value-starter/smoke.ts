/**
 * `bun run smoke`: the sample calls of `smoke.json`, in order, on a new system. It shows each answer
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
// The system must not depend on the folder it is started from.
process.chdir('/');
const { createApp } = await import(path('src/app.ts'));

const problemOf = (answer: unknown, expect: unknown) => {
  if (!isPlain(answer)) return 'NOT PLAIN DATA';
  const data: unknown = JSON.parse(JSON.stringify(answer));
  return Bun.deepMatch({ data: expect }, { data }) ? null : 'NOT AS EXPECTED';
};
let failed = false;
// The same calls on two systems at once: neither may know of the other.
const [first, second] = [createApp(), createApp()];
for (const { call, input, expect } of samples) {
  const answer: unknown = first[call](input);
  const problem =
    problemOf(answer, expect) ??
    (problemOf(second[call](input), expect) && 'SHARED BY TWO SYSTEMS');
  failed ||= problem !== null;
  console.log(problem ?? 'ok', call, input, '->', answer);
  if (problem) console.log('expected', expect);
}
process.exit(failed ? 1 : 0);
