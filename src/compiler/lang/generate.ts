import { readdir, readFile } from 'node:fs/promises';
import { join, posix, resolve } from 'node:path';
import { DEFAULT_LIMITS } from '@agentic-ddd/decorators';
import ts from 'typescript';
import { AgenticError } from '../../contracts/codes';
import type { IR } from '../../contracts/ir';
import type { ModuleConfig } from '../config';
import type { ResolvedConventions } from '../conventions';
import { renderText } from '../delta/render';
import { semanticDiff, type DiffItem } from '../diff';
import { pascalOfSnake, lcFirst } from '../delta/schema';
import {
  declaredNames,
  regionsOf,
  splice,
  type Fragment,
  type FragmentImport,
  type Region,
  type RegionKey,
} from '../delta/splice';
import { checkLang, type CheckResult } from './check';
import { isSkeleton, onlyImports, removalsOf } from './remove';
import type { LangError } from './tokens';

/** The ok branch of `checkLang`. */
export type CheckOk = Extract<CheckResult, { ok: true }>;

export interface GenerateResult {
  /** Relative to the project root. */
  readonly write: readonly { path: string; content: string }[];
  /** Files to delete, relative to the project root. */
  readonly remove: readonly string[];
  /** Ids of the items that changed (for the command output). */
  readonly changed: readonly string[];
  /** Ids of the items removed from the code. */
  readonly removed: readonly string[];
  /** Hint lines (rename). */
  readonly hints: readonly string[];
}

const failure = (code: LangError['code'], message: string): CheckResult => ({
  ok: false,
  errors: [{ code, message, line: 1, column: 1 }],
});

/**
 * Reads `<module.path>/<text>`, checks it and confirms its `module` is the config `name`.
 * The one way `generate` (and the drift gate) read the text of a module.
 */
export async function loadModuleText(
  root: string,
  module: ModuleConfig,
): Promise<CheckResult> {
  const file = posix.join(module.path, module.text ?? '');
  const source = await readFile(resolve(root, file), 'utf8').catch(
    () => undefined,
  );
  if (source === undefined)
    return failure('lang.file-unreadable', `${file}: cannot read the file`);
  const checked = checkLang(source, { file });
  if (checked.ok && checked.ir.modules[0]?.name !== module.name)
    return failure(
      'lang.module-mismatch',
      `${file}: the text declares module "${checked.ir.modules[0]?.name}" but agentic.config.ts names it "${module.name}"`,
    );
  return checked;
}

/** The .ts files of the module folder, by path relative to the root. */
export async function moduleFiles(
  root: string,
  modulePath: string,
): Promise<Map<string, string>> {
  const names = await readdir(resolve(root, modulePath), {
    recursive: true,
  }).catch(() => []);
  const files = new Map<string, string>();
  for (const name of names.filter((n) => n.endsWith('.ts'))) {
    const path = posix.join(modulePath, name.split('\\').join('/'));
    files.set(path, await readFile(join(root, path), 'utf8').catch(() => ''));
  }
  return files;
}

const notExpressible = (what: string): AgenticError =>
  new AgenticError('lang.not-expressible', what);

/** What the text cannot say but the code of the module has: generate would lose it. */
function checkExpressible(code: IR, name: string): void {
  const mine = <T extends { module: string }>(items: readonly T[] = []): T[] =>
    items.filter((i) => i.module === name);
  const ids = [
    ...mine(code.useCases).flatMap((u) =>
      (u.invariants ?? []).map((i) => i.id),
    ),
    ...mine(code.valueObjects).flatMap((v) => v.invariants.map((i) => i.id)),
    ...mine(code.operators)
      .filter(
        (o) =>
          o.model !== 'default' ||
          o.limits.maxSteps !== DEFAULT_LIMITS.maxSteps ||
          o.limits.timeoutMs !== DEFAULT_LIMITS.timeoutMs,
      )
      .map((o) => o.id),
  ];
  if (ids.length > 0)
    throw notExpressible(
      `${ids.join(', ')}: the text cannot say a use-case or value-object rule, or an operator with limits or model other than the defaults`,
    );
}

// --- The rendered files, read once ---

