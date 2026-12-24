import ts from 'typescript';
import { dataName, parseType } from '../delta/schema';
import { dataMembers, literal } from '../delta/render';
import { declaredNames } from '../delta/splice';

/**
 * The fields of a value, the data of an entity, the parameters and the return type of a method are not in the IR: they are
 * read in the code, and only in the shape `generate` itself writes. Any other shape is written by
 * hand: it is neither compared nor touched, and `skipped` says why.
 */
export interface Followed {
  readonly part: 'fields' | 'data' | 'static' | 'parameters' | 'return';
  /** What the code needs to say what the text says. */
  readonly edits: readonly Edit[];
  /** Code the edits drop that the text could not say. */
  readonly lost: readonly string[];
  /** Dropped parameters the body still uses. */
  readonly orphans: readonly string[];
  readonly skipped: readonly Skipped[];
}

export interface Skipped {
  readonly what: string;
  readonly why: string;
  /** Code that has to be written by hand, not a part that was not compared. */
  readonly missing?: true;
}

interface Edit {
  readonly start: number;
  readonly end: number;
  readonly text: string;
}

const followed = (
  part: Followed['part'],
  found: Partial<Omit<Followed, 'part'>>,
): Followed => ({ part, edits: [], lost: [], orphans: [], skipped: [], ...found });

/** `offset` is where `source` starts in the file the edits point at. */
export function edited(
  source: string,
  edits: readonly Edit[],
  offset = 0,
): string {
  const eol = source.includes('\r\n') ? '\r\n' : '\n';
  return [...edits]
    .sort((a, b) => b.start - a.start)
    .reduce(
      (out, e) =>
        out.slice(0, e.start - offset) +
        e.text.replace(/\r?\n/g, eol) +
        out.slice(e.end - offset),
      source,
    );
}

const flat = (text: string): string => text.replace(/\s+/g, ' ').trim();

const parse = (content: string): ts.SourceFile =>
  ts.createSourceFile('s.ts', content, ts.ScriptTarget.Latest, true);

const classOf = (
  file: ts.SourceFile,
  name: string,
): ts.ClassDeclaration | undefined =>
  file.statements.find(
    (st): st is ts.ClassDeclaration =>
      ts.isClassDeclaration(st) && st.name?.text === name,
  );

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

// --- Types ---

/** The text of a type, with the name `A` for the `AType` of `import { type A as AType }` (see import-cycle.ts). */
function textOf(t: ts.TypeNode): string {
  const imported = t
    .getSourceFile()
    .statements.filter(ts.isImportDeclaration)
    .flatMap((st) => {
      const named = st.importClause?.namedBindings;
      return named && ts.isNamedImports(named) ? [...named.elements] : [];
    });
  return t.getText().replace(/^\w+/, (name) => {
    const el = imported.find((e) => e.isTypeOnly && e.name.text === name);
    return el?.propertyName?.text ?? name;
  });
}

/** The type as the text writes it: a list is `T[]`, whatever the code calls it. */
function plain(t: ts.TypeNode): string {
  if (ts.isTypeOperatorNode(t) && t.operator === ts.SyntaxKind.ReadonlyKeyword)
    return plain(t.type);
  if (ts.isParenthesizedTypeNode(t)) return plain(t.type);
  if (ts.isArrayTypeNode(t)) return `${plain(t.elementType)}[]`;
  if (ts.isTypeReferenceNode(t) && t.typeArguments?.length === 1)
    if (['Array', 'ReadonlyArray'].includes(t.typeName.getText()))
      return `${plain(t.typeArguments[0]!)}[]`;
  return textOf(t);
}

/** How many lists of the type are read-only. */
const readOnlyLists = (t: ts.TypeNode): number =>
  t.getText().match(/\b(readonly|ReadonlyArray)\b/g)?.length ?? 0;

/** The same type, with every list that has to be read-only being so. */
const isSame = (have: ts.TypeNode, want: ts.TypeNode): boolean =>
  plain(have) === plain(want) && readOnlyLists(have) >= readOnlyLists(want);

