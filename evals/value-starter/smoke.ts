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
// Each call has an input of its own: a system may keep what it receives.
const ask = (app: ReturnType<typeof createApp>, { call, input }: Sample) =>
  app[call](structuredClone(input)) as unknown;
// A first system that already worked: the next one must know nothing of it.
ask(createApp(), samples[0]!);
const app = createApp();
let failed = false;
for (const sample of samples) {
  const answer = ask(app, sample);
  const problem = problemOf(answer, sample.expect);
  failed ||= problem !== null;
  console.log(problem ?? 'ok', sample.call, sample.input, '->', answer);
  if (problem) console.log('expected', sample.expect);
}
if (failed)
  console.log(
    'Another createApp() was used before: each one must start empty.',
  );
process.exit(failed ? 1 : 0);
