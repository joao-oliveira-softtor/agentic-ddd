import { describe, expect, test } from 'bun:test';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { AgenticError } from '../../contracts/codes';
import { regionsOf, splice, type Fragment, type RegionKey } from './splice';

const ENTITY = `import { AggregateRoot } from '@agentic-ddd/core';
import { AgentEntity } from '@agentic-ddd/decorators';

@AgentEntity({ description: 'An order.' })
export class Order extends AggregateRoot<string> {
  // hand-written
  pay(): void {
    this.total = 1;
  }
}
`;

const USE_CASE = `import { AgentUseCase } from '@agentic-ddd/decorators';

@AgentUseCase({
  name: 'pay_order',
  uses: ['method:Order.pay'],
  emits: [],
})
export class PayOrder {}
`;

const imp = (spec: string, name: string, typeOnly = false) => ({
  spec,
  name,
  typeOnly,
});

const member: Fragment = {
  path: 'domain/order.ts',
  imports: [
    imp('@agentic-ddd/core', 'notImplemented'),
    imp('@agentic-ddd/decorators', 'AgentMethod'),
    imp('./order.events', 'OrderRefunded'),
  ],
  target: { kind: 'class', name: 'Order' },
  classDecorators: ["@Invariant({ id: 'x', text: 'y' })"],
  members: [
    {
      name: 'refund',
      text: '  @AgentMethod({ description: \'d\' })\n  refund(): void {\n    return notImplemented();\n  }',
    },
  ],
};

const ok = (src: string, f: Fragment): string => {
  const r = splice(src, f);
  if (!r.ok) throw new Error(JSON.stringify(r.error));
  return r.source;
};
const refused = (src: string, f: Fragment) => {
  const r = splice(src, f);
  if (r.ok) throw new Error('expected a refusal');
  return r.error;
};

