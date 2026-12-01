import ts from 'typescript';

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