/** A primitive or a class of the domain, or a list of them: the types the text has a word for. */
function hasWord(text: string, classes: ReadonlySet<string>): boolean {
  const leaf = text.replace(/(\[\])+$/, '');
  if (leaf === 'void') return true;
  return parseType(leaf)?.kind === 'ref'
    ? classes.has(leaf)
    : parseType(leaf) !== null;
}

type Typed = { edits: Edit[]; lost: string[]; nullable: boolean };

/** What `have` needs to be the type `want` of the text; undefined when the text has no word for it. */
function retype(
  have: ts.TypeNode | undefined,
  want: ts.TypeNode,
  classes: ReadonlySet<string>,
): Typed | undefined {
  if (!have) return undefined;
  // `null` and `undefined` are the code's, and stay
  const all = ts.isUnionTypeNode(have) ? [...have.types] : [have];
  const some = all.filter((t) => !['null', 'undefined'].includes(t.getText()));
  const type = some.length === 1 ? some[0]! : have;
  const nullable = some.length < all.length;
  if (!hasWord(plain(type), classes)) return undefined;
  if (isSame(type, want)) return { edits: [], lost: [], nullable };
  // nothing is returned, so nothing may be missing
  const at = want.getText() === 'void' ? have : type;
  return {
    edits: [{ start: at.getStart(), end: at.end, text: want.getText() }],
    lost: textOf(at) === plain(type) ? [] : [flat(at.getText())],
    nullable,
  };
}

type Named = ts.PropertySignature | ts.ParameterDeclaration;

const noWord = (what: string, type: ts.TypeNode | undefined): Skipped => ({
  what,
  why: type
    ? `the text cannot say \`${flat(type.getText())}\``
    : 'it has no type',
});

type Pair = { edits: Edit[]; lost: string[]; skipped: Skipped[] };
const NOTHING: Pair = { edits: [], lost: [], skipped: [] };

/** The names of a type that is only names in quotes, as the current state of an entity; undefined for any other. */
function quoted(t: ts.TypeNode | undefined): string[] | undefined {
  const all = !t ? [] : ts.isUnionTypeNode(t) ? t.types : [t];
  const names = all.flatMap((x) =>
    ts.isLiteralTypeNode(x) && ts.isStringLiteral(x.literal)
      ? [x.literal.text]
      : [],
  );
  return names.length > 0 && names.length === all.length ? names : undefined;
}

/** The current state against the declared ones, in any order; undefined when either is another type. */
function followState(have: Named, type: ts.TypeNode): Pair | undefined {
  const [mine, want] = [quoted(have.type), quoted(type)];
  if (!mine || !want) return undefined;
  const same = JSON.stringify(mine.sort()) === JSON.stringify([...want].sort());
  const at = have.type!;
  const text = want.map(literal).join(' | ');
  return {
    ...NOTHING,
    edits: same ? [] : [{ start: at.getStart(), end: at.end, text }],
  };
}

/** `| null` already says what a `?` only of the text says; a `?` only of the code goes. */
function followMark(have: Named, want: Named, nullable: boolean): Edit[] {
  const mark = have.questionToken;
  if (!mark === !want.questionToken || (nullable && !mark)) return [];
  const at = have.name.end;
  return [{ start: at, end: mark?.end ?? at, text: mark ? '' : '?' }];
}

/** A field or a parameter of the code against the one of the same name in the text. */
function follow(
  have: Named,
  want: Named,
  classes: ReadonlySet<string>,
): Pair {
  const state = followState(have, want.type!);
  if (state) return state;
  const typed = retype(have.type, want.type!, classes);
  if (!typed) {
    const kind = ts.isParameter(have) ? 'parameter' : 'field';
    const what = `${kind} ${have.name.getText()}`;
    return { ...NOTHING, skipped: [noWord(what, have.type)] };
  }
  return {
    edits: [...followMark(have, want, typed.nullable), ...typed.edits],
    lost: typed.lost,
    skipped: [],
  };
}

// --- Methods ---

const modifier = (m: ts.MethodDeclaration, kind: ts.SyntaxKind) =>
  ts.getModifiers(m)?.find((x) => x.kind === kind);