describe('splice', () => {
  test('adds members before the closing brace, keeps hand-written code, merges imports', () => {
    const out = ok(ENTITY, member);
    expect(out).toContain('    this.total = 1;\n  }\n\n  @AgentMethod');
    expect(out).toContain('return notImplemented();\n  }\n}\n');
    expect(out).toContain(
      "import { AggregateRoot, notImplemented } from '@agentic-ddd/core';",
    );
    expect(out).toContain(
      "import { AgentEntity, AgentMethod } from '@agentic-ddd/decorators';\nimport { OrderRefunded } from './order.events';",
    );
    expect(out).toContain(
      "@AgentEntity({ description: 'An order.' })\n@Invariant({ id: 'x', text: 'y' })\nexport class Order",
    );
    expect(out).toContain('// hand-written');
  });

  test('is deterministic: same input, same bytes, and a second run with the same import order', () => {
    const shuffled = { ...member, imports: [...member.imports].reverse() };
    expect(ok(ENTITY, member)).toBe(ok(ENTITY, member));
    expect(ok(ENTITY, shuffled)).toBe(ok(ENTITY, member));
  });

  test('fills an empty class and creates the first import', () => {
    const out = ok("@AgentEntity({})\nexport class Order {}\n", {
      ...member,
      imports: [imp('@agentic-ddd/core', 'notImplemented')],
      classDecorators: [],
    });
    expect(out.startsWith("import { notImplemented } from '@agentic-ddd/core';\n\n@AgentEntity")).toBe(true);
    expect(out).toContain('export class Order {\n  @AgentMethod');
  });

  test('appends elements to the use-case arrays, empty or not, and is idempotent per element', () => {
    const f: Fragment = {
      path: 'application/pay-order.ts',
      imports: [imp('../domain/order.events', 'OrderRefunded')],
      target: { kind: 'use-case', name: 'pay_order' },
      arrays: [
        { property: 'uses', elements: ["'method:Order.refund'"] },
        { property: 'emits', elements: ['OrderRefunded'] },
      ],
    };
    const out = ok(USE_CASE, f);
    expect(out).toContain("uses: ['method:Order.pay', 'method:Order.refund'],");
    expect(out).toContain('emits: [OrderRefunded],');
    expect(ok(out, f)).toBe(out);
  });

  test('appends top-level statements at the end of the file', () => {
    const out = ok("export const a = 1;", {
      path: 'domain/order.events.ts',
      imports: [],
      target: null,
      appended: ['export const b = 2;'],
    });
    expect(out).toBe('export const a = 1;\n\nexport const b = 2;\n');
  });

  test.each<[string, string, Fragment, string]>([
    ['the class is missing', 'export class Other {}\n', member, 'delta.splice-anchor-missing'],
    ['the class has no decorator to anchor on', 'export class Order {}\n', member, 'delta.splice-anchor-missing'],
    [
      'the use-case is not found by name',
      USE_CASE,
      { path: 'p', imports: [], target: { kind: 'use-case', name: 'other' }, arrays: [{ property: 'uses', elements: ["'a'"] }] },
      'delta.splice-anchor-missing',
    ],
    [
      'the array property is not an array literal',
      USE_CASE.replace('emits: []', 'emits: shared'),
      { path: 'p', imports: [], target: { kind: 'use-case', name: 'pay_order' }, arrays: [{ property: 'emits', elements: ['X'] }] },
      'delta.splice-anchor-missing',
    ],
    ['the source does not parse', 'export class {{{', member, 'delta.splice-unexpected-shape'],
    [
      'the member already exists',
      ENTITY,
      { ...member, members: [{ name: 'pay', text: '  pay(): void {}' }] },
      'delta.splice-unexpected-shape',
    ],
    [
      'two classes match',
      `${ENTITY}\n@AgentEntity({})\nexport class Order {}\n`.replace('export class Order {}', 'class Order {}'),
      member,
      'delta.splice-unexpected-shape',
    ],
    [
      'a name is imported from another module',
      `import { notImplemented } from './mine';\n${ENTITY}`,
      member,
      'delta.splice-unexpected-shape',
    ],
    [
      'a value is needed but the import is type-only',
      `import type { OrderRefunded } from './order.events';\n${ENTITY}`,
      member,
      'delta.splice-unexpected-shape',
    ],
    [
      'an import name is already declared locally',
      `${ENTITY}\nconst notImplemented = 1;\n`,
      member,
      'delta.splice-unexpected-shape',
    ],
    ['edits without a target', ENTITY, { ...member, target: null }, 'delta.splice-unexpected-shape'],
  ])('refuses when %s', (_title, source, fragment, code) => {
    expect(refused(source, fragment).code as string).toBe(code);
  });

  test('keeps a CRLF file pure CRLF across every kind of insertion', () => {
    const crlf = ENTITY.replace(/\n/g, '\r\n');
    const out = ok(crlf, { ...member, appended: ['export const z = 1;'] });
    expect(out.replace(/\r\n/g, '')).not.toContain('\n');
    expect(out).toContain("@Invariant({ id: 'x', text: 'y' })");
    const uc = USE_CASE.replace(/\n/g, '\r\n');
    const arr = ok(uc, {
      path: 'p',
      imports: [imp('../domain/order.events', 'OrderRefunded')],
      target: { kind: 'use-case', name: 'pay_order' },
      arrays: [{ property: 'emits', elements: ['OrderRefunded'] }],
    });
    expect(arr.replace(/\r\n/g, '')).not.toContain('\n');
    expect(arr).toContain('emits: [OrderRefunded],');
  });

  test('keeps a leading BOM and leaves LF files LF', () => {
    const out = ok(`\uFEFF${ENTITY}`, member);
    expect(out.startsWith('\uFEFFimport')).toBe(true);
    expect(ok(ENTITY, member)).not.toContain('\r');
  });

  test('refuses to append a declaration that already exists (also as an import)', () => {
    const f = (code: string): Fragment => ({
      path: 'domain/order.events.ts',
      imports: [],
      target: null,
      appended: [code],
    });
    const payload = 'const orderPaidPayload = 1;\nexport class OrderPaid {}';
    expect(refused('const orderPaidPayload = 0;\n', f(payload)).code as string).toBe(
      'delta.splice-unexpected-shape',
    );
    expect(refused('export class OrderPaid {}\n', f(payload)).code as string).toBe(
      'delta.splice-unexpected-shape',
    );
    expect(
      refused("import { OrderPaid } from './x';\n", f(payload)).code as string,
    ).toBe('delta.splice-unexpected-shape');
  });

  test('refuses a decorator that is already on the class (idempotent)', () => {
    const once = ok(ENTITY, member);
    // Decorator-only fragment: no member collision can fire first, so only the decorator check is tested.
    const decoratorOnly: Fragment = {
      path: 'domain/order.ts',
      imports: [],
      target: { kind: 'class', name: 'Order' },
      classDecorators: ["@Invariant({ id: 'x', text: 'y' })"],
      members: [],
    };
    const error = refused(once, decoratorOnly);
    expect(error.code as string).toBe('delta.splice-unexpected-shape');
    expect(error.message).toContain('already has the decorator');
    expect(error.message).not.toContain('member');
  });

  test('keeps comments and multiline layout of a host import', () => {
    const src = `import {\n  // keep me\n  AggregateRoot, // trailing\n} from '@agentic-ddd/core';\n${ENTITY.split('\n').slice(1).join('\n')}`;
    const out = ok(src, { ...member, imports: [imp('@agentic-ddd/core', 'notImplemented')] });
    expect(out).toContain(
      "import {\n  // keep me\n  AggregateRoot, notImplemented, // trailing\n} from '@agentic-ddd/core';",
    );
  });

  test('inserts at the sorted position when the list is sorted, appends otherwise', () => {
    const f = (names: string): string =>
      ok(`import { ${names} } from '@agentic-ddd/core';\n@AgentEntity({})\nexport class Order {}\n`, {
        path: 'p',
        imports: [imp('@agentic-ddd/core', 'Bravo')],
        target: null,
      });
    expect(f('Alpha, Charlie')).toContain('{ Alpha, Bravo, Charlie }');
    expect(f('Charlie, Alpha')).toContain('{ Charlie, Alpha, Bravo }');
  });

  test('puts new imports after a shebang and header comment when there are none', () => {
    const out = ok(`#!/usr/bin/env bun\n// header\n@AgentEntity({})\nexport class Order {}\n`, {
      ...member,
      imports: [imp('@agentic-ddd/core', 'notImplemented')],
      classDecorators: [],
      members: [],
    });
    expect(out.startsWith('#!/usr/bin/env bun\n// header\nimport {')).toBe(true);
  });

  test('refuses a syntactically broken file', () => {
    expect(refused('export class Order { foo( }\n', member).code as string).toBe(
      'delta.splice-unexpected-shape',
    );
  });

  test('keeps a trailing comment before the closing brace, byte for byte', () => {
    const src = "@AgentEntity({})\nexport class Order {\n  a = 1;\n  // trailing\n}\n";
    const out = ok(src, { ...member, imports: [], classDecorators: [] });
    expect(out).toContain('  a = 1;\n  // trailing\n\n  @AgentMethod');
  });

  test('handles `export default class` and preserves decorators with arguments', () => {
    const src = "@AgentEntity({ description: 'A, b' })\n@Other(1, 'x')\nexport default class Order {}\n";
    const out = ok(src, { ...member, imports: [], classDecorators: [] });
    expect(out.startsWith("@AgentEntity({ description: 'A, b' })\n@Other(1, 'x')\nexport default class Order {")).toBe(true);
    expect(out).toContain('refund(): void');
  });

  test('never touches the source on refusal', () => {
    const r = splice('export class Other {}\n', member);
    expect(r.ok).toBe(false);
  });
});

