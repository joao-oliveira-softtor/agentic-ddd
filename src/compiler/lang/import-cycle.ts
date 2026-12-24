import { posix } from 'node:path';
import ts from 'typescript';
import { literal } from '../delta/render';
import { edited } from './signature';

type Files = ReadonlyMap<string, string>;

const withoutExtension = (path: string): string => path.replace(/\.[jt]s$/, '');

/** The module file a relative specifier of `from` points at. */
function fileAt(files: Files, from: string, spec: string): string | undefined {
  if (!spec.startsWith('.')) return undefined;
  const path = posix.join(posix.dirname(from), withoutExtension(spec));
  return [`${path}.ts`, `${path}/index.ts`].find((p) => files.has(p));
}

type Link = ts.ImportDeclaration | ts.ExportDeclaration;

/** `{ type A, type B }`: a list with nothing but types. */
const onlyTypes = (list: ts.Node | undefined): boolean =>
  list !== undefined &&
  (ts.isNamedImports(list) || ts.isNamedExports(list)) &&
  list.elements.length > 0 &&
  [...list.elements].every((e) => e.isTypeOnly);

/** The declaration makes the other file load: it brings more than types. */
function loads(st: Link): boolean {
  if (ts.isExportDeclaration(st))
    return !st.isTypeOnly && !onlyTypes(st.exportClause);
  const clause = st.importClause;
  if (!clause || clause.name) return !clause?.isTypeOnly;
  return !clause.isTypeOnly && !onlyTypes(clause.namedBindings);
}

const specOf = (st: Link): string =>
  (st.moduleSpecifier as ts.StringLiteral).text;

const linksOf = (file: ts.SourceFile): Link[] =>
  file.statements.filter(
    (st): st is Link =>
      ts.isImportDeclaration(st) ||
      (ts.isExportDeclaration(st) && st.moduleSpecifier !== undefined),
  );

const decoratorNames = (n: ts.HasDecorators): string[] =>
  (ts.getDecorators(n) ?? []).map((d) => {
    const call = d.expression;
    return (ts.isCallExpression(call) ? call.expression : call).getText();
  });

/** The declaration has the decorator `one`, or another of the framework, and none whose reader may want the class of a parameter (as Nest does). */
const isOurs = (n: ts.HasDecorators, ...one: string[]): boolean => {
  const names = decoratorNames(n);
  return (
    names.some((name) => one.includes(name)) &&
    names.every((name) => name === 'Invariant' || one.includes(name))
  );
};

/** The types whose classes the emitted metadata reads while the class loads: of each method, and of the constructor. */
function metadataTypes(cls: ts.ClassDeclaration): ts.TypeNode[] {
  const built = isOurs(cls, 'AgentEntity', 'AgentValueObject');
  return cls.members.flatMap((m) => {
    if (ts.isMethodDeclaration(m) && isOurs(m, 'AgentMethod'))
      return [...m.parameters.map((p) => p.type), m.type].filter((t) => !!t);
    return built && ts.isConstructorDeclaration(m)
      ? m.parameters.map((p) => p.type).filter((t) => !!t)
      : [];
  });
}

/** The names of those types, where they are written. */
function signatureNames(file: ts.SourceFile): ts.Identifier[] {
  const found: ts.Identifier[] = [];
  const visit = (n: ts.Node): void => {
    if (ts.isTypeReferenceNode(n) && ts.isIdentifier(n.typeName))
      found.push(n.typeName);
    n.forEachChild(visit);
  };
  file.statements
    .filter(ts.isClassDeclaration)
    .flatMap(metadataTypes)
    .forEach(visit);
  return found;
}

/** The name of each class the file imports as a value from a file of its cycle -> the type that says the same and loads nothing. */
function typesInCycle(
  file: ts.SourceFile,
  inCycle: (spec: string) => boolean,
): Map<string, string> {
  const elements = file.statements
    .filter(ts.isImportDeclaration)
    .filter((st) => loads(st) && inCycle(specOf(st)))
    .flatMap((st) => {
      const named = st.importClause?.namedBindings;
      if (!named || !ts.isNamedImports(named)) return [];
      return named.elements.map((el) => ({ el, spec: specOf(st) }));
    });
  return new Map(
    elements
      .filter(({ el }) => !el.isTypeOnly)
      .map(({ el, spec }) => [
        el.name.text,
        `import(${literal(spec)}).${(el.propertyName ?? el.name).text}`,
      ]),
  );
}

/** Everything `next` leads to from `starts`, each node after all it leads to. */
function finished(
  starts: Iterable<string>,
  next: (node: string) => readonly string[],
  seen = new Set<string>(),
): string[] {
  const out: string[] = [];
  for (const start of starts) {
    if (seen.has(start)) continue;
    seen.add(start);
    const path = [{ node: start, left: next(start).values() }];
    while (path.length > 0) {
      const { node, left } = path.at(-1)!;
      const step = left.next();
      if (step.done) {
        out.push(node);
        path.pop();
      } else if (!seen.has(step.value)) {
        seen.add(step.value);
        path.push({ node: step.value, left: next(step.value).values() });
      }
    }
  }
  return out;
}

/** The cycle each node is in, by the name of one of its nodes: two nodes with the same one lead to each other (Kosaraju, linear). */
function cyclesOf(
  edges: ReadonlyMap<string, readonly string[]>,
): Map<string, string> {
  const back = new Map<string, string[]>([...edges.keys()].map((n) => [n, []]));
  for (const [from, list] of edges)
    for (const to of list) back.get(to)!.push(from);
  const order = finished(edges.keys(), (n) => edges.get(n)!).reverse();
  const seen = new Set<string>();
  return new Map(
    order.flatMap((root) =>
      finished([root], (n) => back.get(n)!, seen).map(
        (n) => [n, root] as const,
      ),
    ),
  );
}

/**
 * The files to change so that classes that import each other load. `experimentalDecorators` with
 * `emitDecoratorMetadata` reads, while a class loads, the class of each parameter and result of a
 * decorated method, and of each parameter of the constructor; in a cycle that class may not exist
 * yet. `import('./b').B` is the same type and leaves nothing to read. It adds no name to the file,
 * so none can clash with one of the text.
 */
export function breakCycles(files: Files): Map<string, string> {
  const sources = new Map(
    [...files].map(([path, content]) => [
      path,
      ts.createSourceFile(path, content, ts.ScriptTarget.Latest, true),
    ]),
  );
  const cycle = cyclesOf(
    new Map(
      [...sources].map(([path, file]) => [
        path,
        linksOf(file)
          .filter(loads)
          .flatMap((st) => fileAt(files, path, specOf(st)) ?? []),
      ]),
    ),
  );
  const out = new Map<string, string>();
  for (const [path, file] of sources) {
    const types = typesInCycle(file, (spec) => {
      const there = fileAt(files, path, spec);
      return there !== undefined && cycle.get(there) === cycle.get(path);
    });
    const edits = signatureNames(file)
      .filter((n) => types.has(n.text))
      .map((n) => ({
        start: n.getStart(),
        end: n.end,
        text: types.get(n.text)!,
      }));
    if (edits.length > 0) out.set(path, edited(file.text, edits));
  }
  return out;
}
