import { posix } from 'node:path';
import ts from 'typescript';
import { parseType } from '../delta/schema';
import { bindingNames, declaredNames } from '../delta/splice';

/**
 * What the IR does not carry, read and rewritten in the code: the fields of a value, the parameters
 * and the return type of a method. Everything the text cannot say (default values, destructuring,
 * JSDoc, `async`, `readonly`) stays when it can, and is listed in `lost` when it cannot.
 */
export interface Change {
  readonly file: string;
  readonly content: string;
  /** The code written, to find the imports it needs. */
  readonly written: string;
  /** Hand-written code the change drops. */
  readonly lost: readonly string[];
  /** Dropped parameters the body still uses. */
  readonly orphans: readonly string[];
}

export type Files = ReadonlyMap<string, string>;

// --- Comparing code ---

const CLOSERS = new Set([')', '}', ']']);

/** The tokens of a region: layout, quotes, semicolons and trailing commas (what prettier changes) are not part of them. */
function tokens(text: string): string[] {
  const scanner = ts.createScanner(
    ts.ScriptTarget.Latest,
    true,
    ts.LanguageVariant.Standard,
    text,
  );
  const out: string[] = [];
  for (
    let k = scanner.scan();
    k !== ts.SyntaxKind.EndOfFileToken;
    k = scanner.scan()
  )
    out.push(
      k === ts.SyntaxKind.StringLiteral
        ? JSON.stringify(scanner.getTokenValue())
        : scanner.getTokenText(),
    );
  return out.filter(
    (t, i) => t !== ';' && (t !== ',' || !CLOSERS.has(out[i + 1] ?? '')),
  );
}

export const sameCode = (a: string, b: string): boolean =>
  tokens(a).join(' ') === tokens(b).join(' ');

const flat = (text: string): string => text.replace(/\s+/g, ' ').trim();

// --- Names ---

/** A member name (`x.Name`, `A.Name`, a key, a method name) is not a reference to a name in scope. */
const NAMED_MEMBERS: readonly ((n: ts.Node) => boolean)[] = [
  ts.isPropertyAssignment,
  ts.isPropertyDeclaration,
  ts.isPropertySignature,
  ts.isMethodDeclaration,
  ts.isMethodSignature,
  ts.isGetAccessorDeclaration,
  ts.isSetAccessorDeclaration,
];

export const isMemberName = (id: ts.Identifier): boolean => {
  const p = id.parent;
  return (
    (ts.isPropertyAccessExpression(p) && p.name === id) ||
    (ts.isQualifiedName(p) && p.right === id) ||
    (NAMED_MEMBERS.some((is) => is(p)) && (p as ts.NamedDeclaration).name === id)
  );
};

export const identifiersOf = (
  node: ts.Node,
  out = new Set<string>(),
  skip?: (id: ts.Identifier) => boolean,
): Set<string> => {
  if (ts.isIdentifier(node) && !skip?.(node)) out.add(node.text);
  node.forEachChild((c) => void identifiersOf(c, out, skip)); // a truthy return would stop the walk
  return out;
};

// --- Finding and editing ---

/** The last files read: every part of every method of a class asks for the same two. */
const parsed = new Map<string, ts.SourceFile>();

function parse(content: string): ts.SourceFile {
  const known = parsed.get(content);
  if (known) return known;
  if (parsed.size > 8) parsed.clear();
  const file = ts.createSourceFile('s.ts', content, ts.ScriptTarget.Latest, true);
  parsed.set(content, file);
  return file;
}

const classOf = (
  file: ts.SourceFile,
  name: string,
): ts.ClassDeclaration | undefined =>
  file.statements.find(
    (st): st is ts.ClassDeclaration =>
      ts.isClassDeclaration(st) && st.name?.text === name,
  );

/** The method as declared; with overloads, the last one, which has the body. */
const methodOf = (
  content: string,
  cls: string,
  name: string,
): ts.MethodDeclaration | undefined =>
  classOf(parse(content), cls)?.members.findLast(
    (m): m is ts.MethodDeclaration =>
      ts.isMethodDeclaration(m) && m.name.getText() === name,
  );