describe('splice review findings', () => {
  const ucFrag = (
    property: string,
    elements: string[],
    imports: Fragment['imports'] = [],
  ): Fragment => ({
    path: 'application/x.ts',
    imports,
    target: { kind: 'use-case', name: 'x' },
    arrays: [{ property, elements }],
  });
  const uc = (opts: string): string =>
    `@AgentUseCase({ name: 'x', ${opts} })\nexport class X {}\n`;
  const importOnly = (...imports: Fragment['imports'][number][]): Fragment => ({
    ...member,
    imports,
    classDecorators: [],
    members: [],
  });

  test('adds an optional array property the use-case does not declare yet', () => {
    const f = ucFrag('emits', ['OrderRefunded']);
    const out = ok(uc("uses: ['a']"), f);
    expect(out).toContain("uses: ['a'], emits: [OrderRefunded] })");
    expect(ok(out, f)).toBe(out);
  });

  test('recognizes an import whose specifier differs only by a runtime extension', () => {
    const src = `import { OrderCreated } from './order.events.js';\n${ENTITY}`;
    expect(ok(src, importOnly(imp('./order.events', 'OrderCreated')))).toBe(src);
  });

  test('refuses a name declared by a destructuring, a namespace or an import-equals', () => {
    const f = (code: string): Fragment => ({
      path: 'e.ts',
      imports: [],
      target: null,
      appended: [code],
    });
    for (const taken of [
      'const { aPayload } = schemas;\n',
      'const [aPayload] = schemas;\n',
      'const { x: { aPayload } } = schemas;\n',
      'declare namespace aPayload {}\n',
      "import aPayload = require('x');\n",
    ])
      expect(refused(taken, f('const aPayload = 1;')).code as string).toBe(
        'delta.splice-unexpected-shape',
      );
  });

  test('does not re-add a string element that is present with other quotes', () => {
    const src = uc('uses: ["method:A.b"], emits: []');
    expect(ok(src, ucFrag('uses', ["'method:A.b'"]))).toBe(src);
  });

  test('keeps a comment inside an empty array', () => {
    const out = ok(
      uc('uses: [ /* none yet */ ], emits: []'),
      ucFrag('uses', ["'a'"]),
    );
    expect(out).toContain("uses: [ /* none yet */ 'a'],");
  });

  test('refuses an import that binds the wanted local name to another export', () => {
    for (const have of [
      "import { Foo as Bar } from './x';",
      "import Bar from './x';",
      "import * as Bar from './x';",
    ])
      expect(
        refused(`${have}\n${ENTITY}`, importOnly(imp('./x', 'Bar'))).code as string,
      ).toBe('delta.splice-unexpected-shape');
  });

  test('keeps the JSDoc of the first statement attached when it creates the first import', () => {
    const out = ok(
      '/** The order. */\nexport class Order {\n  a() {}\n}\n',
      importOnly(imp('./x', 'X')),
    );
    expect(
      out.startsWith("import { X } from './x';\n\n/** The order. */\nexport class Order"),
    ).toBe(true);
  });
});

