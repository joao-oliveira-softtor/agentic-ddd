import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type {
  IR,
  IREntity,
  IREvent,
  IRInvariant,
  IRMethod,
  IROperator,
  IRPort,
  IRTransition,
  IRUseCase,
  IRValueObject,
} from '../../contracts/ir';
import { DEFAULT_CONVENTIONS } from '../config';
import { EMPTY_IR } from '../diff';
import { checkLang } from './check';
import { langErrors, textDrift } from './drift';
import { SHOP_MONEY, SHOP_OPERATOR } from './__fixtures__/shop';

function irOf(source: string): IR {
  const r = checkLang(source, { file: 'shop.agentic' });
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return r.ir;
}

// The IR is read-only for its users; the tests build drift by writing to a copy.
const loose = (ir: IR): any => structuredClone(ir);

const source = (s: string) => ({ source: s });
// What the text cannot say, added in memory: a use-case invariant, a method-bound rule, a value-object rule.
const EXTRA_BASE = (): IR => {
  const ir = loose(irOf(SHOP_OPERATOR));
  const rule = (id: string, on: string | null) => ({
    id,
    text: 't',
    on,
    ...source('a:1'),
  });
  ir.useCases[0]!.invariants = [rule('invariant:create_product/r', null)];
  ir.entities[0]!.invariants = [
    rule('invariant:Product/r', 'method:Product.publish'),
  ];
  ir.entities[0]!.methods[0]!.uses = ['method:Product.publish'];
  ir.valueObjects![0]!.invariants = [rule('invariant:Price/r', null)];
  return ir;
};

const BASES = [EXTRA_BASE, () => irOf(SHOP_MONEY)];

// Every compared field of src/contracts/ir.ts, by path (array positions are 0). `source` is not compared on purpose; adapters are ignored by textDrift (the text cannot declare them).
const FIELDS = [
  'entities.0.id',
  'entities.0.name',
  'entities.0.module',
  'entities.0.description',
  'entities.0.states',
  'entities.0.contains',
  'entities.0.references',
  'entities.0.invariants.0.id',
  'entities.0.invariants.0.text',
  'entities.0.invariants.0.on',
  'entities.0.methods.0.id',
  'entities.0.methods.0.name',
  'entities.0.methods.0.static',
  'entities.0.methods.0.description',
  'entities.0.methods.0.transition',
  'entities.0.methods.0.transition.from',
  'entities.0.methods.0.transition.to',
  'entities.0.methods.0.emits',
  'entities.0.methods.0.uses',
  'valueObjects.0.id',
  'valueObjects.0.name',
  'valueObjects.0.module',
  'valueObjects.0.description',
  'valueObjects.0.invariants.0.id',
  'valueObjects.0.invariants.0.text',
  'valueObjects.0.invariants.0.on',
  'events.0.id',
  'events.0.name',
  'events.0.module',
  'events.0.description',
  'events.0.payloadSchema',
  'ports.0.id',
  'ports.0.name',
  'ports.0.module',
  'ports.0.description',
  'ports.0.root',
  'ports.0.methods.0.name',
  'ports.0.methods.0.description',
  'useCases.0.id',
  'useCases.0.name',
  'useCases.0.module',
  'useCases.0.description',
  'useCases.0.whenToUse',
  'useCases.0.whenNotToUse',
  'useCases.0.inputSchema',
  'useCases.0.outputSchema',
  'useCases.0.uses',
  'useCases.0.emits',
  'useCases.0.ports',
  'useCases.0.invariants.0.id',
  'useCases.0.invariants.0.text',
  'useCases.0.invariants.0.on',
  'operators.0.id',
  'operators.0.name',
  'operators.0.module',
  'operators.0.description',
  'operators.0.instructions',
  'operators.0.useCases',
  'operators.0.requiresApproval',
  'operators.0.limits',
  'operators.0.limits.maxSteps',
  'operators.0.limits.timeoutMs',
  'operators.0.model',
] as const;