interface Edit {
  readonly start: number;
  readonly end: number;
  readonly text: string;
}

function change(
  files: Files,
  file: string,
  edits: readonly Edit[],
  lost: readonly string[] = [],
  orphans: readonly string[] = [],
): Change {
  const source = files.get(file)!;
  const eol = source.includes('\r\n') ? '\r\n' : '\n';
  const content = [...edits]
    .sort((a, b) => b.start - a.start)
    .reduce(
      (out, e) =>
        out.slice(0, e.start) +
        e.text.replace(/\r?\n/g, eol) +
        out.slice(e.end),
      source,
    );
  const written = edits.map((e) => e.text).join('\n');
  return { file, content, written, lost, orphans };
}

const typeText = (t: ts.TypeNode | undefined): string => t?.getText() ?? '';

/** A type outside the grammar of the text (`string | null`) can only have been written by hand. */
const byHand = (t: ts.TypeNode | undefined): boolean =>
  t !== undefined && typeText(t) !== 'void' && !parseType(typeText(t));

// --- Methods: static, parameters, return type ---

type MethodRule = (
  have: ts.MethodDeclaration,
  want: ts.MethodDeclaration,
) => { edits: Edit[]; lost?: string[]; orphans?: string[] } | undefined;

const modifier = (m: ts.MethodDeclaration, kind: ts.SyntaxKind) =>
  ts.getModifiers(m)?.find((x) => x.kind === kind);

const ACCESS = new Set([
  ts.SyntaxKind.PublicKeyword,
  ts.SyntaxKind.ProtectedKeyword,
  ts.SyntaxKind.PrivateKeyword,
]);

const staticRule: MethodRule = (have, want) => {
  const mine = modifier(have, ts.SyntaxKind.StaticKeyword);
  const wanted = modifier(want, ts.SyntaxKind.StaticKeyword);
  if (!mine === !wanted) return undefined;
  if (mine) {
    const rest = /^\s*/.exec(have.getSourceFile().text.slice(mine.end))![0];
    return {
      edits: [{ start: mine.getStart(), end: mine.end + rest.length, text: '' }],
    };
  }
  const next = ts.getModifiers(have)?.find((m) => !ACCESS.has(m.kind));
  const at = (next ?? have.name).getStart();
  return { edits: [{ start: at, end: at, text: 'static ' }] };
};

/** The parameter of the code that a parameter of the text names: the same name, or a destructuring in its place. */
const pairOf = (
  have: readonly ts.ParameterDeclaration[],
  name: string,
  i: number,
): ts.ParameterDeclaration | undefined => {
  const named = have.find((p) => p.name.getText() === name);
  const placed = have[i] && !ts.isIdentifier(have[i].name) ? have[i] : undefined;
  const pair = named ?? placed;
  return pair?.dotDotDotToken ? undefined : pair;
};

/** With a default value the parameter is optional without saying so. */
const sameParam = (
  have: ts.ParameterDeclaration,
  want: ts.ParameterDeclaration,
): boolean =>
  sameCode(typeText(have.type), typeText(want.type)) &&
  (have.initializer !== undefined ||
    !have.questionToken === !want.questionToken);

/** The parameter with the comments before it. */
const wholeParam = (p: ts.ParameterDeclaration, end = p.end): string =>
  p.getSourceFile().text.slice(p.getFullStart(), end).trim();

function paramText(
  have: ts.ParameterDeclaration | undefined,
  want: ts.ParameterDeclaration,
): string {
  if (!have) return want.getText();
  if (sameParam(have, want)) return wholeParam(have);
  const optional = want.questionToken && !have.initializer ? '?' : '';
  const init = have.initializer ? ` = ${have.initializer.getText()}` : '';
  return `${wholeParam(have, have.name.end)}${optional}: ${typeText(want.type)}${init}`;
}

/** More than the `name: type` the text can say. */
const hasExtras = (p: ts.ParameterDeclaration): boolean =>
  p.initializer !== undefined ||
  p.dotDotDotToken !== undefined ||
  !ts.isIdentifier(p.name) ||
  wholeParam(p) !== p.getText() ||
  byHand(p.type);