// --- Generated regions: regionsOf and Fragment.replace ---

const REGIONS = `import { AggregateRoot } from '@agentic-ddd/core';
import { z } from 'zod';

export const payInput = z.object({ amount: z.number() });

export interface OrderProps {
  total: number;
}

// keep this comment
@Injectable()
@AgentEntity({ description: 'An order.' })
@Invariant({ id: 'a', text: 'A' })
@Invariant({ id: 'b', text: 'B' })
export class Order extends AggregateRoot<string> implements Thing {
  @AgentMethod({ description: 'pays' })
  @Invariant({ id: 'c', text: 'C' })
  static pay(amount: number): void {
    this.total = amount; // hand-written
  }

  helper(): number {
    return 1;
  }
}
`;

const rep = (key: RegionKey, text: string, before?: string): Fragment => ({
  path: 'domain/order.ts',
  imports: [],
  target: null,
  replace: [{ key, text, ...(before ? { before } : {}) }],
});

describe('regionsOf', () => {
  test('indexes each region with its position and text', () => {
    const regions = regionsOf(REGIONS);
    expect([...regions.keys()].sort()).toEqual([
      'class:Order:decorators',
      'class:Order:extends',
      'const:payInput',
      'interface:OrderProps',
      'method:Order.helper:params',
      'method:Order.helper:signature',
      'method:Order.pay:decorators',
      'method:Order.pay:params',
      'method:Order.pay:signature',
    ]);
    const text = (k: RegionKey) => regions.get(k)!.text;
    expect(text('class:Order:decorators')).toBe(
      "@AgentEntity({ description: 'An order.' })\n@Invariant({ id: 'a', text: 'A' })\n@Invariant({ id: 'b', text: 'B' })",
    );
    expect(text('class:Order:extends')).toBe('extends AggregateRoot<string>');
    expect(text('const:payInput')).toBe(
      'export const payInput = z.object({ amount: z.number() });',
    );
    expect(text('interface:OrderProps')).toBe(
      'export interface OrderProps {\n  total: number;\n}',
    );
    expect(text('method:Order.pay:decorators')).toBe(
      "@AgentMethod({ description: 'pays' })\n  @Invariant({ id: 'c', text: 'C' })",
    );
    expect(text('method:Order.pay:signature')).toBe(
      'static pay(amount: number): void',
    );
    expect(text('method:Order.pay:params')).toBe('amount: number');
    const r = regions.get('const:payInput')!;
    expect(REGIONS.slice(r.start, r.end)).toBe(r.text);
  });

  test('a signature without return type ends at the closing parenthesis', () => {
    const src = `class A {\n  go(a: number) {\n    return a;\n  }\n}\n`;
    expect(regionsOf(src).get('method:A.go:signature')!.text).toBe(
      'go(a: number)',
    );
  });

  test('no framework decorator, no decorators key; non-framework ones are not a region', () => {
    const keys = [...regionsOf(`@Injectable()\nclass A { m() {} }\n`).keys()];
    expect(keys.some((k) => k.endsWith(':decorators'))).toBe(false);
  });

  test('only a single plain const is a region; a multi-declaration or destructuring const is not', () => {
    const keys = [
      ...regionsOf('const a = 1, b = 2;\nconst { c } = o;\nconst d = 4;\n').keys(),
    ];
    expect(keys).toEqual(['const:d']);
  });

  test('a property is not a method region, even with a plain name', () => {
    const keys = [...regionsOf('class A { p: number = 1; m(): void {} }\n').keys()];
    expect(keys).toEqual(['method:A.m:signature', 'method:A.m:params']);
  });

  test('a decorator that is not the framework between two that are is refused with its code', () => {
    const src = `@AgentEntity({})\n@Other()\n@Invariant({})\nclass A {}\n`;
    try {
      regionsOf(src);
      throw new Error('expected a throw');
    } catch (e) {
      expect(e).toBeInstanceOf(AgenticError);
      expect((e as AgenticError).code).toBe('delta.splice-unexpected-shape');
      expect((e as AgenticError).message).toContain('@Other()');
    }
  });
});