interface Rendered {
  readonly path: string;
  readonly content: string;
  readonly regions: ReadonlyMap<RegionKey, Region>;
  /** Class name -> its top-level statements: the ones since the previous class, up to and including it. */
  readonly classes: ReadonlyMap<string, string>;
  /** `Class.method` -> the member text, from the start of its line. */
  readonly members: ReadonlyMap<string, string>;
  readonly imports: readonly FragmentImport[];
  /** The modules it imports only to load them (`import 'x';`), as written. */
  readonly effects: readonly string[];
}

function importsOf(st: ts.ImportDeclaration): FragmentImport[] {
  const spec = (st.moduleSpecifier as ts.StringLiteral).text;
  const named = st.importClause?.namedBindings;
  if (!named || !ts.isNamedImports(named)) return [];
  return named.elements.map((e) => ({
    spec,
    name: e.name.text,
    typeOnly: st.importClause!.isTypeOnly || e.isTypeOnly,
  }));
}

function membersOf(
  content: string,
  cls: ts.ClassDeclaration,
): [string, string][] {
  return cls.members.flatMap((m) =>
    ts.isMethodDeclaration(m) && ts.isIdentifier(m.name)
      ? [
          [
            `${cls.name!.text}.${m.name.text}`,
            content.slice(content.lastIndexOf('\n', m.getStart()) + 1, m.end),
          ] as [string, string],
        ]
      : [],
  );
}

function analyze(path: string, content: string): Rendered {
  const file = ts.createSourceFile(
    'r.ts',
    content,
    ts.ScriptTarget.Latest,
    true,
  );
  const classes = new Map<string, string>();
  const members = new Map<string, string>();
  const imports: FragmentImport[] = [];
  const effects: string[] = [];
  let from: number | undefined;
  for (const st of file.statements) {
    if (ts.isImportDeclaration(st)) {
      imports.push(...importsOf(st));
      if (!st.importClause)
        effects.push((st.moduleSpecifier as ts.StringLiteral).text);
      continue;
    }
    from ??= st.getStart(file);
    if (!ts.isClassDeclaration(st) || !st.name) continue;
    classes.set(st.name.text, content.slice(from, st.end));
    for (const [k, v] of membersOf(content, st)) members.set(k, v);
    from = undefined;
  }
  return {
    path,
    content,
    regions: regionsOf(content, path),
    classes,
    members,
    imports,
    effects,
  };
}

// --- Comparing regions ---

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
const CLOSERS = new Set([')', '}', ']']);

const sameCode = (a: string, b: string): boolean =>
  tokens(a).join(' ') === tokens(b).join(' ');

// --- What an element owns ---

const isRule = (id: string): boolean => id.startsWith('invariant:');
const hasKind = (id: string, kind: string): boolean =>
  id.startsWith(`${kind}:`);
export const nameOf = (id: string): string => id.slice(id.indexOf(':') + 1);

const operatorClass = (name: string): string =>
  `${pascalOfSnake(name.replace(/-operator$/, '').replace(/-/g, '_'))}Operator`;

/** The class that declares the element, and the generated regions it owns (decorators first). */
export function ownedRegions(id: string): { cls: string; keys: RegionKey[] } {
  const name = nameOf(id);
  const own = (cls: string, ...more: RegionKey[]) => ({
    cls,
    keys: [`class:${cls}:decorators` as const, ...more],
  });
  switch (id.slice(0, id.indexOf(':'))) {
    case 'entity':
      return own(name, `class:${name}:extends`);
    case 'valueobject':
      return own(name, `class:${name}:extends`, `interface:${name}Props`);
    case 'event':
      return own(
        name,
        `class:${name}:extends`,
        `const:${lcFirst(name)}Payload`,
      );
    case 'usecase': {
      const cls = pascalOfSnake(name);
      return own(
        cls,
        `const:${lcFirst(cls)}Input`,
        `const:${lcFirst(cls)}Output`,
      );
    }
    case 'port':
      return own(name);
    case 'operator':
      return own(operatorClass(name));
    case 'method': {
      const [cls, method] = name.split('.') as [string, string];
      return {
        cls,
        keys: [
          `method:${cls}.${method}:decorators`,
          `method:${cls}.${method}:signature`,
        ],
      };
    }
    default:
      throw new Error(`Unhandled element: ${id}`);
  }
}