/** `static` is in the IR; here only that word changes, so the rest of a signature written by hand stays. */
function followStatic(
  have: ts.MethodDeclaration,
  want: ts.MethodDeclaration,
): Edit[] {
  const mine = modifier(have, ts.SyntaxKind.StaticKeyword);
  if (!mine === !modifier(want, ts.SyntaxKind.StaticKeyword)) return [];
  if (mine) {
    const rest = /^\s*/.exec(have.getSourceFile().text.slice(mine.end))![0];
    return [{ start: mine.getStart(), end: mine.end + rest.length, text: '' }];
  }
  // `public static async`
  const next = ts
    .getModifiers(have)
    ?.find((m) => !/^(public|protected|private)$/.test(m.getText()));
  const at = (next ?? have.name).getStart();
  return [{ start: at, end: at, text: 'static ' }];
}

/** `name: type` or `name?: type`, as `generate` writes a parameter. */
const isPlainParam = (p: ts.ParameterDeclaration): boolean =>
  ts.isIdentifier(p.name) &&
  p.name.text !== 'this' &&
  p.type !== undefined &&
  !p.initializer &&
  !p.dotDotDotToken &&
  !p.modifiers;

const tokenOf = (n: ts.Node, kind: ts.SyntaxKind): ts.Node =>
  n.getChildren().find((c) => c.kind === kind)!;

/** Where the parameter list is, between the parentheses. */
const listOf = (m: ts.MethodDeclaration): [number, number] => [
  tokenOf(m, ts.SyntaxKind.OpenParenToken).end,
  tokenOf(m, ts.SyntaxKind.CloseParenToken).getStart(),
];

/** Parameters are paired by name; when they come, go or move, the list is written again with the ones that stay as they are. */
function followParams(
  have: ts.MethodDeclaration,
  want: ts.MethodDeclaration,
  classes: ReadonlySet<string>,
): Partial<Followed> {
  const mine = have.parameters;
  const pairs = want.parameters.map((w) => {
    const h = mine.find((p) => p.name.getText() === w.name.getText());
    return { h, w, ...(h ? follow(h, w, classes) : NOTHING) };
  });
  const gone = mine.filter((p) => !pairs.some(({ h }) => h === p));
  const inPlace =
    mine.length === pairs.length && pairs.every(({ h }, i) => h === mine[i]);
  const used = have.body
    ? identifiersOf(have.body, new Set(), isMemberName)
    : new Set<string>();
  const [start, end] = listOf(have);
  const text = pairs
    .map(({ h, w, edits }) =>
      h ? edited(h.getText(), edits, h.getStart()) : w.getText(),
    )
    .join(', ');
  return {
    edits: inPlace ? pairs.flatMap((p) => p.edits) : [{ start, end, text }],
    lost: [
      ...pairs.flatMap((p) => p.lost),
      ...gone
        .filter((p) => !hasWord(textOf(p.type!), classes))
        .map((p) => flat(p.getText())),
    ],
    orphans: gone.map((p) => p.name.getText()).filter((n) => used.has(n)),
    skipped: pairs.flatMap((p) => p.skipped),
  };
}

/** `T` of `Promise<T>`: the text does not say what is asynchronous. */
const promised = (t: ts.TypeNode | undefined): ts.TypeNode | undefined =>
  t && ts.isTypeReferenceNode(t) && t.typeName.getText() === 'Promise'
    ? t.typeArguments?.[0]
    : undefined;

function followReturn(
  have: ts.MethodDeclaration,
  want: ts.MethodDeclaration,
  classes: ReadonlySet<string>,
): Partial<Followed> {
  const result = promised(want.type) ?? want.type!;
  const type = promised(have.type) ?? have.type;
  return retype(type, result, classes) ?? { skipped: [noWord('return', type)] };
}

const methodsOf = (
  content: string,
  cls: string,
  name: string,
): ts.MethodDeclaration[] =>
  [...(classOf(parse(content), cls)?.members ?? [])]
    .filter((m) => ts.isMethodDeclaration(m))
    .filter((m) => m.name.getText() === name);

