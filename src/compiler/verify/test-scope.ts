import { readFileSync } from 'node:fs';
import { relative, resolve } from 'node:path';

const PATH_ARGUMENT = /^(\.\.?\/|\/)/;

export const posix = (path: string): string => path.replaceAll('\\', '/');

const isPath = (arg: string): boolean => PATH_ARGUMENT.test(arg);

/** A path right after a flag without `=` (`--preload ./setup.ts`) may be that flag's value. */
function mayBeFlagValue(args: readonly string[], i: number): boolean {
  const before = args[i - 1];
  return (
    isPath(args[i]!) &&
    before !== undefined &&
    before.startsWith('-') &&
    !before.includes('=')
  );
}

/** True when a path of the `bun test` command may be a flag's value (`--preload ./setup.ts`), so the command cannot be narrowed. */
export const hasAmbiguousPath = (command: readonly string[]): boolean => {
  const args = command.slice(2);
  return args.some((_, i) => mayBeFlagValue(args, i));
};

/** True when the bunfig of the project turns coverage on: Bun lets it (and its `coverageDir`) beat the command line, so a run would write the coverage report into the project. An unreadable bunfig is the base run's problem. */
export const coverageOnInBunfig = (root: string): boolean => {
  try {
    const config = Bun.TOML.parse(
      readFileSync(resolve(root, 'bunfig.toml'), 'utf8'),
    ) as { test?: { coverage?: unknown } };
    return config.test?.coverage === true;
  } catch {
    return false;
  }
};

const BUNDLED_FLAGS = /^-[a-z]{2,}$/i;

/**
 * True when the command has an argument that cannot be told from a name filter or a bundled flag: a bare word (`app`, or the value of a flag written with a space, `--coverage-dir out`), or `-uu`. Bun takes every argument that does not start with `./`, `../` or `/` as a filter on test file paths, even an existing path, and loads every test file it matches; and a bundled flag can hide `-u`: the covering tests could not be run alone.
 */
export const hasLooseArgument = (command: readonly string[]): boolean =>
  command
    .slice(2)
    .some((arg) =>
      arg.startsWith('-') ? BUNDLED_FLAGS.test(arg) : !isPath(arg),
    );

/** No configured scope means every file is in scope; '' is the root itself. */
const underAny = (file: string, scopes: readonly string[]): boolean =>
  scopes.length === 0 ||
  scopes.some((s) => s === '' || file === s || file.startsWith(`${s}/`));

/**
 * Narrows a `bun test` command to `files`, keeping its flags and only the
 * files that sit under one of its configured paths (`test/evals-*` stay out).
 * Returns null when nothing is left to run. Any other command, or one where a
 * path may be the value of a flag (`--preload ./setup.ts`), is returned whole.
 * shortcut: an ambiguous command runs whole; write `--flag=value` to narrow it.
 */
export function scopedTestCommand(
  command: readonly string[],
  root: string,
  files: readonly string[],
): string[] | null {
  const args = command.slice(2);
  if (command[1] !== 'test' || hasAmbiguousPath(command)) return [...command];
  const scopes = args
    .filter(isPath)
    .map((arg) => posix(relative(root, resolve(root, arg))));
  const selected = files.map(posix).filter((file) => underAny(file, scopes));
  return selected.length
    ? [
        ...command.slice(0, 2),
        ...args.filter((arg) => !isPath(arg)),
        ...selected.map((file) => `./${file}`),
      ]
    : null;
}
