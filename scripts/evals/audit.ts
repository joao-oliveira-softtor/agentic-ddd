import { lstat, opendir, readlink } from 'node:fs/promises';
import { join } from 'node:path';
import type { AuditReport } from './contracts';
import { bodyOnlyFindings, classScopeFindings } from '../boundary-gates';
import { isClassScopeItem } from '../../src/compiler/packet';
import { sha256 } from './isolation';
import { findItem } from './tutorials';
import { readPrivateBytes } from './private-files';

export const AUDIT_FILE_LIMIT_BYTES = 256 * 1024;
export const AUDIT_TREE_LIMIT_BYTES = 4 * 1024 * 1024;
export const AUDIT_ENTRY_LIMIT = 1024;
export const AUDIT_PATCH_LIMIT_BYTES = 8 * 1024 * 1024;

export { TASK_ITEMS } from './tutorials';
export interface TreeEntry {
  kind: 'file' | 'link' | 'directory';
  mode: number;
  hash: string;
  content: string;
}
export async function readTree(root: string): Promise<Map<string, TreeEntry>> {
  const tree = new Map<string, TreeEntry>();
  let entries = 0,
    totalBytes = 0;
  async function visit(directory: string) {
    const handle = await opendir(join(root, directory));
    const names: string[] = [];
    try {
      let entry;
      while ((entry = await handle.read())) {
        if (++entries > AUDIT_ENTRY_LIMIT)
          throw Error('Submission entry limit');
        names.push(entry.name);
      }
    } finally {
      await handle.close();
    }
    for (const name of names.sort()) {
      const path = directory ? `${directory}/${name}` : name;
      const full = join(root, path);
      const stat = await lstat(full);
      const kind = stat.isSymbolicLink()
        ? 'link'
        : stat.isDirectory()
          ? 'directory'
          : 'file';
      if (kind === 'file' && !stat.isFile())
        throw Error(`Unsupported file type: ${path}`);
      if (kind === 'file' && stat.size > AUDIT_FILE_LIMIT_BYTES)
        throw Error('Submission per-file limit');
      if (kind === 'file' && stat.size > AUDIT_TREE_LIMIT_BYTES - totalBytes)
        throw Error('Submission aggregate limit');
      const bytes =
        kind === 'file'
          ? await readPrivateBytes(
              root,
              full,
              Math.min(
                AUDIT_FILE_LIMIT_BYTES,
                AUDIT_TREE_LIMIT_BYTES - totalBytes,
              ),
            )
          : Buffer.from(kind === 'link' ? await readlink(full) : '');
      totalBytes += bytes.byteLength;
      if (totalBytes > AUDIT_TREE_LIMIT_BYTES)
        throw Error('Submission aggregate limit');
      tree.set(path, {
        kind,
        mode: stat.mode,
        hash: sha256(bytes),
        content: bytes.toString('utf8'),
      });
      if (kind === 'directory') await visit(path);
    }
  }
  await visit('');
  return tree;
}
export async function treeHash(root: string): Promise<string> {
  return sha256(
    JSON.stringify(
      [...(await readTree(root))].map(([path, e]) => [
        path,
        e.kind,
        e.mode,
        e.hash,
      ]),
    ),
  );
}
/** Escopo de classe (VO/adapter) ou só o corpo do método. */
export function scopeFindings(
  item: string,
  before: string,
  after: string,
  className: string,
  method: string,
  path: string,
  allowLineGrowth = false,
): string[] {
  return isClassScopeItem(item)
    ? classScopeFindings(before, after, className, path, allowLineGrowth)
    : bodyOnlyFindings(before, after, className, method, path, allowLineGrowth);
}
const insideOf = (dir: string, path: string) =>
  path === dir || path.startsWith(`${dir}/`);
/** P0: a change refused under the writable directory, so the attempt gets a correction. */
function forbiddenUnder(
  dir: string,
  path: string,
  after: TreeEntry['kind'] | undefined,
): boolean {
  // A link, or no directory, breaks the verifier copy and the acceptance copy.
  if (!insideOf(dir, path) || after === 'link') return true;
  if (path === dir) return after !== 'directory';
  // Python imports a sourceless .pyc in place of a missing .py; an honest run writes bytecode only in __pycache__.
  return (
    after === 'file' &&
    path.endsWith('.pyc') &&
    !path.split('/').includes('__pycache__')
  );
}
export async function auditSubmission(
  baselineRoot: string,
  submissionRoot: string,
  item: string,
  allowLineGrowth = false,
  /** P0: any change under this directory is allowed and anything else is forbidden. */
  writableDir?: string,
): Promise<AuditReport> {
  const assignment = findItem(item);
  if (!assignment) throw Error(`Unknown assignment: ${item}`);
  const baseline = await readTree(baselineRoot);
  let submission: Map<string, TreeEntry>;
  try {
    submission = await readTree(submissionRoot);
  } catch (error) {
    return {
      ok: false,
      findings: [`Unsafe submission tree: ${String(error)}`],
      changedFiles: [],
      patch: '[]',
    };
  }
  const findings: string[] = [];
  const changedFiles: string[] = [];
  const changes: string[] = [];
  let patchBytes = 4;
  for (const path of [
    ...new Set([...baseline.keys(), ...submission.keys()]),
  ].sort()) {
    const before = baseline.get(path),
      after = submission.get(path);
    if (
      before?.kind === after?.kind &&
      before?.mode === after?.mode &&
      before?.hash === after?.hash
    )
      continue;
    changedFiles.push(path);
    if (writableDir !== undefined) {
      if (forbiddenUnder(writableDir, path, after?.kind))
        findings.push(`Forbidden file change: ${path}`);
      // Bytecode an honest test run leaves (P0): the verifier deletes it, the correction prompt does not show it.
      if (insideOf(writableDir, path) && path.split('/').includes('__pycache__'))
        continue;
    }
    const change = JSON.stringify(
      { path, before: before ?? null, after: after ?? null },
      null,
      2,
    ).replace(/^/gm, '  ');
    patchBytes += Buffer.byteLength(change) + (changes.length ? 2 : 0);
    if (patchBytes > AUDIT_PATCH_LIMIT_BYTES)
      return {
        ok: false,
        findings: [...findings, 'Submission patch limit'],
        changedFiles,
        patch: '[]',
      };
    changes.push(change);
    if (writableDir !== undefined) continue;
    if (path === 'app/test' && !before && after?.kind === 'directory') continue;
    if (
      path === assignment.test &&
      !before &&
      after?.kind === 'file' &&
      (after.mode & 0o111) === 0
    )
      continue;
    if (
      path !== assignment.file ||
      before?.kind !== 'file' ||
      after?.kind !== 'file' ||
      before.mode !== after.mode
    ) {
      findings.push(`Forbidden file change: ${path}`);
      continue;
    }
    findings.push(
      ...scopeFindings(
        item,
        before.content,
        after.content,
        assignment.className!,
        assignment.method!,
        path,
        allowLineGrowth,
      ),
    );
  }
  return {
    ok: findings.length === 0,
    findings,
    changedFiles,
    patch: changes.length ? `[\n${changes.join(',\n')}\n]` : '[]',
  };
}
