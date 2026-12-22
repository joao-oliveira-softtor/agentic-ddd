import {
  lstat,
  open,
  readdir,
  readFile,
  readlink,
  realpath,
  rename,
} from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { sha256, within } from './isolation';
import { listFiles } from './value-files';
import { checkFingerprints } from './value-reading';

/** What the campaign keeps, and how it knows that nothing in it changed (#397). */

/** The whole text or none of it, also when the machine stops in the middle. */
export async function writeWhole(path: string, text: string) {
  const file = await open(`${path}.tmp`, 'w', 0o600);
  try {
    await file.writeFile(text);
    await file.sync();
  } finally {
    await file.close();
  }
  await rename(`${path}.tmp`, path);
}
export const writeJson = (path: string, value: unknown) =>
  writeWhole(path, JSON.stringify(value, null, 2) + '\n');
/** The text; `null` only when there is no file: any other error must not look like nothing. */
export const readIfThere = (path: string) =>
  readFile(path, 'utf8').catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return null;
    throw error;
  });
export const readJson = async (path: string): Promise<unknown> =>
  JSON.parse(await readFile(path, 'utf8'));

/** Every file and link below a folder, installed packages too. No link is followed. */
export async function* entriesOf(
  root: string,
  folder = '',
): AsyncGenerator<{ path: string; link: boolean }> {
  for (const entry of await readdir(join(root, folder), {
    withFileTypes: true,
  })) {
    const path = folder + entry.name;
    if (entry.isDirectory()) yield* entriesOf(root, `${path}/`);
    else if (entry.isFile() || entry.isSymbolicLink())
      yield { path, link: entry.isSymbolicLink() };
  }
}
/** The SHA-256 of each file, by path; a link counts by where it points. */
export async function hashTree(root: string): Promise<Record<string, string>> {
  const hashes: [string, string][] = [];
  for await (const { path, link } of entriesOf(root)) {
    const full = join(root, path);
    hashes.push([
      path,
      sha256(link ? `link ${await readlink(full)}` : await readFile(full)),
    ]);
  }
  // The folder is listed in any order.
  return Object.fromEntries(hashes.sort(([a], [b]) => (a < b ? -1 : 1)));
}
export const hashOf = (value: unknown) => sha256(JSON.stringify(value));
/** The paths that are new, gone or different. */
export const changedPaths = (
  before: Readonly<Record<string, string>>,
  now: Readonly<Record<string, string>>,
) =>
  [...new Set([...Object.keys(before), ...Object.keys(now)])].filter(
    (path) => before[path] !== now[path],
  );

/** Whether the sealed projects are the ones of the fingerprints. Nothing of what they say is told. */
export async function checkSealed(
  root: string,
  signed: Readonly<Record<string, string>>,
) {
  // The authors' records are next to the projects, and are not of this check.
  const versions = new Set(
    Object.keys(signed).map((path) => path.split('/', 2).join('/')),
  );
  const files: Record<string, Uint8Array> = {};
  for (const version of versions)
    for (const path of await listFiles(join(root, version)).catch(() => []))
      files[`${version}/${path}`] = await readFile(join(root, version, path));
  const { ok, missing, changed, unsigned } = checkFingerprints(signed, files);
  return ok
    ? null
    : `the sealed files are not the signed ones: ${missing.length} missing, ${changed.length} changed, ${unsigned.length} not signed`;
}

/** The token, from a file that only its owner can read, away from what is kept or shown to a model. */
export async function readToken(path: string, away: readonly string[]) {
  const stat = await lstat(path).catch(() => null);
  if (!stat?.isFile()) throw Error('the token file is not there');
  if (stat.uid !== process.getuid?.() || stat.mode & 0o077)
    throw Error('the token file can be read by others: chmod 600');
  const real = await realpath(path);
  // A folder that is still to be made counts by the path it will have.
  const folders = await Promise.all(
    away.map((folder) => realpath(folder).catch(() => resolve(folder))),
  );
  if (folders.some((folder) => within(folder, real)))
    throw Error('the token file is inside a folder of the campaign');
  const token = (await readFile(path, 'utf8')).trim();
  if (!/^\S{20,}$/.test(token)) throw Error('the token file has no token');
  return token;
}
/** The files whose name, content or target has the secret, as it is or in base64. */
export async function filesWith(secret: string, roots: readonly string[]) {
  // The end of the base64 changes with what comes after the secret.
  const coded = Buffer.from(secret).toString('base64').slice(0, -4);
  const forms = [secret, coded];
  const found: string[] = [];
  for (const root of roots)
    for await (const { path, link } of entriesOf(root)) {
      const full = join(root, path);
      const content = link
        ? Buffer.from(await readlink(full))
        : await readFile(full);
      if (forms.some((form) => path.includes(form) || content.includes(form)))
        found.push(full);
    }
  return found;
}
