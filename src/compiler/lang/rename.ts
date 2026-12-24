import { join } from 'node:path';
import ts from 'typescript';
import { AgenticError } from '../../contracts/codes';
import { literal } from '../delta/render';
import { dataName } from '../delta/schema';
import { nameOf, ownedRegions } from './generate';
import { derivedNames } from './remove';

/** What the module files are compiled with when the project has no tsconfig.json. */
export const FALLBACK_OPTIONS: ts.CompilerOptions = {
  module: ts.ModuleKind.ESNext,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  target: ts.ScriptTarget.ES2023,
  experimentalDecorators: true,
};

type Files = ReadonlyMap<string, string>;

/** A language service over the files in memory: the disk is never read. */
function serviceOver(
  files: Files,
  options: ts.CompilerOptions,
): ts.LanguageService {
  return ts.createLanguageService({
    getCompilationSettings: () => options,
    getScriptFileNames: () => [...files.keys()],
    getScriptVersion: () => '0',
    getScriptSnapshot: (name) => {
      const text = files.get(name);
      return text === undefined
        ? undefined
        : ts.ScriptSnapshot.fromString(text);
    },
    getCurrentDirectory: () => '',
    getDefaultLibFileName: () => 'lib.d.ts',
    fileExists: (name) => files.has(name),
    readFile: (name) => files.get(name),
  });
}

const declaredNameNodes = (st: ts.Statement): ts.Node[] =>
  ts.isVariableStatement(st)
    ? st.declarationList.declarations.map((d) => d.name)
    : ts.isClassDeclaration(st) ||
        ts.isInterfaceDeclaration(st) ||
        ts.isTypeAliasDeclaration(st)
      ? st.name
        ? [st.name]
        : []
      : [];

/** The identifier that declares `name`: a top-level declaration, or a member of `cls`. */
function declaration(
  source: ts.SourceFile,
  name: string,
  cls?: string,
): ts.Node | undefined {
  const owner =
    cls === undefined
      ? undefined
      : source.statements.find(
          (st): st is ts.ClassDeclaration =>
            ts.isClassDeclaration(st) && st.name?.text === cls,
        );
  const names =
    cls === undefined
      ? source.statements.flatMap(declaredNameNodes)
      : (owner?.members.map((m) => m.name) ?? []);
  return names.find(
    (n) => n !== undefined && ts.isIdentifier(n) && n.text === name,
  );
}

/** The files with `from` renamed to `to` everywhere the compiler sees it used, as an edit of the identifier only. */
export function renameIn(
  files: Files,
  file: string,
  from: string,
  to: string,
  cls?: string,
  options: ts.CompilerOptions = FALLBACK_OPTIONS,
): Map<string, string> {
  const source = ts.createSourceFile(
    file,
    files.get(file) ?? '',
    ts.ScriptTarget.Latest,
    true,
  );
  const node = declaration(source, from, cls);
  const out = new Map(files);
  if (node === undefined) return out;
  const found = serviceOver(files, options).findRenameLocations(
    file,
    node.getStart(),
    false,
    false,
    { providePrefixAndSuffixTextForRename: false },
  );
  for (const at of [...(found ?? [])].sort(
    (a, b) => b.textSpan.start - a.textSpan.start,
  )) {
    const text = out.get(at.fileName)!;
    const { start, length } = at.textSpan;
    out.set(
      at.fileName,
      text.slice(0, start) + to + text.slice(start + length),
    );
  }
  return out;
}

// --- `generate --rename <old-id>=<new-id>` ---

export interface RenamePair {
  readonly from: string;
  readonly to: string;
}

type Sources = ReadonlyMap<string, string>;

const RENAMABLE = [
  'entity',
  'method',
  'event',
  'valueobject',
  'usecase',
  'operator',
];
const kindOf = (id: string): string => id.slice(0, id.indexOf(':'));
const classOfMethod = (id: string): string => nameOf(id).split('.')[0]!;

/** What the text says against the pair. */
function textProblem(
  { from, to }: RenamePair,
  text: Sources,
  taken: ReadonlySet<string>,
): string | undefined {
  if (!text.has(to)) return `${to} is not in the text`;
  if (text.has(from)) return `${from} is still in the text`;
  if (taken.has(to)) return `${to} is already the new id of another pair`;
  if (kindOf(from) === 'method' && classOfMethod(from) !== classOfMethod(to))
    return `${from} and ${to} must be in the same class`;
  return undefined;
}

/** The reason the pair cannot be renamed, or undefined. */
function problem(
  pair: RenamePair,
  code: Sources,
  text: Sources,
  taken: ReadonlySet<string>,
): string | undefined {
  const { from, to } = pair;
  if (kindOf(from) !== kindOf(to))
    return `${from} and ${to} are of different kinds`;
  if (!RENAMABLE.includes(kindOf(from)))
    return `${from}: a ${kindOf(from)} cannot be renamed by generate (rename it by hand)`;
  if (!code.has(from))
    return `${from} is not in the code of any module with a text`;
  if (code.has(to)) return `${to} is already in the code`;
  return textProblem(pair, text, taken);
}

/** The pair in `old=new` form if both ids are full ids that can be renamed, else the reason it cannot (`taken`: the new ids of the pairs before). */
export function checkPair(
  arg: string,
  code: Sources,
  text: Sources,
  taken: ReadonlySet<string> = new Set(),
): RenamePair | string {
  const [from, to, ...rest] = arg.split('=');
  if (
    !from ||
    !to ||
    rest.length > 0 ||
    !from.includes(':') ||
    !to.includes(':')
  )
    return `${arg} is not <old-id>=<new-id> (full ids, e.g. usecase:a=usecase:b)`;
  const pair = { from, to };
  return problem(pair, code, text, taken) ?? pair;
}

