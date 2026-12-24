import { randomUUID } from 'node:crypto';
import {
  chmod,
  cp,
  lstat,
  mkdir,
  readdir,
  readFile,
  readlink,
  rename,
  rm,
  rmdir,
  writeFile,
} from 'node:fs/promises';
import { join } from 'node:path';

/**
 * What the harness does to a project between sessions (#364). The models wrote it, so no link inside it
 * is followed. A path is relative to the project and uses `/`.
 */
type MayWrite = (path: string) => boolean;

/** Every file, link and folder (`src/`) of a project, but for installed packages. */
async function walk(root: string, folder = ''): Promise<string[]> {
  const paths: string[] = [];
  for (const entry of await readdir(join(root, folder), {
    withFileTypes: true,
  })) {
    const path = folder + entry.name;
    if (!entry.isDirectory()) paths.push(path);
    else if (entry.name !== 'node_modules')
      paths.push(`${path}/`, ...(await walk(root, `${path}/`)));
  }
  return paths;
}
export const listFiles = async (root: string) =>
  (await walk(root)).filter((path) => !path.endsWith('/'));
/** The `writable` of a session: its files, and every folder, where it may create others. */
export const writableIn = async (root: string, mayWrite: MayWrite) =>
  [...(await walk(root)), 'node_modules'].filter(
    (path) => path.endsWith('/') || mayWrite(path),
  );

/** Removes what is at `path`, and leaves real folders above it. */
export async function clear(root: string, path: string) {
  const names = path.split('/');
  for (let depth = 1; depth < names.length; depth++) {
    const folder = join(root, ...names.slice(0, depth));
    const stat = await lstat(folder).catch(() => null);
    if (stat?.isDirectory()) continue;
    await rm(folder, { force: true });
    await mkdir(folder);
  }
  await rm(join(root, path), { recursive: true, force: true });
}
/** Writes files of the harness, over whatever a session left at their paths. */
export async function putBack(root: string, files: Record<string, string>) {
  for (const [path, text] of Object.entries(files)) {
    await clear(root, path);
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

/** A text that differs whenever two files or links do. */
async function contentOf(path: string): Promise<string> {
  const stat = await lstat(path);
  return stat.isSymbolicLink()
    ? `link ${await readlink(path)}`
    : `file ${await readFile(path, 'latin1')}`;
}
/** Leaves what a session may not write as it was in `before`, the copy made when it started. Returns the paths it undid. */
export async function confine(
  root: string,
  before: string,
  mayWrite: MayWrite,
): Promise<string[]> {
  const kept = (await listFiles(before)).filter((path) => !mayWrite(path));
  const found = (await listFiles(root)).filter((path) => !mayWrite(path));
  const undone = found.filter((path) => !kept.includes(path));
  for (const path of undone) await rm(join(root, path));
  for (const path of kept)
    if (
      !found.includes(path) ||
      (await contentOf(join(root, path))) !==
        (await contentOf(join(before, path)))
    ) {
      undone.push(path);
      await clear(root, path);
      await cp(join(before, path), join(root, path), {
        verbatimSymlinks: true,
      });
    }
  // An empty folder is something too: one in `changes/` is a proposal without its file. The inner ones first.
  const folders = (await walk(root)).filter((path) => path.endsWith('/'));
  const there = await walk(before);
  for (const folder of folders.reverse())
    if (!there.includes(folder) && !mayWrite(`${folder}file`))
      await rmdir(join(root, folder)).catch(() => {});
  return undone;
}

/** Links are copied as they are: a relative one keeps its text, and none is followed. */
export const copyProject = (from: string, to: string) =>
  cp(from, to, { recursive: true, verbatimSymlinks: true });
