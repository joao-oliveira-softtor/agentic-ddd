import { describe, expect, test } from 'bun:test';
import ts from 'typescript';
import { breakCycles } from './import-cycle';
import { followMethod } from './signature';

const entity = (name: string, imports: string, members: string) =>
  `import { AgentMethod } from '@agentic-ddd/decorators';\n${imports}\n\nexport class ${name} {\n${members}\n}\n`;
const go = (signature: string) =>
  `  @AgentMethod({ description: 'Goes.' })\n  go${signature} {\n    return notImplemented();\n  }`;
const A = entity('A', "import { B } from './b';", go('(b: B, more?: B[], other: B | null): B'));
const B = entity('B', "import { A } from './a';", go('(): void'));
const files = (a: string, b = B, more: Record<string, string> = {}) =>
  new Map(Object.entries({ 'm/a.ts': a, 'm/b.ts': b, ...more }));

describe('breakCycles', () => {
  test('the signature says `import(...)`, the import and the body stay', () => {
    const out = breakCycles(files(A));
    expect([...out.keys()]).toEqual(['m/a.ts']);
    expect(out.get('m/a.ts')).toBe(
      entity(
        'A',
        "import { B } from './b';",
        go(
          "(b: import('./b').B, more?: import('./b').B[], other: import('./b').B | null): import('./b').B",
        ),
      ),
    );
    expect(breakCycles(files(out.get('m/a.ts')!)).size).toBe(0);
  });

  test.each([
    ['no way back', files(A, entity('B', '', go('(): void')))],
    ['a way back of types only', files(A, B.replace('{ A }', '{ type A }'))],
    ['a way back of `import type`', files(A, B.replace('import { A }', 'import type { A }'))],
    ['a way back of `export type`', files(A, B.replace('import { A }', 'export type { A }'))],
    ['the import here is type-only', files(A.replace('{ B }', '{ type B }'))],
    ['the name is in no signature', files(entity('A', "import { B } from './b';", go('(): void')))],
    ['a method with another decorator', files(A.replace('@AgentMethod(', '@Get('))],
    ['a package of that name', files(A.replace("'./b'", "'b'"))],
    ['a file that is not there', files(A.replace("'./b'", "'./c'"))],
  ])('%s: nothing changes', (_n, given) => {
    expect(breakCycles(given).size).toBe(0);
  });

  test.each([
    ['three files', "import { C } from './c';", { 'm/c.ts': "import { A } from './a';\n" }],
    ['an index', "import { A } from './index';", { 'm/index.ts': "export { A } from './a';\n" }],
    ['a folder', "import { A } from '.';", { 'm/index.ts': "export * from './a';\n" }],
    ['a module only loaded', "import './c';", { 'm/c.ts': "import * as all from './a.js';\n" }],
    ['a default import', "import C, { type D } from './c';", { 'm/c.ts': "import A from './a';\n" }],
    ['an empty list', "import {} from './a';", {}],
    ['a file that exports its own', "import { A } from './c';", { 'm/c.ts': "import { A } from './a';\nexport { A };\n" }],
    ['a list with one value', "import { type D, A } from './a';", {}],
  ] as [string, string, Record<string, string>][])('the way back through %s counts', (_n, imports, more) => {
    const out = breakCycles(files(A, entity('B', imports, go('(): void')), more));
    expect(out.get('m/a.ts')).toContain("b: import('./b').B");
  });

  test('a renamed import goes to the class it names', () => {
    const renamed = entity('A', "import { B as Bee } from './b';", go('(b: Bee): void'));
    const out = breakCycles(files(renamed)).get('m/a.ts')!;
    expect(out).toContain("import { B as Bee } from './b';");
    expect(out).toContain("go(b: import('./b').B)");
  });

  test('a class imported by two declarations', () => {
    const twice = A.replace("from './b';", "from './b';\nimport { B as Bee, type B as T } from './b';");
    const out = breakCycles(files(twice.replace('b: B,', 'b: B, c: Bee, d: T,'))).get('m/a.ts')!;
    expect(out).toContain("go(b: import('./b').B, c: import('./b').B, d: T,");
    expect(out.match(/^import /gm)).toHaveLength(3);
  });

  test('a method that another decorator reads keeps its types; a rule is not one', () => {
    const other = A.replace('  go(', "  @Get('x')\n  go(");
    expect(breakCycles(files(other)).size).toBe(0);
    const rule = A.replace('  go(', "  @Invariant({ id: 'x', text: 'X.' })\n  go(");
    expect(breakCycles(files(rule)).get('m/a.ts')).toContain("go(b: import('./b').B,");
  });

  test('the constructor of an entity, and not of a class something else builds', () => {
    const made = (decorators: string) =>
      breakCycles(
        files(
          A.replace('export class A {', `${decorators}\nexport class A {\n  constructor(id: string, b: B) {}`),
        ),
      ).get('m/a.ts');
    expect(made("@AgentEntity({ description: 'A.' })")).toContain(
      "constructor(id: string, b: import('./b').B) {}",
    );
    expect(made("@AgentEntity({ description: 'A.' })\n@Injectable()")).toContain('b: B) {}');
    expect(made('')).toContain('b: B) {}');
  });

  test('two circles joined by one import are told apart', () => {
    const joined = files(
      A.replace("from './b';", "from './b';\nimport { D } from './d';").replace('b: B,', 'b: B, d: D,'),
      B,
      { 'm/d.ts': "import { E } from './e';\n", 'm/e.ts': "import { D } from './d';\n" },
    );
    expect(breakCycles(joined).get('m/a.ts')).toContain("go(b: import('./b').B, d: D,");
  });

  test('many files that all import each other take time in proportion to the imports', () => {
    const names = Array.from({ length: 300 }, (_, i) => `C${i}`);
    const all = new Map(
      names.map((name, i) => [
        `m/${name}.ts`,
        entity(
          name,
          names.filter((n) => n !== name).map((n) => `import { ${n} } from './${n}';`).join('\n'),
          go(`(x: C${(i + 1) % 300}): void`),
        ),
      ]),
    );
    const start = performance.now();
    expect(breakCycles(all).size).toBe(300);
    // about 0.4 s; a walk of the imports for each file took over 10 times that
    expect(performance.now() - start).toBeLessThan(3000);
  });

  test('a long chain does not overflow', () => {
    const chain = Array.from({ length: 20_000 }, (_, i) => [
      `m/c${i}.ts`,
      `import { X } from './c${(i + 1) % 20_000}';\n`,
    ]);
    expect(breakCycles(new Map(chain as [string, string][])).size).toBe(0);
  });
});

