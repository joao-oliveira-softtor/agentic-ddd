import ts from 'typescript';
import type { IR } from '../../contracts/ir';
import { dataName, lcFirst, pascalOfSnake } from '../delta/schema';
import { declaredNames, type Fragment } from '../delta/splice';
import { holdsData, isDataMember } from './signature';

// What the renderer writes, by AST shape (decorators, signatures and generated regions are ignored).
// A declaration is a skeleton, and so safe to remove, only when it holds nothing else.

const sourceOf = (content: string): ts.SourceFile =>
  ts.createSourceFile('r.ts', content, ts.ScriptTarget.Latest, true);

const classIn = (file: ts.SourceFile, name: string) =>
  file.statements.find(
    (st): st is ts.ClassDeclaration =>
      ts.isClassDeclaration(st) && st.name?.text === name,
  );

/** The renderer writes no comment, so any comment in the node or attached before it is hand-written. */
function hasComment(source: ts.SourceFile, node: ts.Node): boolean {
  const scanner = ts.createScanner(
    ts.ScriptTarget.Latest,
    false,
    ts.LanguageVariant.Standard,
    source.text,
    undefined,
    node.getFullStart(),
    node.end - node.getFullStart(),
  );
  for (
    let k = scanner.scan();
    k !== ts.SyntaxKind.EndOfFileToken;
    k = scanner.scan()
  )
    if (
      k === ts.SyntaxKind.SingleLineCommentTrivia ||
      k === ts.SyntaxKind.MultiLineCommentTrivia
    )
      return true;
  return false;
}

const nameOfMember = (m: ts.ClassElement): string | undefined =>
  m.name && ts.isIdentifier(m.name) ? m.name.text : undefined;

const isCall = (
  node: ts.Node | undefined,
  args: number,
  callee: (e: ts.Expression) => boolean,
) =>
  node !== undefined &&
  ts.isCallExpression(node) &&
  node.arguments.length === args &&
  callee(node.expression);

/** The body is exactly `return notImplemented();`. */
function notImplementedBody(m: ts.ClassElement): boolean {
  if (!ts.isMethodDeclaration(m)) return false;
  const [only, ...more] = m.body?.statements ?? [];
  return (
    more.length === 0 &&
    only !== undefined &&
    ts.isReturnStatement(only) &&
    isCall(
      only.expression,
      0,
      (e) => ts.isIdentifier(e) && e.text === 'notImplemented',
    )
  );
}

const hasModifiers = (p: ts.ParameterDeclaration, ...kinds: ts.SyntaxKind[]) =>
  kinds.every((k) => p.modifiers?.some((m) => m.kind === k));

/** `constructor(private readonly a: A, ...) {}`, one parameter per port. */
const portsConstructor = (count: number) => (m: ts.ClassElement) =>
  ts.isConstructorDeclaration(m) &&
  m.body?.statements.length === 0 &&
  m.parameters.length === count &&
  m.parameters.every((p) =>
    hasModifiers(
      p,
      ts.SyntaxKind.PrivateKeyword,
      ts.SyntaxKind.ReadonlyKeyword,
    ),
  );

/** The only argument of a `super(x)` statement. */
function superArgument(
  st: ts.Statement | undefined,
): ts.Expression | undefined {
  const call = st && ts.isExpressionStatement(st) ? st.expression : undefined;
  return call &&
    ts.isCallExpression(call) &&
    call.arguments.length === 1 &&
    call.expression.kind === ts.SyntaxKind.SuperKeyword
    ? call.arguments[0]
    : undefined;
}

const passes = (arg: ts.Expression | undefined, p: ts.ParameterDeclaration) =>
  arg !== undefined && ts.isIdentifier(arg) && arg.text === p.name.getText();

/** `constructor(props) { super(props); }`, the parameter with no modifier (it would declare a field). */
const superConstructor = (m: ts.ClassElement) => {
  if (!ts.isConstructorDeclaration(m) || m.parameters.length !== 1)
    return false;
  const param = m.parameters[0]!;
  const body = m.body?.statements ?? [];
  return (
    param.modifiers === undefined &&
    body.length === 1 &&
    passes(superArgument(body[0]), param)
  );
};

const abstractSignature = (m: ts.ClassElement) =>
  ts.isMethodDeclaration(m) && m.body === undefined;