describe('splice replace', () => {
  test('a class with two invariants becomes a class with one; others around stay', () => {
    const out = ok(
      REGIONS,
      rep(
        'class:Order:decorators',
        "@AgentEntity({ description: 'An order.' })\n@Invariant({ id: 'a', text: 'A' })",
      ),
    );
    expect(out).toContain(
      "// keep this comment\n@Injectable()\n@AgentEntity({ description: 'An order.' })\n@Invariant({ id: 'a', text: 'A' })\nexport class Order",
    );
    expect(out).not.toContain("id: 'b'");
  });

  test('method decorators are replaced and the body stays', () => {
    const out = ok(
      REGIONS,
      rep(
        'method:Order.pay:decorators',
        "@AgentMethod({ description: 'new' })",
      ),
    );
    expect(out).toContain(
      "  @AgentMethod({ description: 'new' })\n  static pay(amount: number): void {\n    this.total = amount; // hand-written",
    );
    expect(out).not.toContain("id: 'c'");
  });

  test('the signature is replaced and the body stays', () => {
    const out = ok(
      REGIONS,
      rep(
        'method:Order.pay:signature',
        'static pay(amount: number, by: string): boolean',
      ),
    );
    expect(out).toContain(
      'static pay(amount: number, by: string): boolean {\n    this.total = amount; // hand-written\n  }',
    );
  });

  test('the parameter list alone is replaced; async, static, the return type and the body stay', () => {
    const src = `class A {\n  static async go(a: number): Promise<void> {\n    await a;\n  }\n}\n`;
    const out = ok(src, {
      path: 'a.ts',
      imports: [],
      target: null,
      replace: [{ key: 'method:A.go:params', text: 'a: number, b: string' }],
    });
    expect(out).toBe(
      `class A {\n  static async go(a: number, b: string): Promise<void> {\n    await a;\n  }\n}\n`,
    );
  });

  test('constant, interface and extends are replaced', () => {
    const out = ok(REGIONS, {
      ...rep('const:payInput', 'export const payInput = z.object({});'),
      replace: [
        {
          key: 'const:payInput',
          text: 'export const payInput = z.object({});',
        },
        {
          key: 'interface:OrderProps',
          text: 'export interface OrderProps {\n  paid: boolean;\n}',
        },
        { key: 'class:Order:extends', text: 'extends AggregateRoot<number>' },
      ],
    });
    expect(out).toContain('export const payInput = z.object({});\n');
    expect(out).toContain('paid: boolean;');
    expect(out).toContain('extends AggregateRoot<number> implements Thing {');
    expect(out).not.toContain('amount: z.number()');
  });

  test('a non-framework decorator between two framework ones is refused', () => {
    const src = `@AgentEntity({})\n@Other()\n@Invariant({})\nclass A {}\n`;
    expect(
      refused(src, rep('class:A:decorators', '@AgentEntity({})')).code,
    ).toBe('delta.splice-unexpected-shape');
  });

  test('a missing key is refused', () => {
    expect(refused(REGIONS, rep('const:nope', 'x')).code).toBe(
      'delta.splice-anchor-missing',
    );
  });

  test('two entries with the same key are refused', () => {
    const f: Fragment = {
      ...rep('const:payInput', 'a'),
      replace: [
        { key: 'const:payInput', text: 'a' },
        { key: 'const:payInput', text: 'b' },
      ],
    };
    expect(refused(REGIONS, f).code).toBe('delta.splice-unexpected-shape');
  });

  test('a missing key with `before` is created right before that class, above its comments', () => {
    const out = ok(
      REGIONS,
      rep('const:orderPayload', 'const orderPayload = 1;', 'Order'),
    );
    expect(out).toContain(
      '}\n\nconst orderPayload = 1;\n\n// keep this comment\n@Injectable()',
    );
  });

  test('a new constant before a class whose decorator block is replaced in the same splice', () => {
    const source = "@AgentEntity({ description: 'a' })\nexport class Order {}\n";
    const out = ok(source, {
      path: 'domain/order.ts',
      imports: [],
      target: null,
      replace: [
        { key: 'class:Order:decorators', text: "@AgentEntity({ description: 'b' })" },
        { key: 'const:orderPayload', text: 'const orderPayload = 1;', before: 'Order' },
      ],
    });
    expect(out).toBe(
      "const orderPayload = 1;\n\n@AgentEntity({ description: 'b' })\nexport class Order {}\n",
    );
  });

  test('the same splice gives the same text whichever order the replace and the insertion are listed', () => {
    const source = "@AgentEntity({ description: 'a' })\nexport class Order {}\n";
    const dec = { key: 'class:Order:decorators', text: "@AgentEntity({ description: 'b' })" } as const;
    const add = { key: 'const:orderPayload', text: 'const orderPayload = 1;', before: 'Order' } as const;
    const out = ok(source, { path: 'domain/order.ts', imports: [], target: null, replace: [add, dec] });
    expect(out).toBe(
      "const orderPayload = 1;\n\n@AgentEntity({ description: 'b' })\nexport class Order {}\n",
    );
  });

  test('two insertions before the same class keep the order they were listed in', () => {
    const out = ok('export class Order {}\n', {
      path: 'domain/order.ts',
      imports: [],
      target: null,
      replace: [
        { key: 'const:a', text: 'const a = 1;', before: 'Order' },
        { key: 'const:b', text: 'const b = 2;', before: 'Order' },
        { key: 'const:c', text: 'const c = 3;', before: 'Order' },
      ],
    });
    expect(out).toBe(
      'const a = 1;\n\nconst b = 2;\n\nconst c = 3;\n\nexport class Order {}\n',
    );
  });

  test('an insertion before a class whose comment starts the file lands at offset 0', () => {
    const out = ok(
      '// first\nexport class Order {}\n',
      rep('const:a', 'const a = 1;', 'Order'),
    );
    expect(out).toBe('const a = 1;\n\n// first\nexport class Order {}\n');
  });

  test('an anonymous default class is skipped when looking for the class to insert before', () => {
    const out = ok(
      'export default class {}\nexport class Order {}\n',
      rep('const:a', 'const a = 1;', 'Order'),
    );
    expect(out).toBe('export default class {}\nconst a = 1;\n\nexport class Order {}\n');
  });

  test('`before` naming a class that does not exist is refused', () => {
    expect(refused(REGIONS, rep('const:orderPayload', 'x', 'Nope')).code).toBe(
      'delta.splice-anchor-missing',
    );
  });

  test('`before` is ignored when the key exists', () => {
    const out = ok(
      REGIONS,
      rep('const:payInput', 'export const payInput = 2;', 'Order'),
    );
    expect(out).toContain('export const payInput = 2;');
    expect(out.match(/payInput/g)).toHaveLength(1);
  });

  test('CRLF files stay CRLF', () => {
    const crlf = REGIONS.replace(/\n/g, '\r\n');
    const out = ok(
      crlf,
      rep('interface:OrderProps', 'export interface OrderProps {\n  a: 1;\n}'),
    );
    expect(out.replace(/\r\n/g, '')).not.toContain('\n');
  });

  test('the created payload constant comes before the event class (the file imports)', async () => {
    const ROOT = resolve(import.meta.dir, '../../..');
    await mkdir(join(ROOT, '.tmp'), { recursive: true });
    const dir = await mkdtemp(join(ROOT, '.tmp', 'splice-'));
    try {
      const src = `import 'reflect-metadata';
import { DomainEvent } from '@agentic-ddd/core';
import { AgentEvent } from '@agentic-ddd/decorators';
import { z } from 'zod';

// the event
@AgentEvent({
  description: 'paid',
  payload: orderPaidPayload,
})
export class OrderPaid extends DomainEvent<z.infer<typeof orderPaidPayload>> {}
`;
      const out = ok(
        src,
        rep(
          'const:orderPaidPayload',
          'const orderPaidPayload = z.object({ id: z.string() });',
          'OrderPaid',
        ),
      );
      expect(out.indexOf('const orderPaidPayload')).toBeLessThan(
        out.indexOf('class OrderPaid'),
      );
      const file = join(dir, 'event.ts');
      await writeFile(file, out);
      await import(file);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe('splice remove', () => {
  const FILE = `import { z } from 'zod';

// the input
export const payInput = z.object({});

/** The order. */
@AgentEntity({ description: 'An order.' })
export class Order {
  /** pays */
  @AgentMethod({ description: 'Pays.' })
  pay(): void {
    return notImplemented();
  }

  cancel(): void {
    return notImplemented();
  }
}

export class Last {}
`;
  const run = (remove: NonNullable<Fragment['remove']>, source = FILE) =>
    splice(source, {
      path: 'domain/order.ts',
      imports: [],
      target: null,
      remove,
    });

  test('a class goes whole with its decorators and comments, and a blank line with it', () => {
    const result = run([{ name: 'Order' }]);
    expect(result).toEqual({
      ok: true,
      source: `import { z } from 'zod';

// the input
export const payInput = z.object({});

export class Last {}
`,
    });
  });

  test('the last statement takes its preceding blank line, and a const goes with its comment', () => {
    const result = run([{ name: 'Last' }, { name: 'payInput' }]);
    expect(result.ok && result.source).toBe(`import { z } from 'zod';

/** The order. */
@AgentEntity({ description: 'An order.' })
export class Order {
  /** pays */
  @AgentMethod({ description: 'Pays.' })
  pay(): void {
    return notImplemented();
  }

  cancel(): void {
    return notImplemented();
  }
}
`);
  });

  test('a method goes from its class with decorators and comments; the class stays', () => {
    const result = run([{ cls: 'Order', name: 'pay' }]);
    expect(result.ok && result.source).toContain(
      'export class Order {\n  cancel(): void {',
    );
    expect(result.ok && result.source).not.toContain('Pays.');
  });

  test('the last method leaves no blank line before the brace', () => {
    const result = run([{ cls: 'Order', name: 'cancel' }]);
    expect(result.ok && result.source).toContain(
      '    return notImplemented();\n  }\n}\n\nexport class Last',
    );
  });

  test('a missing name is delta.splice-anchor-missing', () => {
    for (const r of [
      { name: 'Ghost' },
      { cls: 'Order', name: 'ghost' },
      { cls: 'Ghost', name: 'pay' },
    ]) {
      const result = run([r]);
      expect(result.ok === false && result.error.code).toBe(
        'delta.splice-anchor-missing',
      );
    }
  });

  test('a statement that declares several names is refused', () => {
    const result = run([{ name: 'a' }], 'export const a = 1, b = 2;\n');
    expect(result.ok === false && result.error.code).toBe(
      'delta.splice-unexpected-shape',
    );
  });

  test('neighbouring methods go together without cutting the brace', () => {
    const result = run([
      { cls: 'Order', name: 'pay' },
      { cls: 'Order', name: 'cancel' },
    ]);
    expect(result.ok && result.source).toContain('export class Order {\n}\n');
  });

  test('a comment separated from the class by a blank line stays', () => {
    const source =
      '/** header */\n\n// about A\nexport class A {}\n\nexport class B {}\n';
    const result = run([{ name: 'A' }], source);
    expect(result.ok && result.source).toBe(
      '/** header */\n\nexport class B {}\n',
    );
  });

  test('CRLF files stay CRLF', () => {
    const source = 'export class A {}\r\n\r\nexport class B {}\r\n';
    const result = run([{ name: 'B' }], source);
    expect(result.ok && result.source).toBe('export class A {}\r\n');
  });

  test('three neighbouring methods go together, apart from one that stays', () => {
    const source =
      'export class K {\n  a() {}\n\n  b() {}\n\n  c() {}\n\n  d() {}\n}\n\nexport class L {}\n';
    const result = run(
      ['a', 'c', 'd'].map((name) => ({ cls: 'K', name })),
      source,
    );
    expect(result.ok && result.source).toBe(
      // the blank line before `c` stays: cosmetic, the code is cut whole
      'export class K {\n  b() {}\n\n}\n\nexport class L {}\n',
    );
  });

  test('a method is found past a nameless class', () => {
    const source =
      'export default class {}\nexport class A {\n  m() {}\n  n() {}\n}\n';
    const result = run([{ cls: 'A', name: 'm' }], source);
    expect(result.ok && result.source).toBe(
      'export default class {}\nexport class A {\n  n() {}\n}\n',
    );
  });

  test('the only statement of a file with no imports leaves an empty file, with or without a final newline', () => {
    for (const source of ['export class A {}\n', 'export class A {}']) {
      const result = run([{ name: 'A' }], source);
      expect(result.ok && result.source).toBe('');
    }
  });

  test('the last statement without a final newline takes the one before it', () => {
    const result = run([{ name: 'B' }], 'export class A {}\nexport class B {}');
    expect(result.ok && result.source).toBe('export class A {}\n');
  });

  test('removing every statement leaves the imports only', () => {
    const result = run([
      { name: 'Order' },
      { name: 'Last' },
      { name: 'payInput' },
    ]);
    expect(result.ok && result.source).toBe("import { z } from 'zod';\n\n");
  });
});

describe('splice unimport', () => {
  // `from` is the extensionless path of the file the class lived in, like `a.ts`
  const run = (source: string, unimport: { name: string; from: string }[]) =>
    splice(source, { path: 'dir/a.ts', imports: [], target: null, unimport });
  const at = (from: string, ...names: string[]) =>
    names.map((name) => ({ name, from }));

  test('a name goes from a list, a lone import goes with its line, a default stays', () => {
    const source = `import { A, B } from './x';
import { C } from './y';
import D, { E } from './z';
import { F } from './w';

export class K {}
`;
    const result = run(source, [
      ...at('dir/x', 'B'),
      ...at('dir/y', 'C'),
      ...at('dir/z', 'E'),
    ]);
    expect(result.ok && result.source).toBe(`import { A } from './x';
import D from './z';
import { F } from './w';

export class K {}
`);
  });

  test('a name imported from another path is kept', () => {
    const source =
      "import { A } from '@other/pkg';\nimport { A as B } from '../x';\nimport { A as C } from './x';\n\nexport class K {}\n";
    const result = run(source, at('dir/x', 'A'));
    expect(result.ok && result.source).toBe(
      "import { A } from '@other/pkg';\nimport { A as B } from '../x';\n\nexport class K {}\n",
    );
  });

  test('a name the file does not import changes nothing', () => {
    const source = "import { A } from './x';\n\nexport class K {}\n";
    expect(run(source, at('dir/x', 'Z'))).toEqual({ ok: true, source });
  });
});
