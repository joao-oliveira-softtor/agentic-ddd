/**
 * Every operation is synchronous, takes plain data, returns plain data and never throws. Plain data is
 * object literals, lists, text, finite numbers, booleans and null: no class instance and no `Date`.
 */
export type ErrorCode = 'ALREADY_INSIDE' | 'FULL' | 'NOT_INSIDE' | 'BANNED';
export type Result<T = unknown> =
  { ok: true; value?: T } | { ok: false; error: ErrorCode };

export interface App {
  enter(input: { plate: string; at: number }): Result;
  leave(input: { plate: string; at: number }): Result<{ fee: number }>;
  ban(input: { plate: string }): Result;
}
/** Exported by `src/app.ts` as `createApp`; each call starts an empty car park. */
export type CreateApp = () => App;