const child = (m: ts.MethodDeclaration, kind: ts.SyntaxKind): ts.Node =>
  m.getChildren().find((c) => c.kind === kind)!;

const paramsRule: MethodRule = (have, want) => {
  const pairs = want.parameters.map((w, i) => ({
    w,
    h: pairOf(have.parameters, w.name.getText(), i),
  }));
  const same =
    have.parameters.length === pairs.length &&
    pairs.every(({ w, h }, i) => h === have.parameters[i] && sameParam(h!, w));
  if (same) return undefined;
  const gone = have.parameters.filter((p) => !pairs.some(({ h }) => h === p));
  const retyped = pairs.flatMap(({ w, h }) =>
    h && !sameParam(h, w) && byHand(h.type) ? [h] : [],
  );
  const names = new Set(want.parameters.map((w) => w.name.getText()));
  const used = have.body
    ? identifiersOf(have.body, new Set(), isMemberName)
    : new Set<string>();
  return {
    edits: [
      {
        start: child(have, ts.SyntaxKind.OpenParenToken).end,
        end: child(have, ts.SyntaxKind.CloseParenToken).getStart(),
        text: pairs.map(({ w, h }) => paramText(h, w)).join(', '),
      },
    ],
    lost: [...gone.filter(hasExtras), ...retyped].map((p) =>
      flat(wholeParam(p)),
    ),
    orphans: gone
      .flatMap((p) => bindingNames(p.name))
      .filter((n) => !names.has(n) && used.has(n)),
  };
};

const promised = (t: ts.TypeNode | undefined): ts.TypeNode | undefined =>
  t && ts.isTypeReferenceNode(t) && t.typeName.getText() === 'Promise'
    ? t.typeArguments?.[0]
    : undefined;

/** `Cart` of `Promise<Cart | null>`: the text has no word for what is asynchronous or may be missing, so both are the code's. */
function returned(t: ts.TypeNode | undefined): ts.TypeNode | undefined {
  const type = promised(t) ?? t;
  if (!type || !ts.isUnionTypeNode(type)) return type;
  const present = type.types.filter(
    (x) => !['null', 'undefined'].includes(x.getText()),
  );
  return present.length === 1 ? present[0] : type;
}

const returnRule: MethodRule = (have, want) => {
  const mine = returned(have.type);
  const wanted = typeText(returned(want.type));
  // nothing written, and the text says nothing either
  if (mine ? sameCode(typeText(mine), wanted) : wanted === 'void')
    return undefined;
  if (mine)
    return {
      edits: [{ start: mine.getStart(), end: mine.end, text: wanted }],
      lost: byHand(mine) ? [flat(typeText(mine))] : [],
    };
  const later =
    modifier(have, ts.SyntaxKind.AsyncKeyword) ?? promised(want.type);
  const at = child(have, ts.SyntaxKind.CloseParenToken).end;
  const text = later ? `: Promise<${wanted}>` : `: ${wanted}`;
  return { edits: [{ start: at, end: at, text }] };
};

const RULES = {
  static: staticRule,
  parameters: paramsRule,
  return: returnRule,
} satisfies Record<string, MethodRule>;
export type MethodPart = keyof typeof RULES;
export const METHOD_PARTS = Object.keys(RULES) as MethodPart[];

/** What one part of a method needs to say what `rendered` does; undefined when it already does, or the file has no such method. */
export function followMethod(
  files: Files,
  file: string,
  rendered: string,
  [cls, name]: readonly [string, string],
  part: MethodPart,
): Change | undefined {
  const have = methodOf(files.get(file)!, cls, name);
  const edit = have && RULES[part](have, methodOf(rendered, cls, name)!);
  return edit && change(files, file, edit.edits, edit.lost, edit.orphans);
}

// --- Values: the fields ---

/** Where the fields of a value are declared: a list of members, or a type that cannot be read as one. */
interface Place {
  readonly file: string;
  readonly node: ts.InterfaceDeclaration | ts.TypeNode;
}