/** Added and modified ids, rules folded into their owners (`full` false: the decorator block only is regenerated). */
function changesOf(
  diff: readonly DiffItem[],
  text: IR,
  code: IR,
  gone: ReadonlySet<string>,
): { added: string[]; modified: Map<string, boolean> } {
  const plain = diff.filter((d) => !isRule(d.id));
  const added = plain.filter((d) => d.kind === 'added').map((d) => d.id);
  const modified = new Map(
    plain
      .filter((d) => d.kind === 'modified')
      .map((d) => [d.id, signatureMoved(d.id, text, code)]),
  );
  for (const rule of diff.filter((d) => isRule(d.id)))
    for (const owner of ruleOwners(rule, text, code))
      if (!added.includes(owner) && !modified.has(owner) && !gone.has(owner))
        modified.set(owner, false);
  return { added, modified };
}

const staticOf = (ir: IR, id: string): boolean | undefined =>
  ir.entities.flatMap((e) => e.methods).find((m) => m.id === id)?.static;

/** The IR carries one signature fact, `static`: a method keeps its hand-written signature unless it flips. */
const signatureMoved = (id: string, text: IR, code: IR): boolean =>
  !hasKind(id, 'method') || staticOf(text, id) !== staticOf(code, id);

const ownerIn = (ir: IR, rule: DiffItem): string =>
  ir.entities.flatMap((e) => e.invariants).find((i) => i.id === rule.id)?.on ??
  `entity:${nameOf(rule.id).split('/')[0]}`;

/** A rule that was removed lives in the code, one added in the text, one modified in both (it may have moved). */
const ruleOwners = (rule: DiffItem, text: IR, code: IR): Set<string> =>
  new Set([
    ...(rule.kind === 'added' ? [] : [ownerIn(code, rule)]),
    ...(rule.kind === 'removed' ? [] : [ownerIn(text, rule)]),
  ]);

// --- The edits ---

type Files = Map<string, string>;

interface Context {
  readonly module: ModuleConfig;
  readonly files: ReadonlyMap<string, string>;
  readonly out: Files;
  readonly rendered: readonly Rendered[];
  readonly sources: ReadonlyMap<string, string>;
  /** Class name -> the file it lives in (the code's, then the ones this run adds). */
  readonly where: Map<string, string>;
}

export const sourcesOf = (code: IR): Map<string, string> =>
  new Map(
    [
      ...code.entities.flatMap((e) => [e, ...e.methods]),
      ...code.events,
      ...(code.ports ?? []),
      ...(code.valueObjects ?? []),
      ...code.useCases,
      ...code.operators,
    ].map((x) => [x.id, x.source]),
  );

/** Class name -> the file of the code that declares it. */
const placesOf = (sources: ReadonlyMap<string, string>): Map<string, string> =>
  new Map(
    [...sources]
      .filter(([id]) => !hasKind(id, 'method'))
      .map(([id, src]) => [ownedRegions(id).cls, src.split(':')[0]!]),
  );

/** The file of the code that declares the element: its source, before the `:`. */
function fileOf(ctx: Context, id: string): string {
  const file = (ctx.sources.get(id) ?? '').split(':')[0]!;
  if (file === '') throw notExpressible(`${id} has no source file in the code`);
  if (!ctx.files.has(file))
    throw notExpressible(
      `${id} lives in ${file}, which is not in the module folder`,
    );
  return file;
}

const renderedOf = (ctx: Context, cls: string): Rendered =>
  ctx.rendered.find((r) => r.classes.has(cls))!;

function apply(
  ctx: Context,
  path: string,
  fragment: Omit<Fragment, 'path'>,
): void {
  const result = splice(ctx.out.get(path)!, { path, ...fragment });
  if (!result.ok)
    throw new AgenticError(result.error.code, result.error.message);
  ctx.out.set(path, result.source);
}

const importedNames = (c: ts.ImportClause | undefined): string[] => {
  const named = c?.namedBindings;
  return [
    ...(c?.name ? [c.name.text] : []),
    ...(named && ts.isNamespaceImport(named) ? [named.name.text] : []),
    ...(named && ts.isNamedImports(named) ? named.elements.map((e) => e.name.text) : []),
  ];
};

/** An import, or a re-export from another module, does not use a name; the rest of the file does. */
const usesNames = (st: ts.Statement): boolean =>
  !ts.isImportDeclaration(st) &&
  !(ts.isExportDeclaration(st) && st.moduleSpecifier);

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