describe('the metadata a decorated method leaves', () => {
  const source = (type: (name: string) => string) => {
    const b = type('B');
    return `import { AgentMethod } from 'd';
import { B } from './b';
export class A {
  @AgentMethod({})
  go(a: ${b}, b?: ${b}, c?: ${b}[], d?: ${b} | null, e?: readonly ${b}[]): ${b} { return B.make(); }
  @AgentMethod({})
  async later(): Promise<${b}> { return B.make(); }
}
`;
  };
  const options: ts.CompilerOptions = {
    target: ts.ScriptTarget.ES2023,
    module: ts.ModuleKind.ESNext,
    experimentalDecorators: true,
    emitDecoratorMetadata: true,
  };
  const compilers: [string, (source: string) => string][] = [
    ['TypeScript', (s) => ts.transpileModule(s, { compilerOptions: options }).outputText],
    [
      'Bun',
      (s) =>
        new Bun.Transpiler({
          loader: 'ts',
          tsconfig: {
            compilerOptions: { experimentalDecorators: true, emitDecoratorMetadata: true } as object,
          },
        }).transformSync(s),
    ],
  ];
  /** What follows the class: the decorators and their metadata. */
  const metadata = (js: string) => js.slice(js.search(/design:type/));
  test.each(compilers)('%s reads the class for `B`, and not for `import(...).B`', (_n, emit) => {
    expect(metadata(emit(source((n) => n)))).toMatch(/\bB\b/);
    expect(metadata(emit(source((n) => `import('./b').${n}`)))).not.toMatch(/\bB\b/);
  });
});

describe('a signature that says `import(...)` against the text', () => {
  const have = `${breakCycles(files(A.replace('other: B | null', 'other?: B'))).get('m/a.ts')!}`;
  const follow = (signature: string, classes = ['A', 'B', 'C']) =>
    followMethod(have, entity('A', '', go(signature)), ['A', 'go'], new Set(classes));

  test('says the same', () => {
    const found = follow('(b: B, more?: B[], other?: B): B');
    expect(found.flatMap((f) => [...f.edits, ...f.skipped, ...f.lost])).toEqual([]);
  });

  test('follows a change, and nothing the text could say is reported as lost', () => {
    const found = follow('(b: C, more?: C[]): C');
    expect(found.some((f) => f.edits.length > 0)).toBe(true);
    expect(found.flatMap((f) => [...f.skipped, ...f.lost])).toEqual([]);
  });
});