// One key list per element kind, typed against src/contracts/ir.ts: a new IR field fails the type check until it is listed here, and then FIELDS must name it.
const KEYS = [
  [
    'entities.0',
    {
      id: true,
      name: true,
      module: true,
      description: true,
      states: true,
      invariants: true,
      methods: true,
      contains: true,
      references: true,
      source: true,
    } satisfies Record<keyof IREntity, true>,
  ],
  [
    'valueObjects.0',
    {
      id: true,
      name: true,
      module: true,
      description: true,
      invariants: true,
      source: true,
    } satisfies Record<keyof IRValueObject, true>,
  ],
  [
    'events.0',
    {
      id: true,
      name: true,
      module: true,
      description: true,
      payloadSchema: true,
      source: true,
    } satisfies Record<keyof IREvent, true>,
  ],
  [
    'ports.0',
    {
      id: true,
      name: true,
      module: true,
      description: true,
      root: true,
      methods: true,
      source: true,
    } satisfies Record<keyof IRPort, true>,
  ],
  [
    'ports.0.methods.0',
    { name: true, description: true } satisfies Record<
      keyof IRPort['methods'][number],
      true
    >,
  ],
  [
    'useCases.0',
    {
      id: true,
      name: true,
      module: true,
      description: true,
      whenToUse: true,
      whenNotToUse: true,
      inputSchema: true,
      outputSchema: true,
      uses: true,
      emits: true,
      ports: true,
      invariants: true,
      source: true,
    } satisfies Record<keyof IRUseCase, true>,
  ],
  [
    'operators.0',
    {
      id: true,
      name: true,
      module: true,
      description: true,
      instructions: true,
      useCases: true,
      requiresApproval: true,
      limits: true,
      model: true,
      source: true,
    } satisfies Record<keyof IROperator, true>,
  ],
  [
    'operators.0.limits',
    { maxSteps: true, timeoutMs: true } satisfies Record<
      keyof IROperator['limits'],
      true
    >,
  ],
  [
    'entities.0.methods.0',
    {
      id: true,
      name: true,
      static: true,
      description: true,
      transition: true,
      emits: true,
      uses: true,
      source: true,
    } satisfies Record<keyof IRMethod, true>,
  ],
  [
    'entities.0.methods.0.transition',
    { from: true, to: true } satisfies Record<keyof IRTransition, true>,
  ],
  ...['entities.0', 'valueObjects.0', 'useCases.0'].map(
    (p) =>
      [
        `${p}.invariants.0`,
        { id: true, text: true, on: true, source: true } satisfies Record<
          keyof IRInvariant,
          true
        >,
      ] as const,
  ),
] as const;

const get = (root: unknown, path: string): unknown =>
  path
    .split('.')
    .reduce<any>(
      (v, k) => (v === undefined || v === null ? undefined : v[k]),
      root,
    );

function mutate(v: unknown): unknown {
  if (typeof v === 'string') return v + '!';
  if (typeof v === 'boolean') return !v;
  if (typeof v === 'number') return v + 1;
  if (v === null) return { from: ['x'], to: 'y' };
  if (Array.isArray(v)) return [...v, 'x'];
  return { ...(v as object), 'x-changed': true };
}

function setAt(ir: IR, path: string, value: unknown): IR {
  const copy = structuredClone(ir);
  const keys = path.split('.');
  const last = keys.pop()!;
  (get(copy, keys.join('.')) as any)[last] = value;
  return copy;
}

describe('textDrift', () => {
  test('is empty when the code equals the text', () => {
    const ir = irOf(SHOP_MONEY);
    expect(textDrift(ir, ir, 'shop')).toEqual([]);
  });

  test('names the added, modified and removed items of the module, never another module or an adapter', () => {
    const text = irOf(SHOP_MONEY);
    const code = loose(text);
    code.useCases[0]!.description += '!';
    code.events = [];
    code.entities.push({
      ...code.entities[0]!,
      id: 'entity:Extra',
      module: 'other',
    });
    code.adapters = [
      {
        id: 'adapter:Repo',
        name: 'Repo',
        module: 'shop',
        description: 'd',
        implements: 'port:P',
        source: 'a:1',
      },
    ];
    expect(
      textDrift(code, text, 'shop').map((d) => `${d.kind} ${d.id}`),
    ).toEqual(['added event:CartClosed', 'modified usecase:close_cart']);
    expect(textDrift(EMPTY_IR, text, 'other')).toEqual([]);
  });

  test('code ahead of the text is an item removed from the text', () => {
    const text = irOf(SHOP_MONEY);
    const code = loose(text);
    code.useCases.push({
      ...code.useCases[0]!,
      id: 'usecase:open_cart',
      name: 'open_cart',
    });
    expect(
      textDrift(code, text, 'shop').map((d) => `${d.kind} ${d.id}`),
    ).toEqual(['removed usecase:open_cart']);
  });

  // `source` is not compared; the lists of methods and invariants are covered by their own key lists.
  test.each(
    KEYS.flatMap(([prefix, keys]) =>
      Object.keys(keys)
        .filter((k) => !['source', 'methods', 'invariants'].includes(k))
        .map((k) => `${prefix}.${k}`),
    ),
  )('key %s is in FIELDS', (path) => {
    expect(FIELDS as readonly string[]).toContain(path);
  });

  describe.each(FIELDS.map((path) => [path] as const))('field %s', (path) => {
    test('changing it in the code makes the drift non-empty', () => {
      const ir = BASES.map((b) => b()).find((b) => get(b, path) !== undefined);
      if (!ir) throw new Error(`no base IR has ${path}`);
      const code = setAt(ir, path, mutate(get(ir, path)));
      expect(textDrift(code, ir, 'shop')).not.toEqual([]);
    });
  });

  test('every field of the elements of the bases is in the table or is `source`', () => {
    const leaves = new Set<string>();
    const walk = (v: unknown, path: string): void => {
      const key = path.split('.').pop() ?? '';
      // An empty list holds no field: its elements are checked where a base has one.
      if (Array.isArray(v) && v.length === 0) return;
      if (
        Array.isArray(v) &&
        typeof v[0] === 'object' &&
        !key.endsWith('Schema')
      ) {
        v.forEach((x, i) => walk(x, `${path}.${i}`));
        return;
      }
      if (
        v !== null &&
        typeof v === 'object' &&
        !Array.isArray(v) &&
        !key.endsWith('Schema')
      ) {
        for (const [k, x] of Object.entries(v)) walk(x, `${path}.${k}`);
        return;
      }
      leaves.add(path);
    };
    for (const base of BASES.map((b) => b()))
      for (const k of [
        'entities',
        'valueObjects',
        'events',
        'ports',
        'useCases',
        'operators',
      ] as const)
        if (base[k]?.length) walk(base[k], k);
    const known = new Set<string>(FIELDS);
    const missing = [...leaves]
      .map((p) => p.replace(/\.(\d+)/g, '.0'))
      .filter(
        (p) => !known.has(p) && !p.endsWith('.source') && !/^\w+$/.test(p),
      );
    expect(missing).toEqual([]);
  });
});

