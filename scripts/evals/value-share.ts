import { cp, lstat, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import ts from 'typescript';
import { sha256 } from './isolation';
import { listFiles } from './value-files';
import type { RunRecord } from './value-record';

/** The project as one author left it. */
export interface Copy {
  folder: string;
  by: RunRecord['sessions'][number]['model'] | 'harness';
}
/** Code of the system: no test, as `bun test` finds them, and not the wiring file. */
const isCounted = (path: string) =>
  /^src\/.*\.ts$/.test(path) &&
  !/[._](test|spec)\.ts$/.test(path) &&
  path !== 'src/app.ts';

const isBody = (node: ts.Node) => {
  const { parent } = node;
  return ts.isFunctionLike(parent) && 'body' in parent && parent.body === node;
};
/** The bodies that are in no other body. */
function* bodiesIn(node: ts.Node, source: ts.SourceFile): Generator<ts.Node> {
  if (isBody(node)) yield node;
  else
    for (const child of node.getChildren(source))
      yield* bodiesIn(child, source);
}
/** The words and signs of the code, with no comment. */
function* wordsIn(node: ts.Node, source: ts.SourceFile): Generator<ts.Node> {
  if (ts.isJSDoc(node)) return;
  const children = node.getChildren(source);
  if (!children.length && node.getWidth(source)) yield node;
  for (const child of children) yield* wordsIn(child, source);
}
/** The lines, from 1, with code inside a function or method body: not the braces, blank lines or comments. */
export function bodyLines(text: string): Set<number> {
  const source = ts.createSourceFile(
    'file.ts',
    // Lines for TypeScript, and not for git.
    text.replaceAll(/[\u2028\u2029]|\r(?!\n)/g, ' '),
    ts.ScriptTarget.Latest,
    true,
  );
  const lineAt = (position: number) =>
    source.getLineAndCharacterOfPosition(position).line + 1;
  const lines = new Set<number>();
  const parts = [...bodiesIn(source, source)].flatMap((body) =>
    ts.isBlock(body) ? [...body.statements] : [body],
  );
  for (const word of parts.flatMap((part) => [...wordsIn(part, source)])) {
    const last = lineAt(word.end);
    for (let line = lineAt(word.getStart(source)); line <= last; line++)
      lines.add(line);
  }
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
      for (const file of files) await rm(join(repo, file));
      files = [];
      for (const path of (await listFiles(folder)).filter(isCounted)) {
        if (!(await lstat(join(folder, path))).isFile()) continue;
        // A name of ours: git refuses some that a model may choose.
        const file = `${sha256(path)}.ts`;
        files.push(file);
        await cp(join(folder, path), join(repo, file));
      }
      git(by, 'add', '--all', '--force');
      git(by, 'commit', '--quiet', '--allow-empty', '--message', by);
    }
    const authors: string[] = [];
    for (const file of files) {
      const blamed = git(
        'harness',
        'blame',
        '-w',
        // Code that moves, in its file or to another, keeps its author.
        '-M',
        '-C',
        '--line-porcelain',
        '--',
        file,
      )
        .split('\n')
        .filter((line) => line.startsWith('author '))
        .map((line) => line.slice('author '.length));
      for (const line of bodyLines(await readFile(join(repo, file), 'utf8')))
        authors.push(blamed[line - 1]!);
    }
    return authors.length
      ? authors.filter((by) => by === 'sonnet').length / authors.length
      : 0;
  } finally {
    await rm(repo, { recursive: true, force: true });
  }
}
