import { randomUUID } from 'node:crypto';
import {
  chmod,
  cp,
  lstat,
  mkdir,
  readdir,
  rename,
  rm,
  writeFile,
} from 'node:fs/promises';
import { join } from 'node:path';

/**
 * What the harness does to a project between sessions (#364). The models wrote it, so no link inside it
 * is followed.
 */

/** Everything a session may write: all but `readOnly`. `src/` says that the folder takes new files. */
export async function writableExcept(
  root: string,
  readOnly: readonly string[],
  folder = '',
): Promise<string[]> {
  const writable: string[] = [];
  for (const entry of await readdir(join(root, folder), {
    withFileTypes: true,
  })) {
    const path = folder + entry.name;
    if (readOnly.includes(path)) continue;
    if (
      entry.isDirectory() &&
      readOnly.some((file) => file.startsWith(`${path}/`))
    )
      writable.push(
        `${path}/`,
        ...(await writableExcept(root, readOnly, `${path}/`)),
      );
    else writable.push(path);
  }
  return writable;
}

/** Writes files the project must have, over whatever a session left at their paths. */
export async function putBack(root: string, files: Record<string, string>) {
  for (const [path, text] of Object.entries(files)) {
    const names = path.split('/');
    for (let depth = 1; depth < names.length; depth++) {
      const folder = join(root, ...names.slice(0, depth));
      const stat = await lstat(folder).catch(() => null);
      if (stat?.isDirectory()) continue;
      await rm(folder, { force: true });
      await mkdir(folder);
    }
    await rm(join(root, path), { recursive: true, force: true });
    await writeFile(join(root, path), text, { flag: 'wx' });
  }
}

/**
 * Makes the tree one that can be read, copied and removed: only folders, files and links, all of ours,
 * with names that are text.
 */
export async function settle(folder: string): Promise<void> {
  await chmod(folder, 0o755);
  for (const name of await readdir(folder, { encoding: 'buffer' }))
    if (!name.equals(Buffer.from(name.toString())))
      await rename(
        Buffer.concat([Buffer.from(`${folder}/`), name]),
        join(folder, `renamed-${randomUUID()}`),
      );
  for (const entry of await readdir(folder, { withFileTypes: true })) {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) await settle(path);
    else if (entry.isFile()) {
      const { mode } = await lstat(path);
      if ((mode & 0o600) !== 0o600) await chmod(path, mode | 0o600);
    } else if (!entry.isSymbolicLink()) await rm(path);
  }
}

/** Links are copied as they are: a relative one keeps its text, and none is followed. */
export const copyProject = (from: string, to: string) =>
  cp(from, to, { recursive: true, verbatimSymlinks: true });