const propsArgument = (
  content: string,
  cls: string,
): ts.TypeNode | undefined =>
  classOf(parse(content), cls)?.heritageClauses?.find(
    (h) => h.token === ts.SyntaxKind.ExtendsKeyword,
  )?.types[0]?.typeArguments?.[0];

const isTypeDeclaration = (
  st: ts.Statement,
): st is ts.InterfaceDeclaration | ts.TypeAliasDeclaration =>
  ts.isInterfaceDeclaration(st) || ts.isTypeAliasDeclaration(st);

const isExported = (st: ts.InterfaceDeclaration | ts.TypeAliasDeclaration) =>
  ts.getModifiers(st)?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword);

/** The path, without extension, of the module file that `name` is imported from. */
function importedFrom(content: string, file: string, name: string): string {
  const from = parse(content)
    .statements.filter(ts.isImportDeclaration)
    .find((d) => identifiersOf(d).has(name));
  const spec = from ? (from.moduleSpecifier as ts.StringLiteral).text : '';
  return posix.join(posix.dirname(file), spec).replace(/\.[jt]s$/, '');
}

/** The declaration of a type: in its file, else the exported one of the module, the imported file first. */
function declarationOf(files: Files, file: string, name: string) {
  const inFile = (path: string, own: boolean) =>
    parse(files.get(path)!).statements.find(
      (st): st is ts.InterfaceDeclaration | ts.TypeAliasDeclaration =>
        isTypeDeclaration(st) &&
        declaredNames(st).includes(name) &&
        (own || isExported(st) === true),
    );
  const near = `${importedFrom(files.get(file)!, file, name)}.ts`;
  const others = [...files.keys()].filter((p) => files.get(p)!.includes(name));
  for (const path of new Set([file, ...others.filter((p) => p === near), ...others])) {
    const node = inFile(path, path === file);
    if (node) return { file: path, node };
  }
  return undefined;
}

function placeOf(
  files: Files,
  file: string,
  node: ts.TypeNode,
  seen: readonly string[] = [],
): Place {
  const name = ts.isTypeReferenceNode(node) ? node.typeName.getText() : '';
  const found =
    name === '' || seen.includes(name)
      ? undefined
      : declarationOf(files, file, name);
  if (!found) return { file, node };
  if (ts.isInterfaceDeclaration(found.node))
    return { file: found.file, node: found.node };
  return placeOf(files, found.file, found.node.type, [...seen, name]);
}

const nameOfMember = (m: ts.TypeElement): string =>
  m.name && (ts.isIdentifier(m.name) || ts.isStringLiteral(m.name))
    ? m.name.text
    : m.getText();

const sameField = (
  have: ts.PropertySignature,
  want: ts.PropertySignature,
): boolean =>
  !have.questionToken === !want.questionToken &&
  sameCode(typeText(have.type), typeText(want.type));

const typeOfField = (f: ts.PropertySignature): string =>
  `${f.questionToken ? '?' : ''}: ${typeText(f.type)}`;

/** The member with its comments, up to the end of its line when only a comment follows. */
function cut(m: ts.TypeElement): Edit {
  const text = m.getSourceFile().text;
  const from = ts.getLeadingCommentRanges(text, m.getFullStart());
  const own = from?.find((c) => /\n/.test(text.slice(m.getFullStart(), c.pos)));
  const begin = own?.pos ?? m.getStart();
  const start = begin - /\s*$/.exec(text.slice(0, begin))![0].length;
  const tail = /^[ \t]*\/\/[^\r\n]*/.exec(text.slice(m.end))?.[0] ?? '';
  return { start, end: m.end + tail.length, text: '' };
}

const heritageOf = (node: ts.Node): readonly ts.HeritageClause[] =>
  ts.isInterfaceDeclaration(node) ? (node.heritageClauses ?? []) : [];

const retype = (h: ts.PropertySignature, w: ts.PropertySignature): Edit => ({
  start: h.name.end,
  end: h.type?.end ?? h.questionToken?.end ?? h.name.end,
  text: typeOfField(w),
});