/** The names of the methods the code IR lists for the entity. */
const methodsOf = (ir: IR, id: string): Set<string> =>
  new Set(
    (ir.entities.find((e) => e.id === id)?.methods ?? []).map((m) =>
      m.id.slice(m.id.indexOf('.') + 1),
    ),
  );

const portCount = (ir: IR, id: string): number =>
  ir.useCases.find((u) => u.id === id)?.ports?.length ?? 0;

const ALL = (ok: (m: ts.ClassElement) => boolean) => (c: ts.ClassDeclaration) =>
  c.members.every(ok);

type Shape = (c: ts.ClassDeclaration) => boolean;

const entityShape = (id: string, ir: IR): Shape => {
  const names = methodsOf(ir, id);
  const entity = id.slice(id.indexOf(':') + 1);
  return ALL(
    (m) =>
      (names.has(nameOfMember(m) ?? '') && notImplementedBody(m)) ||
      isDataMember(m, entity),
  );
};

const useCaseShape = (id: string, ir: IR): Shape => {
  const ctor = portsConstructor(portCount(ir, id));
  const written = (m: ts.ClassElement) =>
    nameOfMember(m) === 'execute' && notImplementedBody(m);
  return (c) =>
    c.members.some((m) => nameOfMember(m) === 'execute') &&
    c.members.every((m) => ctor(m) || written(m));
};

const valueObjectShape: Shape = (c) =>
  c.members.length === 1 && superConstructor(c.members[0]!);

const noMembers: Shape = (c) => c.members.length === 0;

function shapeOf(kind: string, id: string, ir: IR): Shape {
  switch (kind) {
    case 'entity':
      return entityShape(id, ir);
    case 'usecase':
      return useCaseShape(id, ir);
    case 'valueobject':
      return valueObjectShape;
    case 'port':
      return ALL(abstractSignature);
    case 'event':
    case 'operator':
      return noMembers;
    default:
      throw new Error('Unhandled kind: ' + kind);
  }
}

/** True when the declaration of the item in `content` is only what the renderer writes. */
export function isSkeleton(
  content: string,
  id: string,
  cls: string,
  ir: IR,
): boolean {
  const source = sourceOf(content);
  const owner = classIn(source, cls);
  if (!owner) return false;
  if (!id.startsWith('method:'))
    return (
      !hasComment(source, owner) &&
      shapeOf(id.slice(0, id.indexOf(':')), id, ir)(owner)
    );
  const method = owner.members.find(
    (m) => nameOfMember(m) === id.slice(id.indexOf('.') + 1),
  );
  return (
    method !== undefined &&
    !hasComment(source, method) &&
    notImplementedBody(method)
  );
}

/** The top-level declarations the renderer derives from an item, besides its class. */
export function derivedNames(id: string, cls: string): string[] {
  const name = id.slice(id.indexOf(':') + 1);
  switch (id.slice(0, id.indexOf(':'))) {
    case 'valueobject':
      return [`${cls}Props`];
    case 'event':
      return [`${lcFirst(name)}Payload`];
    case 'usecase': {
      const stem = lcFirst(pascalOfSnake(name));
      return [`${stem}Input`, `${stem}Output`, `${cls}Input`, `${cls}Output`];
    }
    default:
      return [];
  }
}

type Removal = NonNullable<Fragment['remove']>[number];

/** What to cut from the file for the item: a method, or its class and the derived declarations that exist (and only those). */
export function removalsOf(
  content: string,
  id: string,
  cls: string,
): Removal[] {
  if (id.startsWith('method:'))
    return [{ cls, name: id.slice(id.indexOf('.') + 1) }];
  const here = new Set(sourceOf(content).statements.flatMap(declaredNames));
  const derived = [
    ...derivedNames(id, cls),
    // only with the members the data came with: the name alone may be the person's
    ...(id.startsWith('entity:') && holdsData(content, cls)
      ? [dataName(cls)]
      : []),
  ];
  return [cls, ...derived.filter((n) => here.has(n))].map(
    (name) => ({ name }),
  );
}

/** True when the file has nothing left but imports and comments. */
export const onlyImports = (content: string): boolean =>
  sourceOf(content).statements.every(ts.isImportDeclaration);
