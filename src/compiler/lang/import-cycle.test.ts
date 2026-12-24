import { describe, expect, test } from 'bun:test';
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
  test('the signature goes to a type-only name, the import and the body stay', () => {
    const out = breakCycles(files(A));
    expect([...out.keys()]).toEqual(['m/a.ts']);
    expect(out.get('m/a.ts')).toBe(
      entity(
        'A',
        "import { B, type B as BType } from './b';",
        go('(b: BType, more?: BType[], other: BType | null): BType'),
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
    expect(out.get('m/a.ts')).toContain('b: BType');
  });

  test('a type-only name the file already has is used; a taken one is avoided', () => {
    const known = A.replace('{ B }', '{ type B as Other, B }');
    const used = breakCycles(files(known)).get('m/a.ts')!;
    expect(used).toContain("import { type B as Other, B } from './b';");
    expect(used).toContain('go(b: Other,');
    const taken = breakCycles(files(`${A}\ninterface BType {}\n`)).get('m/a.ts')!;
    expect(taken).toContain('type B as BType_ }');
    expect(taken).toContain('go(b: BType_,');
  });

  test('a renamed import goes to the class it names, and a constructor stays', () => {
    const renamed = entity(
      'A',
      "import { B as Bee } from './b';",
      `  constructor(b: Bee) {}\n${go('(b: Bee): void')}`,
    );
    const out = breakCycles(files(renamed)).get('m/a.ts')!;
    expect(out).toContain("import { B as Bee, type B as BType } from './b';");
    expect(out).toContain('constructor(b: Bee)');
    expect(out).toContain('go(b: BType)');
  });
});

describe('a signature on type-only names against the text', () => {
  // Another type-only name and a module only loaded stand before the one that counts.
  const have = `import './x';\nimport { type C as CType } from './c';\n${breakCycles(files(A.replace('other: B | null', 'other?: B'))).get('m/a.ts')!}`;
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
