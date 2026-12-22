import type { Request } from './value-judge';

/**
 * How the driver of the value judge answers one call (#361): a copy of the plain data the operation
 * returned, or an error line. Apart from the driver so that it can be tested without the closed area.
 * The submitted code shares its process, so what it uses is taken before that code loads.
 */
const { getPrototypeOf, entries, prototype } = Object;
const { isArray } = Array;
const { isFinite } = Number;

const isScalar = (value: unknown) =>
  value === null ||
  typeof value === 'string' ||
  typeof value === 'boolean' ||
  isFinite(value);
const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  [prototype, null].includes(getPrototypeOf(value));
/** Anything that is not plain data is refused (a cycle ends the stack). A field that is `undefined` is an absent field. */
function plain(value: unknown): unknown {
  if (isScalar(value)) return value;
  if (isArray(value)) return value.map((item) => plain(item));
  if (!isPlainObject(value)) throw Error('not plain data');
  const copy = Object.create(null) as Record<string, unknown>;
  for (const [key, item] of entries(value))
    if (item !== undefined) copy[key] = plain(item);
  return copy;
}
export type App = Record<string, (input: unknown) => unknown>;
/** The reply shape of `p0-protocol`, whose parser reads these lines. */
export function reply(app: App, { id, call, input }: Request) {
  try {
    return { id, ok: plain(app[call]!(input)) };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'not an Error';
    return { id, error: { is_value_error: false, message } };
  }
}