const isMemberName = (id: ts.Identifier): boolean => {
  const p = id.parent;
  return (
    (ts.isPropertyAccessExpression(p) && p.name === id) ||
    (ts.isQualifiedName(p) && p.right === id) ||
    (NAMED_MEMBERS.some((is) => is(p)) && (p as ts.NamedDeclaration).name === id)
  );
};

/** A node under which a name is only a type (the extends of a class is a value, so it does not count). */
const isTypePosition = (n: ts.Node): boolean =>
  (ts.isTypeNode(n) && !ts.isExpressionWithTypeArguments(n)) ||
  (ts.isHeritageClause(n) && n.token === ts.SyntaxKind.ImplementsKeyword) ||
  ts.isInterfaceDeclaration(n) ||
  ts.isTypeAliasDeclaration(n);

const inTypePosition = (id: ts.Identifier): boolean => {
  for (let n: ts.Node | undefined = id.parent; n; n = n.parent)
    if (isTypePosition(n)) return true;
  return false;
};

/**
 * The names a file imports or declares at its top level, those its code refers to, and those it uses
 * as values (comments and strings are not code).
 */
function scanFile(source: string): {
  scope: Set<string>;
  used: Set<string>;
  values: Set<string>;
} {
  const file = ts.createSourceFile('t.ts', source, ts.ScriptTarget.Latest, true);
  const scope = new Set(
    file.statements.flatMap((st) =>
      ts.isImportDeclaration(st) ? importedNames(st.importClause) : declaredNames(st),
    ),
  );
  const code = file.statements.filter(usesNames);
  const used = new Set<string>();
  const values = new Set<string>();
  code.forEach((st) => identifiersOf(st, used, isMemberName));
  code.forEach((st) =>
    identifiersOf(st, values, (id) => isMemberName(id) || inTypePosition(id)),
  );
  return { scope, used, values };
}

const mentions = (text: string, name: string): boolean =>
  new RegExp(`\\b${name}\\b`).test(text);

/** The import to write for a rendered one: used by a written region, or by kept code whose import is gone (a value use cannot be type-only). */
function wantedImport(
  i: FragmentImport,
  texts: readonly string[],
  file: ReturnType<typeof scanFile>,
): FragmentImport | undefined {
  if (file.used.has(i.name) && !file.scope.has(i.name))
    return { ...i, typeOnly: i.typeOnly && !file.values.has(i.name) };
  return texts.some((t) => mentions(t, i.name)) ? i : undefined;
}

/**
 * Relative import specs point at the file the imported class lives in; a name already in scope there is skipped.
 * `texts` are the regions being written; `whole` is the file as it is, whose kept declarations may use a name
 * whose import is gone (it only brings back a name the file neither imports nor declares).
 */
function importsFor(
  ctx: Context,
  r: Rendered,
  target: string,
  texts: readonly string[],
  whole = '',
): FragmentImport[] {
  const file = scanFile(whole);
  const here = target.replace(/\.ts$/, '');
  return r.imports.flatMap((rendered) => {
    const i = wantedImport(rendered, texts, file);
    if (!i) return [];
    if (!i.spec.startsWith('.')) return [i];
    const there =
      ctx.where.get(i.name)?.replace(/\.ts$/, '') ??
      posix.join(posix.dirname(r.path), i.spec);
    if (there === here) return [];
    return [{ ...i, spec: relativeTo(target, there) }];
  });
}

const relativeTo = (target: string, there: string): string => {
  const rel = posix.relative(posix.dirname(target), there);
  return rel.startsWith('.') ? rel : `./${rel}`;
};

/** The spec of a side-effect import of `r` from `target`, to the file the renderer gives the value object (none: a value object that lives elsewhere in the code, or in `target` itself). */
function effectSpec(
  ctx: Context,
  r: Rendered,
  target: string,
  spec: string,
): string | undefined {
  const rendered = posix.join(posix.dirname(r.path), spec);
  const cls = ctx.rendered
    .find((o) => o.path.replace(/\.ts$/, '') === rendered)
    ?.classes.keys()
    .next().value;
  const there = cls === undefined ? undefined : ctx.where.get(cls)?.replace(/\.ts$/, '');
  if (there !== undefined && there !== rendered) return undefined;
  return rendered === target.replace(/\.ts$/, '')
    ? undefined
    : relativeTo(target, rendered);
}