describe('langErrors', () => {
  let root: string;
  const shop = { name: 'shop', path: 'shop', text: 'shop.agentic' };
  const write = (source: string) =>
    writeFile(join(root, 'shop/shop.agentic'), source);

  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), 'lang-drift-'));
    await mkdir(join(root, 'shop'));
  });
  afterAll(() => rm(root, { recursive: true, force: true }));

  test('no drift, no errors', async () => {
    await write(SHOP_MONEY);
    expect((await langErrors(root, [shop], irOf(SHOP_MONEY), DEFAULT_CONVENTIONS)).errors).toEqual(
      [],
    );
  });

  test('the Delta of each text that checked comes back by module, even with drift', async () => {
    await write(SHOP_MONEY);
    const { texts } = await langErrors(root, [shop], EMPTY_IR, DEFAULT_CONVENTIONS);
    expect([...texts.keys()]).toEqual(['shop']);
    expect(texts.get('shop')?.entities.map((e) => e.name)).toContain('Cart');
  });

  test('a single drifted item is reported', async () => {
    await write(SHOP_MONEY);
    const code = loose(irOf(SHOP_MONEY));
    code.useCases[0].description += '!';
    const [e] = (await langErrors(root, [shop], code, DEFAULT_CONVENTIONS)).errors;
    expect(e?.message).toContain('modified usecase:close_cart');
  });

  test('a module without text is not read or compared', async () => {
    expect(
      await langErrors(root, [{ name: 'shop', path: 'shop' }], EMPTY_IR, DEFAULT_CONVENTIONS),
    ).toEqual({ errors: [], texts: new Map(), written: new Map(), warnings: [] });
  });

  test('drift is one problem: first line, one line per item, the generate phrase, source = the text file', async () => {
    await write(SHOP_MONEY);
    expect((await langErrors(root, [shop], EMPTY_IR, DEFAULT_CONVENTIONS)).errors).toEqual([
      {
        code: 'lang.drift',
        source: 'shop/shop.agentic',
        message: [
          'the code of module "shop" differs from its text; to match the text, the code needs:',
          ...textDrift(EMPTY_IR, irOf(SHOP_MONEY), 'shop').map(
            (d) => `${d.kind} ${d.id}`,
          ),
          'run `bun run agentic generate`',
        ].join('\n'),
      },
    ]);
  });

  test('a text error carries file:line:column and the lang code', async () => {
    await write('module shop\nwat');
    const [e, ...rest] = (await langErrors(root, [shop], EMPTY_IR, DEFAULT_CONVENTIONS)).errors;
    expect(rest).toEqual([]);
    expect(e).toMatchObject({
      code: 'lang.syntax',
      source: 'shop/shop.agentic:2:1',
    });
  });

  test('a text of another module is lang.module-mismatch and not compared', async () => {
    await write(SHOP_MONEY.replace('module shop', 'module loja'));
    const { errors } = await langErrors(root, [shop], EMPTY_IR, DEFAULT_CONVENTIONS);
    expect(errors.map((e) => e.code)).toEqual(['lang.module-mismatch']);
  });

  test('every module is checked, in order', async () => {
    await write('module shop\nwat');
    const ghost = { name: 'ghost', path: 'shop', text: 'missing.agentic' };
    const { errors } = await langErrors(root, [shop, ghost], EMPTY_IR, DEFAULT_CONVENTIONS);
    expect(errors.map((e) => e.code)).toEqual([
      'lang.syntax',
      'lang.file-unreadable',
    ]);
  });
});
