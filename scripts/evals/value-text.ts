import ts from 'typescript';
import { listFiles } from './value-files';
import type { Run } from './value-runner';
import { readWritten, verdictOf } from './value-work';

/**
 * From the text that Sonnet writes in F to the code of the project (#418). The framework does it, in the closed
 * area; here are the commands, the files that may come back, and what the harness reads in the code after them.
 */
const SLUG = 'from-the-text';
/** Nobody fills the reason in: the text is where it is. */
const REASON = 'The text of the module was written or altered.';
const agentic = 'bun run --silent agentic';
const MAKE = `set -e
${agentic} generate --allow-remove
if said=$(${agentic} compile --draft-change ${SLUG} 2>&1)
then sed -i 's/^<!--.*-->$/${REASON}/' changes/*-${SLUG}/proposal.md
else case "$said" in
  *'[proposal.draft-no-change]'*) ;;
  *) echo "$said" >&2; exit 1 ;;
esac; fi
${agentic} compile`;

const isTest = (path: string) => path.endsWith('.test.ts');
const isCode = (path: string) =>
  /^src\/system\/.+\.ts$/.test(path) && !isTest(path);
/** What `generate` and `compile` write, and nothing that a person or a model does. */
export const isMade = (path: string) =>
  isCode(path) ||
  /^(changes|\.agentic|\.(agents|claude)\/skills\/(?!agentic-ddd(\/|$))[^/]+)(\/|$)/.test(
    path,
  ) ||
  path === 'AGENTS.md' ||
  path === 'CLAUDE.md';

/** A warning that asks for code by hand, which nobody writes in F. */
const UNSOLVED =
  /^warning: (code is missing in |.* (is|are) not compared with the text: )/;
/** Makes the code from the text. Says what is wrong with the text, if something is. */
export async function makeCode(run: Run): Promise<string | undefined> {
  const result = await run.make('generate', ['sh', '-c', MAKE], isMade);
  const { passed, output } = verdictOf([result]);
  if (!passed) return output || 'the commands did not end';
  const unsolved = output.split('\n').filter((line) => UNSOLVED.test(line));
  return unsolved.length ? [...new Set(unsolved)].join('\n') : undefined;
}

interface Method {
  /** As in the id of its item: `Visit.leave`. */
  name: string;
  firstLine: number;
  lastLine: number;
  written: boolean;
}
const sourceOf = (text: string) => {
  const source = ts.createSourceFile(
    'file.ts',
    text,
    ts.ScriptTarget.Latest,
    true,
  );
  const linesOf = (node: ts.Node) => {
    const lineAt = (position: number) =>
      source.getLineAndCharacterOfPosition(position).line + 1;
    return {
      firstLine: lineAt(node.getStart()),
      lastLine: lineAt(node.end),
    };
  };
  return { source, linesOf };
};
export function methodsIn(text: string): Method[] {
  const { source, linesOf } = sourceOf(text);
  return source.statements.filter(ts.isClassDeclaration).flatMap((owner) =>
    owner.members.filter(ts.isMethodDeclaration).map((method) => ({
      name: `${owner.name?.text}.${method.name.getText()}`,
      ...linesOf(method),
      written: !/\bnotImplemented\(\)/.test(method.body?.getText() ?? ''),
    })),
  );
}
/** The methods in the code of the system, tests apart. */
export async function methodsOf(root: string): Promise<Method[]> {
  const found: Method[] = [];
  for (const path of await listFiles(root))
    if (isCode(path)) found.push(...methodsIn(await readWritten(root, path)));
  return found;
}

interface Item {
  id: string;
  obligations: readonly string[];
  /** `src/system/domain/visit.ts:12` */
  source: string;
}
const quotedIn = (text: string) =>
  [...text.matchAll(/['"`]([a-z]+:[^'"`\s]+)['"`]/g)].map(([, id]) => id!);
/** The items whose code or test is at a line of a file. */
export function itemsAt(
  items: readonly Item[],
  path: string,
  line: number,
  text: string,
): string[] {
  const at = (part: { firstLine: number; lastLine: number }) =>
    part.firstLine <= line && line <= part.lastLine;
  if (isTest(path)) {
    const { source, linesOf } = sourceOf(text);
    const quoted = source.statements
      .filter((statement) => at(linesOf(statement)))
      .flatMap((statement) => quotedIn(statement.getText()));
    return items
      .filter((i) => [i.id, ...i.obligations].some((id) => quoted.includes(id)))
      .map((i) => i.id);
  }
  const method = `method:${methodsIn(text).find(at)?.name}`;
  const owner =
    items.find((i) => i.id === method || i.obligations.includes(method)) ??
    // What is in no method, or in one that the text does not have, belongs to the item above it.
    items
      .map((item) => ({ item, start: startIn(item, path) }))
      .filter(({ start }) => start <= line)
      .sort((a, b) => b.start - a.start)[0]?.item;
  return owner ? [owner.id] : [];
}
const startIn = ({ source }: Item, path: string) =>
  source.startsWith(`${path}:`) ? Number(source.slice(path.length + 1)) : NaN;

const idsOf = (items: readonly Item[]) =>
  items.flatMap((i) => [i.id, ...i.obligations]);
/**
 * The items whose tests name an id that the text no longer has, as a method taken out of `uses`: `verify` of the
 * change refuses it, and it reopens no item.
 */
export async function staleTests(
  root: string,
  before: readonly Item[],
  now: readonly Item[],
) {
  const there = idsOf(now);
  // A criterion leaves its item when its change is archived, and still exists.
  const gone = idsOf(before).filter(
    (id) => !there.includes(id) && !id.startsWith('criterion:'),
  );
  const stale = new Map<string, string>();
  const left: string[] = [];
  for (const path of (await listFiles(root)).filter(isTest)) {
    const lines = (await readWritten(root, path)).split('\n');
    for (const [index, line] of lines.entries())
      for (const id of gone.filter((id) => quotedIn(line).includes(id))) {
        const at = itemsAt(now, path, index + 1, lines.join('\n'));
        const owner = before.find((i) => i.obligations.includes(id))?.id;
        const ids = at.length
          ? at
          : now.map((i) => i.id).filter((i) => i === owner);
        const said = `${path}:${index + 1}: a test covers ${id}, which the text no longer has`;
        for (const item of ids) add(stale, item, said);
        if (!ids.length) left.push(said);
      }
  }
  return { stale, left };
}
const add = (to: Map<string, string>, id: string, line: string) =>
  to.set(id, [to.get(id), line].filter(Boolean).join('\n'));

/** What the typecheck says of the code that Haiku wrote for the text before: a field that is gone breaks a body, and reopens no item. */
export async function typecheck(run: Run, items: readonly Item[]) {
  const { passed, output } = verdictOf([
    await run.command('typecheck', ['bun', 'run', 'typecheck']),
  ]);
  const broken = new Map<string, string>();
  const left: string[] = [];
  if (passed) return { broken, left };
  // An error goes on in the lines below it, which begin with a space.
  for (const error of output.split(/\n(?=\S)/)) {
    const [, path, line] = /^([^\s(]+)\((\d+),\d+\): error /.exec(error) ?? [];
    if (path === undefined) continue;
    const text = await readWritten(run.root, path);
    const ids = itemsAt(items, path, Number(line), text);
    for (const id of ids) add(broken, id, error);
    if (!ids.length) left.push(error);
  }
  // It failed, and nothing says where.
  if (!broken.size && !left.length) left.push(output);
  return { broken, left };
}