/** The side-effect imports of a rendered file, relative to the file written. */
const effectsFor = (ctx: Context, r: Rendered, target: string): string[] =>
  r.effects.flatMap((spec) => effectSpec(ctx, r, target, spec) ?? []);

/** A whole new file as rendered, without the side-effect imports that point nowhere. */
const withEffects = (ctx: Context, r: Rendered): string =>
  r.effects.reduce((content, spec) => {
    const to = effectSpec(ctx, r, r.path, spec);
    return content.replace(
      `import '${spec}';${to === undefined ? '\n' : ''}`,
      to === undefined ? '' : `import '${to}';`,
    );
  }, r.content);

const dedupe = (imports: readonly FragmentImport[]): FragmentImport[] => [
  ...new Map(imports.map((i) => [`${i.spec} ${i.name}`, i])).values(),
];

type Replace = NonNullable<Fragment['replace']>;
type FileReplace = { cls: string; replace: Replace };

/** The keys whose text differs from the render (a missing `const` is created before its class). */
function differing(
  r: Rendered,
  current: ReadonlyMap<RegionKey, Region>,
  cls: string,
  keys: readonly RegionKey[],
): Replace {
  return keys.flatMap((key) => {
    const want = r.regions.get(key);
    const have = current.get(key);
    if (!want || (have && sameCode(have.text, want.text))) return [];
    const before = key.startsWith('const:') ? { before: cls } : {};
    return [{ key, text: want.text, ...before }];
  });
}

/** The regions of each modified element that differ from the render, by the file that holds the element. */
function replacements(
  ctx: Context,
  modified: ReadonlyMap<string, boolean>,
): Map<string, FileReplace[]> {
  const byFile = new Map<string, FileReplace[]>();
  const regions = new Map<string, ReadonlyMap<RegionKey, Region>>();
  for (const [id, full] of modified) {
    const { cls, keys } = ownedRegions(id);
    const file = fileOf(ctx, id);
    if (!regions.has(file))
      regions.set(file, regionsOf(ctx.files.get(file)!, file));
    const replace = differing(
      renderedOf(ctx, cls),
      regions.get(file)!,
      cls,
      full ? keys : keys.slice(0, 1),
    );
    byFile.set(file, [...(byFile.get(file) ?? []), { cls, replace }]);
  }
  return byFile;
}

function replaceAll(
  ctx: Context,
  modified: ReadonlyMap<string, boolean>,
): void {
  for (const [file, items] of replacements(ctx, modified)) {
    const replace = [
      ...new Map(
        items.flatMap((i) => i.replace).map((x) => [x.key, x]),
      ).values(),
    ];
    if (replace.length === 0) continue;
    const texts = replace.map((x) => x.text);
    const imports = dedupe(
      items.flatMap((i) =>
        importsFor(ctx, renderedOf(ctx, i.cls), file, texts, ctx.out.get(file)),
      ),
    );
    const effects = items.flatMap((i) =>
      effectsFor(ctx, renderedOf(ctx, i.cls), file),
    );
    apply(ctx, file, { imports, effects, target: null, replace });
  }
}

/** A method added to an entity that exists goes in as a member of its class. */
function addMember(ctx: Context, id: string): void {
  const [cls, method] = nameOf(id).split('.') as [string, string];
  const file = fileOf(ctx, `entity:${cls}`);
  const r = renderedOf(ctx, cls);
  const text = r.members.get(nameOf(id))!;
  apply(ctx, file, {
    imports: importsFor(ctx, r, file, [text], ctx.out.get(file)),
    target: { kind: 'class', name: cls },
    members: [{ name: method, text }],
  });
}

const findKey = (
  files: ReadonlyMap<string, string>,
  path: string,
): string | undefined =>
  [...files.keys()].find((k) => k.toLowerCase() === path.toLowerCase());

/** The file of a class of the rendered file that is already in the code. */
function siblingFile(
  ctx: Context,
  r: Rendered,
  added: ReadonlySet<string>,
): string {
  for (const cls of r.classes.keys())
    for (const [path, content] of ctx.files)
      if (
        !added.has(cls) &&
        regionsOf(content, path).has(`class:${cls}:decorators`)
      )
        return path;
  throw notExpressible(
    `${r.path}: none of its classes is in the code, and the file is not`,
  );
}

