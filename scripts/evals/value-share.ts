import { cp, lstat, mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import ts from 'typescript';
import { listFiles } from './value-files';
import type { RunRecord } from './value-record';

/** The project as one author left it. */
export interface Copy {
  folder: string;
  by: RunRecord['sessions'][number]['model'] | 'harness';
}
/** Code of the system: no test, and not the wiring file. */
const isCounted = (path: string) =>
  /^src\/.*\.ts$/.test(path) &&
  !path.endsWith('.test.ts') &&
  path !== 'src/app.ts';

/** The lines, from 1, with code inside a function or method body: not the braces, blank lines or comments. */
export function bodyLines(text: string): Set<number> {
  const source = ts.createSourceFile(
    'file.ts',
    text,
    ts.ScriptTarget.Latest,
    true,
  );
  const lineAt = (position: number) =>
    source.getLineAndCharacterOfPosition(position).line + 1;
  const lines = new Set<number>();
  const visit = (node: ts.Node, inside: boolean) => {
    if (ts.isJSDoc(node)) return;
    const { parent } = node;
    const isBody =
      ts.isFunctionLike(parent) && 'body' in parent && parent.body === node;
    if (isBody && ts.isBlock(node) && !inside) {
      for (const statement of node.statements) visit(statement, true);
      return;
    }
    const children = node.getChildren(source);
    for (const child of children) visit(child, inside || isBody);
    if (!(inside || isBody) || children.length || !node.getWidth(source))
      return;
    const last = lineAt(node.end);
    for (let line = lineAt(node.getStart(source)); line <= last; line++)
      lines.add(line);
  };
  visit(source, false);
  return lines;
}

/**
 * Share of the final code inside function and method bodies that came from a Sonnet session (#365): each
 * line belongs to the session that wrote it, as `git blame` tells it over the copies of the run.
 */
export async function sonnetShare(copies: readonly Copy[]): Promise<number> {
  const repo = await mkdtemp(join(tmpdir(), 'eval-share-'));
  const git = (by: Copy['by'], ...args: string[]) => {
    const run = Bun.spawnSync(['git', '-C', repo, ...args], {
      env: {
        PATH: process.env.PATH,
        GIT_CONFIG_NOSYSTEM: '1',
        GIT_CONFIG_GLOBAL: '/dev/null',
        GIT_AUTHOR_NAME: by,
        GIT_AUTHOR_EMAIL: by,
        GIT_COMMITTER_NAME: by,
        GIT_COMMITTER_EMAIL: by,
      },
    });
    if (run.exitCode !== 0) throw Error(`git: ${run.stderr.toString()}`);
    return run.stdout.toString();
  };
  try {
    git('harness', 'init', '--quiet');
    let files: string[] = [];
    for (const { folder, by } of copies) {
      await rm(join(repo, 'src'), { recursive: true, force: true });
      files = [];
      for (const path of (await listFiles(folder)).filter(isCounted)) {
        if (!(await lstat(join(folder, path))).isFile()) continue;
        files.push(path);
        await mkdir(dirname(join(repo, path)), { recursive: true });
        await cp(join(folder, path), join(repo, path));
      }
      git(by, 'add', '--all', '--force');
      git(by, 'commit', '--quiet', '--allow-empty', '--message', by);
    }
    const authors: string[] = [];
    for (const path of files) {
      const blamed = git(
        'harness',
        'blame',
        '-w',
        '--line-porcelain',
        '--',
        path,
      )
        .split('\n')
        .filter((line) => line.startsWith('author '))
        .map((line) => line.slice('author '.length));
      for (const line of bodyLines(await readFile(join(repo, path), 'utf8')))
        authors.push(blamed[line - 1]!);
    }
    return authors.length
      ? authors.filter((by) => by === 'sonnet').length / authors.length
      : 0;
  } finally {
    await rm(repo, { recursive: true, force: true });
  }
}