/** The new members, before the closing brace. */
function append(node: ts.Node, members: readonly ts.Node[]): Edit[] {
  if (members.length === 0) return [];
  const source = node.getSourceFile().text;
  const end = node.end - 1;
  const start = end - /\s*$/.exec(source.slice(node.pos, end))![0].length;
  const text = members.map((m) => `\n  ${m.getText()}`).join('');
  return [{ start, end, text: `${text}\n` }];
}

function mergeFields(
  node: ts.InterfaceDeclaration | ts.TypeLiteralNode,
  want: readonly ts.PropertySignature[],
): { edits: Edit[]; lost: string[] } {
  const source = node.getSourceFile().text;
  const have = new Map(
    node.members.filter(ts.isPropertySignature).map((m) => [nameOfMember(m), m]),
  );
  const pairs = want.map((w) => ({ w, h: have.get(nameOfMember(w)) }));
  const retyped = pairs.flatMap(({ h, w }) =>
    h && !sameField(h, w) ? [{ h, w }] : [],
  );
  const heritage = heritageOf(node);
  const cuts = node.members
    .filter((m) => !pairs.some(({ h }) => h === m))
    .map(cut);
  return {
    edits: [
      ...heritage.map((h) => ({ start: h.pos, end: h.end, text: '' })),
      ...cuts,
      ...retyped.map(({ h, w }) => retype(h, w)),
      ...append(node, pairs.filter(({ h }) => !h).map(({ w }) => w)),
    ],
    lost: [
      ...heritage.map((h) => h.getText()),
      ...cuts.map((c) => source.slice(c.start, c.end)),
      ...retyped.filter(({ h }) => byHand(h.type)).map(({ h }) => h.getText()),
    ].map((t) => flat(t).replace(/[;,]$/, '')),
  };
}

/** Fields written inline are repeated in the constructor: a parameter with the type the class had takes the new one. */
function withConstructor(c: Change, cls: string, old: string): Change {
  const type = propsArgument(c.content, cls)!;
  const params = classOf(type.getSourceFile(), cls)!.members.flatMap((m) =>
    ts.isConstructorDeclaration(m) ? [...m.parameters] : [],
  );
  const edits = params
    .filter((p) => sameCode(typeText(p.type), old))
    .map((p) => ({
      start: p.type!.getStart(),
      end: p.type!.end,
      text: type.getText(),
    }));
  const { content } = change(new Map([[c.file, c.content]]), c.file, edits);
  return { ...c, content };
}

/** More than one value takes its fields from the type: writing the fields of one in it would change the other's. */
const isShared = (files: Files, type: string): boolean =>
  [...files.values()].join('\n').split(`ValueObject<${type}>`).length > 2;

/**
 * What the fields of a value need to be the ones `rendered` declares, in any order; undefined when
 * they are. They are read where the class says they are: an interface or a type of the module, or
 * inline. A type that cannot be read as a list of fields gives place to one. Null: the class names no type.
 */
export function followFields(
  files: Files,
  file: string,
  rendered: string,
  cls: string,
): Change | undefined | null {
  const argument = propsArgument(files.get(file)!, cls);
  if (!argument) return null;
  const want = (
    placeOf(new Map([['r', rendered]]), 'r', propsArgument(rendered, cls)!)
      .node as ts.InterfaceDeclaration
  ).members as unknown as readonly ts.PropertySignature[];
  const { file: at, node } = placeOf(files, file, argument);
  const written = (n: ts.Node, edits: readonly Edit[], lost: string[]) => {
    const inClass = n === argument;
    const c = change(files, inClass ? file : at, edits, lost);
    return inClass ? withConstructor(c, cls, argument.getText()) : c;
  };
  const inline = (n: ts.Node, lost: string[]) => {
    const text = `{${want.map((w) => `\n  ${w.getText()}`).join('')}\n}`;
    return written(n, [{ start: n.getStart(), end: n.end, text }], lost);
  };
  if (!ts.isInterfaceDeclaration(node) && !ts.isTypeLiteralNode(node))
    return inline(node, [flat(node.getText())]);
  const { edits, lost } = mergeFields(node, want);
  if (edits.length === 0) return undefined;
  return ts.isTypeReferenceNode(argument) &&
    isShared(files, argument.getText())
    ? inline(argument, [])
    : written(node, edits, lost);
}