/** The classes of a rendered file that are new: the whole file when it holds nothing else, else appended blocks. */
function addClasses(
  ctx: Context,
  r: Rendered,
  added: ReadonlySet<string>,
): void {
  const mine = [...r.classes].filter(([cls]) => added.has(cls));
  const present = findKey(ctx.files, r.path);
  if (present === undefined && mine.length === r.classes.size) {
    ctx.out.set(r.path, withEffects(ctx, r));
    for (const [cls] of mine) ctx.where.set(cls, r.path);
    return;
  }
  const target = present ?? siblingFile(ctx, r, added);
  for (const [cls] of mine) ctx.where.set(cls, target);
  const blocks = mine.map(([, text]) => text);
  apply(ctx, target, {
    imports: importsFor(ctx, r, target, blocks, ctx.out.get(target)),
    effects: effectsFor(ctx, r, target),
    target: null,
    appended: blocks,
  });
}

function addAll(ctx: Context, ids: readonly string[]): void {
  const entities = new Set(ids.filter((i) => hasKind(i, 'entity')));
  const isMember = (id: string): boolean =>
    hasKind(id, 'method') &&
    !entities.has(`entity:${nameOf(id).split('.')[0]}`);
  const classes = new Set(
    ids.filter((i) => !hasKind(i, 'method')).map((i) => ownedRegions(i).cls),
  );
  for (const r of ctx.rendered)
    if ([...r.classes.keys()].some((c) => classes.has(c)))
      addClasses(ctx, r, classes);
  ids.filter(isMember).forEach((id) => addMember(ctx, id));
}

// --- Removing ---

const sourceFile = (ctx: Context, id: string): string =>
  (ctx.sources.get(id) ?? '').split(':')[0]!;

const classOfId = (id: string): string =>
  hasKind(id, 'method') ? nameOf(id).split('.')[0]! : ownedRegions(id).cls;

const refuseRemoval = (ids: readonly string[], why: string): AgenticError =>
  new AgenticError('lang.remove-implemented', `${ids.join(', ')}: ${why}`);

/** The methods of a removed entity go with its class, not one by one. */
const topRemoved = (gone: readonly string[]): string[] =>
  gone.filter(
    (id) =>
      !hasKind(id, 'method') ||
      !gone.includes(`entity:${nameOf(id).split('.')[0]}`),
  );

const renameAdvice = (pairs: readonly string[]): string =>
  pairs.length === 0
    ? ''
    : `; if it was renamed, run generate ${pairs.map((p) => `--rename ${p}`).join(' ')}`;

/** Refuses, before anything is edited, a removal that would delete code the text cannot say. */
function checkRemovable(
  ctx: Context,
  ids: readonly string[],
  code: IR,
  allowRemove: boolean,
  added: readonly string[],
): void {
  const lost = ids.filter((id) => !ctx.files.has(sourceFile(ctx, id)));
  if (lost.length > 0)
    throw refuseRemoval(
      lost,
      'the code gives no source file in the module folder to find the declaration in; remove it by hand',
    );
  const kept = ids.filter(
    (id) =>
      !isSkeleton(ctx.files.get(sourceFile(ctx, id))!, id, classOfId(id), code),
  );
  if (kept.length > 0 && !allowRemove)
    throw refuseRemoval(
      kept,
      'has written code (a body, or a member the text cannot say); remove it by hand, or run generate --allow-remove to delete the declaration whole' +
        renameAdvice(renameArgs(kept, added)),
    );
}

/** Cuts each removed declaration from its file; a file left with only imports is deleted. Returns the deleted paths. */
function removeAll(ctx: Context, ids: readonly string[]): string[] {
  const byFile = new Map<string, NonNullable<Fragment['remove']>[number][]>();
  for (const id of ids) {
    const file = sourceFile(ctx, id);
    byFile.set(file, [
      ...(byFile.get(file) ?? []),
      ...removalsOf(ctx.files.get(file)!, id, classOfId(id)),
    ]);
  }
  const deleted: string[] = [];
  const gone = ids
    .filter((id) => !hasKind(id, 'method'))
    .map((id) => ({
      name: classOfId(id),
      from: sourceFile(ctx, id).replace(/\.ts$/, ''),
    }));
  for (const [file, remove] of byFile) {
    apply(ctx, file, { imports: [], target: null, remove });
    if (!onlyImports(ctx.out.get(file)!)) continue;
    ctx.out.delete(file);
    deleted.push(file);
  }
  dropImports(ctx, gone, deleted);
  return deleted.sort();
}