/** Why the signature is not one `generate` writes. */
function byHand(all: readonly ts.MethodDeclaration[]): string | undefined {
  if (all.length === 0) return 'the class declares no such method';
  if (all.length > 1) return 'it has overloads';
  const [m] = all as [ts.MethodDeclaration];
  const other = m.parameters.find((p) => !isPlainParam(p));
  if (other) return `\`${flat(other.getText())}\` is not \`name: type\``;
  return /\/[/*]/.test(m.getSourceFile().text.slice(...listOf(m)))
    ? 'its parameters have a comment'
    : undefined;
}

/** What a method of the class in `content` needs to have the signature of `rendered`; `classes` are the names the text can say. */
export function followMethod(
  content: string,
  rendered: string,
  [cls, name]: readonly [string, string],
  classes: ReadonlySet<string>,
): Followed[] {
  const all = methodsOf(content, cls, name);
  const want = methodsOf(rendered, cls, name)[0]!;
  const why = byHand(all);
  const [have] = all as [ts.MethodDeclaration];
  return [
    followed('static', { edits: all.flatMap((m) => followStatic(m, want)) }),
    ...(why === undefined
      ? [
          followed('parameters', followParams(have, want, classes)),
          followed('return', followReturn(have, want, classes)),
        ]
      : [
          followed('parameters', {
            skipped: [{ what: 'parameters and return', why }],
          }),
        ]),
  ];
}

// --- Values ---

/** A type literal with a field of the type holds it, and is not built on it. */
const mentions = (n: ts.Node, name: string): boolean =>
  ts.isIdentifier(n)
    ? n.text === name
    : !ts.isTypeLiteralNode(n) && !!n.forEachChild((c) => mentions(c, name));

/** How many `extends` and type aliases are made from the type. */
function builtOn(n: ts.Node, name: string): number {
  if (ts.isHeritageClause(n) && n.token === ts.SyntaxKind.ExtendsKeyword)
    return Number(mentions(n, name));
  if (ts.isTypeAliasDeclaration(n)) return Number(mentions(n.type, name));
  let count = 0;
  n.forEachChild((c) => void (count += builtOn(c, name)));
  return count;
}

/** Another class or type of the module is built on the interface (its own class is the one use expected). */
const isShared = (files: ReadonlyMap<string, string>, name: string): boolean =>
  [...files.values()]
    .filter((c) => c.includes(name))
    .reduce((sum, c) => sum + builtOn(parse(c), name), 0) > 1;

/** `extends Base<...>` as the class says it. */
const baseOf = (file: ts.SourceFile, cls: string): string =>
  classOf(file, cls)
    ?.heritageClauses?.map((h) => flat(h.getText()))
    .find((h) => h.startsWith('extends ')) ?? '';

/** The interface with the fields of the value when it is as `generate` writes it, or why it is not. */
function propsOf(
  files: ReadonlyMap<string, string>,
  path: string,
  cls: string,
): ts.InterfaceDeclaration | string {
  const name = `${cls}Props`;
  const file = parse(files.get(path)!);
  if (baseOf(file, cls) !== `extends ValueObject<${name}>`)
    return `the class is not \`${cls} extends ValueObject<${name}>\``;
  return isShared(files, name)
    ? `another class or type is built on \`${name}\``
    : plainInterface(file, path, name);
}

/** The interface of that name when the file has it once and it stands alone, or why not. */
function plainInterface(
  file: ts.SourceFile,
  path: string,
  name: string,
): ts.InterfaceDeclaration | string {
  const [found, ...more] = file.statements
    .filter(ts.isInterfaceDeclaration)
    .filter((i) => i.name.text === name);
  return !found ||
    more.length > 0 ||
    found.heritageClauses ||
    found.typeParameters
    ? `\`${name}\` is not one plain interface in ${path}`
    : found;
}

const isField = (m: ts.TypeElement): m is ts.PropertySignature =>
  ts.isPropertySignature(m) &&
  (ts.isIdentifier(m.name) || ts.isStringLiteral(m.name));

const nameOf = (f: ts.PropertySignature): string =>
  (f.name as ts.Identifier | ts.StringLiteral).text;

/** Where the node starts, with the comments on the lines above it. */
const beginOf = (n: ts.Node): number => {
  const text = n.getSourceFile().text;
  const own = ts
    .getLeadingCommentRanges(text, n.pos)
    ?.find((c) => text.slice(n.pos, c.pos).includes('\n'));
  return own?.pos ?? n.getStart();
};

/** The name of any member, without the quotes and brackets it may have. */
const bareName = (m: ts.TypeElement): string =>
  (m.name?.getText() ?? '').replace(/^\[?['"`]?|['"`]?\]?$/g, '');

/** The field with its comments, up to the end of its line when only a comment follows. */
function cut(f: ts.PropertySignature): Edit {
  const text = f.getSourceFile().text;
  const begin = beginOf(f);
  const start = begin - /\s*$/.exec(text.slice(0, begin))![0].length;
  const tail = /^[ \t]*\/\/[^\r\n]*/.exec(text.slice(f.end))?.[0] ?? '';
  return { start, end: f.end + tail.length, text: '' };
}

/** The new fields, before the closing brace. */
function append(node: ts.Node, fields: readonly ts.Node[]): Edit[] {
  if (fields.length === 0) return [];
  const end = node.end - 1;
  const before = node.getSourceFile().text.slice(0, end);
  const start = end - /\s*$/.exec(before)![0].length;
  const text = fields.map((f) => `\n  ${f.getText()}`).join('');
  return [{ start, end, text: `${text}\n` }];
}

/** What the fields of a value need to be the ones of `rendered`. */
export function followFields(
  files: ReadonlyMap<string, string>,
  path: string,
  rendered: string,
  cls: string,
  classes: ReadonlySet<string>,
): Followed {
  const have = propsOf(files, path, cls);
  if (typeof have === 'string')
    return followed('fields', { skipped: [{ what: 'fields', why: have }] });
  const want = propsOf(new Map([['r', rendered]]), 'r', cls);
  return followInterface('fields', have, want as ts.InterfaceDeclaration, classes);
}

/** What `have` needs to have the fields of `want`, in any order; other members are the code's. */
function followInterface(
  part: Followed['part'],
  have: ts.InterfaceDeclaration,
  want: ts.InterfaceDeclaration,
  classes: ReadonlySet<string>,
): Followed {
  const mine = new Map(have.members.filter(isField).map((f) => [nameOf(f), f]));
  const pairs = want.members
    .filter(isField)
    .map((w) => ({ w, h: mine.get(nameOf(w)) }));
  const taken = have.members.find(
    (m) => !isField(m) && pairs.some(({ w }) => nameOf(w) === bareName(m)),
  );
  if (taken) {
    const why = `\`${flat(taken.getText())}\` is not \`name: type\``;
    return followed(part, { skipped: [{ what: part, why }] });
  }
  const kept = pairs.flatMap(({ h, w }) => (h ? [follow(h, w, classes)] : []));
  const cuts = [...mine.values()]
    .filter((f) => !pairs.some(({ h }) => h === f))
    .map(cut);
  const source = have.getSourceFile().text;
  return followed(part, {
    edits: [
      ...cuts,
      ...kept.flatMap((k) => k.edits),
      ...append(have, pairs.filter(({ h }) => !h).map(({ w }) => w)),
    ],
    lost: [
      ...cuts.map((c) => flat(source.slice(c.start, c.end)).replace(/;$/, '')),
      ...kept.flatMap((k) => k.lost),
    ],
    skipped: kept.flatMap((k) => k.skipped),
  });
}

// --- Entities ---

const bare = (text: string): string => text.replace(/[\s;]/g, '');

/** The member is one of those `generate` writes to hold the data of the entity. */
export const isDataMember = (m: ts.ClassElement, entity: string): boolean =>
  dataMembers(entity).some((x) => bare(x) === bare(m.getText()));

/** The interface of data the class holds with the members `generate` writes, for whatever entity it was. */
export function heldData(content: string, cls: string): string | undefined {
  const members = classOf(parse(content), cls)?.members ?? [];
  const names = members.flatMap(
    (m) => /^#data:(\w+)Data$/.exec(bare(m.getText()))?.slice(1) ?? [],
  );
  const entity = names.find(
    (n) =>
      members.filter((m) => isDataMember(m, n)).length ===
      dataMembers(n).length,
  );
  return entity && dataName(entity);
}

/** A constructor or a property of the class uses the interface, whatever its shape. */
const usesData = (cls: ts.ClassDeclaration, name: string): boolean =>
  cls.members
    .filter((m) => ts.isConstructorDeclaration(m) || ts.isPropertyDeclaration(m))
    .some((m) => identifiersOf(m).has(name));

const isStatic = (m: ts.ClassElement): boolean =>
  !!(ts.getCombinedModifierFlags(m) & ts.ModifierFlags.Static);

/** The class keeps state its own way: a constructor, a `data` or, with none of the members `generate` writes, a property by hand. */
function ownState(cls: ts.ClassDeclaration, name: string): boolean {
  const hand = cls.members.filter((m) => !isStatic(m) && !isDataMember(m, name));
  const built = cls.members.some((m) => isDataMember(m, name));
  return hand.some(
    (m) =>
      ts.isConstructorDeclaration(m) ||
      /^#?data$/.test(m.name?.getText() ?? '') ||
      (ts.isPropertyDeclaration(m) && !built),
  );
}

const namesIn = (st: ts.Statement): readonly string[] =>
  ts.isImportDeclaration(st) ? [...identifiersOf(st)] : declaredNames(st);

/** The interface, or a new one before the class when nothing in the file has its name. */
function followDataInterface(
  own: ts.ClassDeclaration,
  path: string,
  want: ts.InterfaceDeclaration,
  classes: ReadonlySet<string>,
): Followed {
  const name = want.name.text;
  const file = own.getSourceFile();
  if (!file.statements.some((st) => namesIn(st).includes(name))) {
    const at = beginOf(own);
    const text = `${want.getText()}\n\n`;
    return followed('data', { edits: [{ start: at, end: at, text }] });
  }
  const have = plainInterface(file, path, name);
  return typeof have === 'string'
    ? followed('data', { skipped: [{ what: 'data', why: have }] })
    : followInterface('data', have, want, classes);
}

/** The members that hold the data: the ones that lack are written, unless the class keeps state its own way. */
function followHolder(
  own: ts.ClassDeclaration,
  cls: string,
): Pick<Followed, 'edits' | 'skipped'> {
  const name = dataName(cls);
  const base = 'extends AggregateRoot<string>';
  const extended = baseOf(own.getSourceFile(), cls) === base;
  if (extended && !ownState(own, cls)) {
    const have = own.members.map((m) => bare(m.getText()));
    const lack = dataMembers(cls).filter((m) => !have.includes(bare(m)));
    const at = own.members.pos;
    const text = `\n${lack.join('\n\n')}\n`;
    return {
      edits: lack.length > 0 ? [{ start: at, end: at, text }] : [],
      skipped: [],
    };
  }
  if (usesData(own, name)) return NOTHING;
  const why = extended ? 'keeps state of its own' : `does not extend \`${base.slice(8)}\``;
  return {
    edits: [],
    skipped: [
      {
        what: 'data',
        missing: true,
        why: `its class ${why}, so generate did not write the members that hold the data of the text. Write them by hand: \`#data: ${name};\`, a constructor \`(id: string, data: ${name})\` that sets it, and \`get data(): ${name}\``,
      },
    ],
  };
}

/** What the file of an entity needs to hold the data of `rendered`. */
export function followData(
  content: string,
  path: string,
  rendered: string,
  cls: string,
  classes: ReadonlySet<string>,
): Followed {
  const name = dataName(cls);
  const want = plainInterface(parse(rendered), path, name);
  if (typeof want === 'string') {
    const left = heldData(content, cls);
    const why = `the text declares none and the class still holds \`${left}\``;
    return followed('data', { skipped: left ? [{ what: 'data', why }] : [] });
  }
  const own = classOf(parse(content), cls);
  if (!own) return followed('data', {});
  const shape = followDataInterface(own, path, want, classes);
  // a name taken by something else is settled first
  if (shape.skipped.some((s) => s.what === 'data')) return shape;
  const holder = followHolder(own, cls);
  return {
    ...shape,
    edits: [...shape.edits, ...holder.edits],
    skipped: [...shape.skipped, ...holder.skipped],
  };
}
