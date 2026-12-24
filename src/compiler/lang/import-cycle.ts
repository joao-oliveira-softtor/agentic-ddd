import { posix } from 'node:path';
import ts from 'typescript';
import { closureOf } from '../graph';
import { edited, identifiersOf } from './signature';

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

const isAgentMethod = (m: ts.ClassElement): m is ts.MethodDeclaration =>
  ts.isMethodDeclaration(m) &&
  !!ts
    .getDecorators(m)
    ?.some((d) => /^@AgentMethod\b/.test(d.getText()));

/** The names in the parameter and return types of the methods with `@AgentMethod`. */
function signatureNames(file: ts.SourceFile): ts.Identifier[] {
  const found: ts.Identifier[] = [];
  const visit = (n: ts.Node): void => {
    if (ts.isTypeReferenceNode(n) && ts.isIdentifier(n.typeName))
      found.push(n.typeName);
    n.forEachChild(visit);
  };
  for (const m of file.statements
    .filter(ts.isClassDeclaration)
    .flatMap((c) => [...c.members])
    .filter(isAgentMethod))
    for (const type of [...m.parameters.map((p) => p.type), m.type])
      if (type) visit(type);
  return found;
}

/** The named value imports of a file whose module imports the file back, directly or not. */
function importedInCycle(
  file: ts.SourceFile,
  comesBack: (spec: string) => boolean,
): ts.ImportSpecifier[] {
  return file.statements
    .filter(ts.isImportDeclaration)
    .filter((st) => loads(st) && comesBack(specOf(st)))
    .flatMap((st) => {
      const named = st.importClause?.namedBindings;
      return named && ts.isNamedImports(named) ? [...named.elements] : [];
    })
    .filter((el) => !el.isTypeOnly);
}

const exportedName = (el: ts.ImportSpecifier): string =>
  (el.propertyName ?? el.name).text;

/** The type-only name of an imported class: the one the declaration has, or a new one that nothing in the file uses. */
function typeName(
  el: ts.ImportSpecifier,
  taken: ReadonlySet<string>,
): { alias: string; known: boolean } {
  const exported = exportedName(el);
  const known = el.parent.elements.find(
    (e) => e.isTypeOnly && exportedName(e) === exported,
  );
  if (known) return { alias: known.name.text, known: true };
  let alias = `${exported}Type`;
  while (taken.has(alias)) alias += '_';
  return { alias, known: false };
}

/** The file with its signatures on type-only names, for each of `imported`; the same text when none is in a signature. */
function onTypes(
  file: ts.SourceFile,
  imported: readonly ts.ImportSpecifier[],
): string {
  const names = signatureNames(file);
  const taken = identifiersOf(file);
  const edits = imported.flatMap((el) => {
    const uses = names.filter((n) => n.text === el.name.text);
    if (uses.length === 0) return [];
    const { alias, known } = typeName(el, taken);
    const added = known ? '' : `, type ${exportedName(el)} as ${alias}`;
    return [
      { start: el.end, end: el.end, text: added },
      ...uses.map((n) => ({ start: n.getStart(), end: n.end, text: alias })),
    ];
  });
  return edited(file.text, edits);
}

/**
 * The files to change so that classes that import each other load. `experimentalDecorators` with
 * `emitDecoratorMetadata` reads, while the class loads, the class of each parameter and result of a
 * decorated method; in a cycle that class may not exist yet. A type-only name leaves nothing to
 * read, and the value import stays for the bodies.
 */
export function breakCycles(files: Files): Map<string, string> {
  const sources = new Map(
    [...files].map(([path, content]) => [
      path,
      ts.createSourceFile(path, content, ts.ScriptTarget.Latest, true),
    ]),
  );
  const next = (path: string): string[] =>
    linksOf(sources.get(path)!)
      .filter(loads)
      .flatMap((st) => fileAt(files, path, specOf(st)) ?? []);
  const out = new Map<string, string>();
  for (const [path, file] of sources) {
    if (!file.text.includes('@AgentMethod')) continue;
    const comesBack = (spec: string): boolean => {
      const there = fileAt(files, path, spec);
      return there !== undefined && closureOf([there], next).has(path);
    };
    const text = onTypes(file, importedInCycle(file, comesBack));
    if (text !== file.text) out.set(path, text);
  }
  return out;
}