/** No file keeps an import of a class that is gone (the generated operator imports its use cases). */
function dropImports(
  ctx: Context,
  gone: readonly { name: string; from: string }[],
  deleted: readonly string[],
): void {
  if (gone.length === 0) return;
  const unimportFiles = deleted.map((f) => f.replace(/\.ts$/, ''));
  for (const [file, content] of ctx.out)
    if (
      gone.some((g) => content.includes(g.name)) ||
      unimportFiles.some((f) => content.includes(posix.basename(f)))
    )
      apply(ctx, file, {
        imports: [],
        target: null,
        unimport: gone,
        unimportFiles,
      });
}

const kindOfId = (id: string): string => id.slice(0, id.indexOf(':'));

/** The added item a removed one may have been renamed to: of its kind, and for a method in its class. */
const renamedTo = (old: string, added: readonly string[]): string | undefined =>
  added.find(
    (id) =>
      kindOfId(id) === kindOfId(old) &&
      (!hasKind(old, 'method') || classOfId(id) === classOfId(old)),
  );

const renameArgs = (
  gone: readonly string[],
  added: readonly string[],
): string[] =>
  gone.flatMap((old) => {
    const to = renamedTo(old, added);
    return to === undefined ? [] : [`${old}=${to}`];
  });

/** One hint per removed item for which the same run adds one it may have been renamed to. */
const renameHints = (
  gone: readonly string[],
  added: readonly string[],
): string[] =>
  renameArgs(gone, added).map(
    (pair) => `hint: to keep the body, run generate --rename ${pair}`,
  );

// --- What the IR does not carry: the fields of a value and the parameters of a method ---

function methodOf(content: string, id: string): ts.MethodDeclaration {
  const [cls, name] = id.split('.') as [string, string];
  const file = ts.createSourceFile(
    'm.ts',
    content,
    ts.ScriptTarget.Latest,
    true,
  );
  const owner = file.statements.find(
    (st): st is ts.ClassDeclaration =>
      ts.isClassDeclaration(st) && st.name?.text === cls,
  )!;
  return owner.members.find(
    (m): m is ts.MethodDeclaration =>
      ts.isMethodDeclaration(m) && m.name.getText() === name,
  )!;
}

const identifiersOf = (
  node: ts.Node,
  out = new Set<string>(),
  skip?: (id: ts.Identifier) => boolean,
): Set<string> => {
  if (ts.isIdentifier(node) && !skip?.(node)) out.add(node.text);
  node.forEachChild((c) => void identifiersOf(c, out, skip)); // a truthy return would stop the walk
  return out;
};

const paramNames = (
  params: readonly ts.ParameterDeclaration[],
): string[] => params.map((p) => p.name.getText());

const flat = (text: string): string => text.replace(/\s+/g, ' ').trim();

/** A region the text writes whole and the IR has no place for. */
interface Untracked {
  /** What `compile` and the hints call it: the element, and which part of it. */
  readonly label: string;
  readonly cls: string;
  /** The method, when the region is its parameter list. */
  readonly method?: string;
  readonly key: RegionKey;
}

const untrackedOf = (text: IR): Untracked[] => {
  const params = (id: string, cls: string, method: string): Untracked => ({
    label: `${id} parameters`,
    cls,
    method,
    key: `method:${cls}.${method}:params`,
  });
  return [
    ...(text.valueObjects ?? []).map((v) => ({
      label: `${v.id} fields`,
      cls: v.name,
      key: `interface:${v.name}Props` as const,
    })),
    ...text.entities.flatMap((e) =>
      e.methods.map((m) => params(m.id, e.name, m.name)),
    ),
    ...(text.ports ?? []).flatMap((p) =>
      p.methods.map((m) => params(`${p.id}.${m.name}`, p.name, m.name)),
    ),
  ];
};

interface Behind extends Untracked {
  readonly file: string;
  /** Undefined: the file has no such region. */
  readonly have: string | undefined;
  readonly want: string;
}

// in parentheses, so the trailing comma of a parameter list is not part of the tokens
const sameRegion = (a: string, b: string): boolean =>
  sameCode(`(${a})`, `(${b})`);