interface Step {
  readonly from: string;
  readonly to: string;
  readonly cls?: string;
}

/** The names the renderer derives from the item: its class first, then what hangs on it. */
const namesOf = (id: string): string[] => {
  const cls = ownedRegions(id).cls;
  return [cls, ...derivedNames(id, cls)];
};

function stepsOf(
  { from, to }: RenamePair,
  withData: ReadonlySet<string>,
): Step[] {
  if (kindOf(from) === 'method')
    return [
      {
        cls: classOfMethod(from),
        from: nameOf(from).split('.')[1]!,
        to: nameOf(to).split('.')[1]!,
      },
    ];
  const target = namesOf(to);
  const data = kindOf(to) === 'entity' && withData.has(nameOf(to));
  return [
    ...namesOf(from).map((name, i) => ({ from: name, to: target[i]! })),
    ...(data
      ? [{ from: dataName(nameOf(from)), to: dataName(nameOf(to)) }]
      : []),
  ];
}

/** The string literals of `key: ...` in the decorators of the classes and their methods (`only`: just those of that class). */
function decoratorLiterals(
  source: ts.SourceFile,
  key: string,
  only?: string,
): ts.StringLiteralLike[] {
  return source.statements
    .filter(ts.isClassDeclaration)
    .filter((c) => only === undefined || c.name?.text === only)
    .flatMap((c) => [c, ...c.members.filter(ts.isMethodDeclaration)])
    .flatMap((d) => ts.getDecorators(d) ?? [])
    .flatMap((d) =>
      ts.isCallExpression(d.expression) ? d.expression.arguments : [],
    )
    .flatMap((a) => (ts.isObjectLiteralExpression(a) ? a.properties : []))
    .filter(
      (p): p is ts.PropertyAssignment =>
        ts.isPropertyAssignment(p) && p.name.getText() === key,
    )
    .flatMap((p) =>
      ts.isArrayLiteralExpression(p.initializer)
        ? p.initializer.elements
        : [p.initializer],
    )
    .filter(ts.isStringLiteralLike);
}

/** The text with each of those literals rewritten by `map` (a literal it leaves alone is untouched). */
function mapLiterals(
  text: string,
  find: (source: ts.SourceFile) => ts.StringLiteralLike[],
  map: (value: string) => string,
): string {
  const source = ts.createSourceFile(
    'r.ts',
    text,
    ts.ScriptTarget.Latest,
    true,
  );
  return find(source)
    .filter((l) => map(l.text) !== l.text)
    .sort((a, b) => b.getStart() - a.getStart())
    .reduce(
      (out, l) =>
        out.slice(0, l.getStart()) + literal(map(l.text)) + out.slice(l.end),
      text,
    );
}

/** What a `uses: ['method:Cart.close']` entry becomes when the pair renames the method, or the entity it belongs to. */
function usesMap({ from, to }: RenamePair): (id: string) => string {
  switch (kindOf(from)) {
    case 'method':
      return (id) => (id === from ? to : id);
    case 'entity': {
      const old = `method:${nameOf(from)}.`;
      return (id) =>
        id.startsWith(old)
          ? `method:${nameOf(to)}.${id.slice(old.length)}`
          : id;
    }
    default:
      return (id) => id;
  }
}

/** The decorator's `name: '<old>'` of the renamed class, now the new name. */
const renameName = (text: string, { from, to }: RenamePair): string =>
  mapLiterals(
    text,
    (src) => decoratorLiterals(src, 'name', namesOf(to)[0]),
    (v) => (v === nameOf(from) ? nameOf(to) : v),
  );

const named = (kind: string): boolean =>
  kind === 'usecase' || kind === 'operator';

const found = (text: string, file: string, step: Step): boolean =>
  declaration(
    ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true),
    step.from,
    step.cls,
  ) !== undefined;

function renameOne(
  files: Files,
  pair: RenamePair,
  sources: Sources,
  options: ts.CompilerOptions,
  withData: ReadonlySet<string>,
): Map<string, string> {
  const file = sources.get(pair.from)!.split(':')[0]!;
  let out = new Map(files);
  const [first, ...rest] = stepsOf(pair, withData);
  if (!found(files.get(file)!, file, first!))
    throw new AgenticError(
      'lang.rename-invalid',
      `${pair.from}: its declaration is not in ${file} (rename it by hand)`,
    );
  for (const step of [first!, ...rest])
    out = renameIn(out, file, step.from, step.to, step.cls, options);
  if (named(kindOf(pair.from))) out.set(file, renameName(out.get(file)!, pair));
  const uses = usesMap(pair);
  for (const [path, text] of out)
    out.set(
      path,
      mapLiterals(text, (src) => decoratorLiterals(src, 'uses'), uses),
    );
  return out;
}

/** The module files after each pair is renamed (declaration, derived names, uses, imports, tests); `sources` is the code's id -> `file:line`, `withData` the new names of the entities whose text declares `data`. */
export function renameModule(
  files: Files,
  pairs: readonly RenamePair[],
  sources: Sources,
  options: ts.CompilerOptions = FALLBACK_OPTIONS,
  withData: ReadonlySet<string> = new Set(),
): Map<string, string> {
  return pairs.reduce(
    (current, pair) => renameOne(current, pair, sources, options, withData),
    new Map(files),
  );
}

/** The `compilerOptions` of the root `tsconfig.json`, or the fallback when there is none. */
export function compilerOptionsOf(root: string): ts.CompilerOptions {
  const path = join(root, 'tsconfig.json');
  const read = ts.readConfigFile(path, (f) => ts.sys.readFile(f));
  return read.error
    ? FALLBACK_OPTIONS
    : ts.parseJsonConfigFileContent(read.config, ts.sys, root).options;
}
