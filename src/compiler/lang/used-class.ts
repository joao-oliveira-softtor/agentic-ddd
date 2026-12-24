import ts from 'typescript';
import type { IR } from '../../contracts/ir';
import { itemOfMethod } from '../graph';
import { edited } from './signature';

/** The items with `uses`, and for each the classes its body calls by name: the ones of the static methods it uses. An instance comes through a parameter, a field or a port, so its class is not one of them. */
export function usedClasses(
  ir: IR,
): { id: string; uses: readonly string[]; classes: string[] }[] {
  const items = [...ir.entities.flatMap((e) => e.methods), ...ir.useCases];
  return items.map(({ id, uses = [] }) => ({
    id,
    uses,
    classes: uses
      .map((m) => itemOfMethod(ir, m))
      .filter((item) => item.startsWith('entity:'))
      .map((item) => item.slice(7)),
  }));
}

type Imported = {
  readonly clause: ts.ImportClause;
  /** Undefined for a default import. */
  readonly el?: ts.ImportSpecifier;
};

const importsNamed = (file: ts.SourceFile, name: string): Imported[] =>
  file.statements.flatMap((st): Imported[] => {
    const clause = ts.isImportDeclaration(st) ? st.importClause : undefined;
    if (!clause) return [];
    const named = clause.namedBindings;
    const els = named && ts.isNamedImports(named) ? [...named.elements] : [];
    return [
      ...(clause.name?.text === name ? [{ clause }] : []),
      ...els
        .filter((el) => (el.propertyName ?? el.name).text === name)
        // `type A as AType` is for the signatures, not for the bodies
        .filter((el) => !(el.isTypeOnly && el.propertyName))
        .map((el) => ({ clause, el })),
    ];
  });

/** The source with the type-only import of the class `name` made a value one; `undefined` when it imports no such class. */
export function importedAsValue(
  source: string,
  name: string,
): string | undefined {
  const file = ts.createSourceFile('t.ts', source, ts.ScriptTarget.Latest, true);
  const found = importsNamed(file, name);
  const first = found[0];
  if (!first) return undefined;
  if (found.some(({ clause, el }) => !clause.isTypeOnly && !el?.isTypeOnly))
    return source;
  const { clause, el } = first;
  const cut = (from: ts.Node, to: ts.Node) => ({
    start: from.getStart(file),
    end: to.getStart(file),
    text: '',
  });
  if (!clause.isTypeOnly) return edited(source, [cut(el!, el!.propertyName ?? el!.name)]);
  // `import type { A, B }`: the others stay type-only, one by one.
  const others = el ? el.parent.elements.filter((e) => e !== el) : [];
  return edited(source, [
    cut(clause, clause.name ?? clause.namedBindings!),
    ...others.map((e) => ({
      start: e.getStart(file),
      end: e.getStart(file),
      text: 'type ',
    })),
  ]);
}