/** The untracked regions of the code that do not say what the text says. */
function behindOf(ctx: Context, text: IR): Behind[] {
  return untrackedOf(text).flatMap((u) => {
    const file = ctx.where.get(u.cls) ?? '';
    const content = ctx.out.get(file);
    if (content === undefined) return [];
    const have = regionsOf(content, file).get(u.key)?.text;
    const want = renderedOf(ctx, u.cls).regions.get(u.key)!.text;
    // a method the file no longer declares has no list to follow the text
    if (have === undefined ? u.method : sameRegion(have, want)) return [];
    return [{ ...u, file, have, want }];
  });
}

/** The parameters the text drops and the body of the method still uses. */
function orphansOf(ctx: Context, b: Behind): string[] {
  if (b.method === undefined) return [];
  const name = `${b.cls}.${b.method}`;
  const { parameters, body } = methodOf(ctx.out.get(b.file)!, name);
  if (!body) return [];
  const kept = paramNames(methodOf(renderedOf(ctx, b.cls).content, name).parameters);
  const used = identifiersOf(body);
  return paramNames(parameters).filter((n) => !kept.includes(n) && used.has(n));
}

/**
 * Makes the untracked regions follow the text. A body is never touched: when it uses a parameter the
 * text drops, a hint says what is left to fix in it.
 */
function followText(ctx: Context, text: IR): string[] {
  return behindOf(ctx, text).flatMap((b) => {
    const orphans = orphansOf(ctx, b);
    apply(ctx, b.file, {
      imports: importsFor(ctx, renderedOf(ctx, b.cls), b.file, [b.want]),
      target: null,
      replace: [{ key: b.key, text: b.want }],
    });
    return orphans.length === 0
      ? []
      : [
          `hint: ${b.label} changed from (${flat(b.have!)}) to (${flat(b.want)}); the body still uses ${orphans.join(', ')}, fix it`,
        ];
  });
}

interface ModuleInput {
  readonly module: ModuleConfig;
  readonly text: CheckOk;
  readonly codeIR: IR;
  /** Contents of the .ts files of the module folder, by path relative to the root. */
  readonly files: ReadonlyMap<string, string>;
  readonly conventions: ResolvedConventions;
}

function contextOf(input: ModuleInput): Context {
  const { module, text, files, conventions } = input;
  const sources = sourcesOf(input.codeIR);
  return {
    module,
    files,
    out: new Map(files),
    rendered: renderText(text.delta, text.extras, { conventions }).map((f) =>
      analyze(posix.join(module.path, f.path), f.content),
    ),
    sources,
    where: placesOf(sources),
  };
}

/** Which value fields and method parameters of the code differ from the text: the IR, and so `semanticDiff`, has neither. */
export const untrackedDrift = (input: ModuleInput): string[] =>
  behindOf(contextOf(input), input.text.ir).map((b) => b.label);

/**
 * The files to write so the code of a text module matches its text: new items added, the generated
 * regions of changed items replaced, hand-written bodies kept. Pure: the command does the writing.
 */
export function generateModule(
  input: ModuleInput & { readonly allowRemove: boolean },
): GenerateResult {
  const { module, text, codeIR, files } = input;
  const diff = semanticDiff(codeIR, text.ir).filter(
    (d) => d.module === module.name && !hasKind(d.id, 'adapter'),
  );
  checkExpressible(codeIR, module.name);
  const gone = diff
    .filter((d) => d.kind === 'removed' && !isRule(d.id))
    .map((d) => d.id);
  const ctx = contextOf(input);
  const dropped = topRemoved(gone);
  const { added, modified } = changesOf(diff, text.ir, codeIR, new Set(gone));
  checkRemovable(ctx, dropped, codeIR, input.allowRemove, added);
  addAll(ctx, added);
  replaceAll(ctx, modified);
  const remove = removeAll(ctx, dropped);
  const hints = [...renameHints(gone, added), ...followText(ctx, text.ir)];
  return {
    write: [...ctx.out]
      .filter(([path, content]) => files.get(path) !== content)
      .map(([path, content]) => ({ path, content }))
      .sort((a, b) => (a.path < b.path ? -1 : 1)),
    remove,
    changed: diff.map((d) => d.id),
    removed: gone,
    hints,
  };
}
