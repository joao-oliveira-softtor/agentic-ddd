import { describe, expect, test } from 'bun:test';
import { DEFAULT_LIMITS } from '@agentic-ddd/decorators';
import { validateDelta } from '../delta/schema';
import { langIR } from './build-ir';
import { parseLang } from './parse';
import { SHOP, SHOP_OPERATOR } from './__fixtures__/shop';

const irOf = (source: string, file = 'a/b/x.agentic') => {
  const parsed = parseLang(source);
  if (!parsed.ok) throw new Error('parse failed');
  const checked = validateDelta(parsed.delta);
  if (!checked.ok) throw new Error(JSON.stringify(checked.errors));
  return langIR({
    delta: checked.delta,
    extras: parsed.extras,
    positions: parsed.positions,
    file,
  });
};

const SOURCE = `module m
value Money "Cash." {
  a: number
}
event Zed of Order "z event." {
  a: string  b?: number
}
event Alpha of Order "a event." {
  d: Date
  xs: Money[]
}
entity Order "An order." {
  states b | a | c
  rule order-rule "Order text."
    example given "g" when "w" then "t"
  stop() "Stops." {
    emits Zed, Alpha
  }
  static go() "Goes." {
    b | a -> c
    emits Alpha
    rule go-rule "Go text."
      example given "g" when "w" then "t"
  }
}
entity Aaa "First." {
}`;

describe('langIR', () => {
  const ir = irOf(SOURCE);

  test('module path is the folder of the file', () => {
    expect(ir.irVersion).toBe(1);
    expect(ir.modules).toEqual([{ name: 'm', path: 'a/b' }]);
    const flat = irOf('module m\nentity A "d" {\n}', 'x.agentic');
    expect(flat.modules[0]?.path).toBe('.');
  });

  test('entities and methods are sorted by id, states default to []', () => {
    expect(ir.entities.map((e) => e.id)).toEqual([
      'entity:Aaa',
      'entity:Order',
    ]);
    const [aaa, order] = ir.entities;
    expect(aaa).toMatchObject({
      states: [],
      methods: [],
      invariants: [],
      module: 'm',
      source: 'a/b/x.agentic:26',
    });
    expect(order?.states).toEqual(['b', 'a', 'c']);
    expect(order?.source).toBe('a/b/x.agentic:12');
    expect(order?.methods.map((m) => m.id)).toEqual([
      'method:Order.go',
      'method:Order.stop',
    ]);
    expect(order?.methods[0]).toEqual({
      id: 'method:Order.go',
      name: 'go',
      static: true,
      description: 'Goes.',
      transition: { from: ['b', 'a'], to: 'c' },
      emits: ['event:Alpha'],
      source: 'a/b/x.agentic:19',
    });
    expect(order?.methods[1]).toMatchObject({
      static: false,
      transition: null,
      emits: ['event:Alpha', 'event:Zed'],
    });
    expect(order).not.toHaveProperty('contains');
    expect(order).not.toHaveProperty('references');
  });

  test('entity and method invariants share one list', () => {
    expect(ir.entities[1]?.invariants).toEqual([
      {
        id: 'invariant:Order/go-rule',
        text: 'Go text.',
        on: 'method:Order.go',
        source: 'a/b/x.agentic:22',
      },
      {
        id: 'invariant:Order/order-rule',
        text: 'Order text.',
        on: null,
        source: 'a/b/x.agentic:14',
      },
    ]);
  });

  test('valueObjects is absent when none is declared', () => {
    expect(irOf('module m\nentity A "d" {\n}')).not.toHaveProperty(
      'valueObjects',
    );
    expect(ir.useCases).toEqual([]);
    expect(ir.operators).toEqual([]);
  });

  test('value objects carry no invariants', () => {
    const vo = irOf(
      'module m\nvalue Money "Cash." {\n  a: number\n}',
    ).valueObjects;
    expect(vo).toEqual([
      {
        id: 'valueobject:Money',
        name: 'Money',
        module: 'm',
        description: 'Cash.',
        invariants: [],
        source: 'a/b/x.agentic:2',
      },
    ]);
  });

  test('events are sorted and carry the payload schema', () => {
    expect(ir.events.map((e) => e.id)).toEqual(['event:Alpha', 'event:Zed']);
    const [alpha, zed] = ir.events;
    expect(alpha?.source).toBe('a/b/x.agentic:8');
    expect(zed?.payloadSchema).toEqual({
      type: 'object',
      properties: { a: { type: 'string' }, b: { type: 'number' } },
      required: ['a'],
      additionalProperties: false,
    });
    expect(alpha?.payloadSchema).toMatchObject({
      properties: {
        d: { type: 'string', format: 'date-time' },
        xs: {
          type: 'array',
          items: { type: 'object', properties: { a: { type: 'number' } } },
        },
      },
    });
    expect(alpha?.payloadSchema).not.toHaveProperty('$schema');
  });
});

describe('langIR ports and use cases', () => {
  const ir = irOf(SHOP);

  test('a port has its root and methods sorted by name', () => {
    expect(ir.ports).toEqual([
      {
        id: 'port:ProductRepository',
        name: 'ProductRepository',
        module: 'shop',
        description: 'Stores products.',
        root: 'entity:Product',
        methods: [
          { name: 'findById', description: 'Finds a product by id.' },
          { name: 'save', description: 'Saves a product.' },
        ],
        source: 'a/b/x.agentic:19',
      },
    ]);
  });

  test('a use case links methods, events and ports by id', () => {
    const [uc] = ir.useCases;
    expect(uc).toMatchObject({
      id: 'usecase:create_product',
      name: 'create_product',
      module: 'shop',
      description: 'Creates a product.',
      whenToUse: 'When a new product arrives.',
      whenNotToUse: 'For a product that already exists.',
      uses: ['method:Product.create'],
      emits: ['event:ProductCreated'],
      ports: ['port:ProductRepository'],
      source: 'a/b/x.agentic:24',
    });
    expect(uc).not.toHaveProperty('invariants');
  });

  test('schemas: input is lenient, output is strict, optional leaves required', () => {
    const [uc] = ir.useCases;
    expect(uc?.inputSchema).not.toHaveProperty('additionalProperties');
    expect(uc?.inputSchema).toMatchObject({
      properties: { product_id: { type: 'string' }, note: { type: 'string' } },
      required: ['product_id'],
    });
    expect(uc?.outputSchema).toMatchObject({
      required: ['product_id'],
      additionalProperties: false,
    });
  });

  test('schema fields come in raw-name order, `?` included, also in value objects', () => {
    const ir = irOf(`module m
entity A "a." {
  go() "g."
}
value V "v." {
  b: string
  a1: number
  a?: string
}
usecase do_it "Does it." {
  when "Now."
  input {
    b: string
    a: number
    v: V
  }
  output {
  }
  uses A.go
}`);
    const input = ir.useCases[0]?.inputSchema as {
      required: string[];
      properties: Record<string, { required: string[]; properties: object }>;
    };
    expect(input.required).toEqual(['a', 'b', 'v']);
    expect(Object.keys(input.properties)).toEqual(['a', 'b', 'v']);
    const v = input.properties.v!;
    expect(Object.keys(v.properties)).toEqual(['a1', 'a', 'b']);
    expect(v.required).toEqual(['a1', 'b']);
  });

  test('without unless, needs and port the optional parts are absent', () => {
    const small = irOf(`module m
entity A "a." {
  go() "g."
}
usecase do_it "Does it." {
  when "Now."
  input {
  }
  output {
  }
  uses A.go
}`);
    expect(small.useCases[0]?.whenNotToUse).toBeNull();
    expect(small.useCases[0]).not.toHaveProperty('ports');
    expect(small).not.toHaveProperty('ports');
  });
});

describe('langIR relations and operators', () => {
  const ir = irOf(SHOP_OPERATOR);

  test('contains and references become sorted ids; no relation, no keys', () => {
    const product = ir.entities.find((e) => e.id === 'entity:Product');
    expect(product?.contains).toEqual(['entity:Variant', 'valueobject:Price']);
    expect(product?.references).toEqual(['entity:Supplier']);
    const variant = ir.entities.find((e) => e.id === 'entity:Variant');
    expect(variant).not.toHaveProperty('contains');
    expect(variant).not.toHaveProperty('references');
  });

  test('an operator carries default limits and ordered use case ids', () => {
    expect(ir.operators).toEqual([
      {
        id: 'operator:shop-operator',
        name: 'shop-operator',
        module: 'shop',
        description: 'Operates the shop.',
        instructions: 'Create products when asked.',
        useCases: ['usecase:create_product'],
        requiresApproval: ['usecase:create_product'],
        limits: { ...DEFAULT_LIMITS },
        model: 'default',
        source: 'a/b/x.agentic:51',
      },
    ]);
  });

  test('without extras the operators list is empty', () => {
    expect(irOf(SHOP).operators).toEqual([]);
  });

  test('operator use case ids are sorted', () => {
    const src = `module m
entity A "a." {
  go() "g."
}
usecase b_case "b." {
  when "w"
  uses A.go
}
usecase a_case "a." {
  when "w"
  uses A.go
}
operator op "o." {
  instructions "i"
  can b_case, a_case
}`;
    expect(irOf(src).operators[0]?.useCases).toEqual([
      'usecase:a_case',
      'usecase:b_case',
    ]);
  });
});

describe('langIR value object expansion', () => {
  const entity = 'entity Cart "A cart." {\n  go() "g."\n}\n';
  const useCaseWith = (input: string) =>
    `usecase do_it "Does it." {
  when "Now."
  input {
${input}
  }
  output {
  }
  uses Cart.go
}`;
  const inputOf = (source: string) => irOf(source).useCases[0]?.inputSchema;

  const MONEY = `module shop
${entity}
value Money "Um valor." {
  amount: number
  note?: string
}

event CartClosed of Cart "Fechado." {
  items: Money[]
}

usecase close_cart "Fecha um carrinho." {
  when "Quando o cliente termina."
  input {
    items: Money[]
  }
  output {
    items: Money[]
  }
  uses Cart.go
}`;

  test('a value object field is written in full, as the decorators do', () => {
    const ir = irOf(MONEY);
    const item = {
      type: 'object',
      properties: { amount: { type: 'number' }, note: { type: 'string' } },
      required: ['amount'],
    };
    const uc = ir.useCases[0];
    expect(uc?.inputSchema).toEqual({
      type: 'object',
      properties: { items: { type: 'array', items: item } },
      required: ['items'],
    });
    const strict = {
      type: 'object',
      properties: {
        items: {
          type: 'array',
          items: { ...item, additionalProperties: false },
        },
      },
      required: ['items'],
      additionalProperties: false,
    };
    expect(uc?.outputSchema).toEqual(strict);
    expect(ir.events[0]?.payloadSchema).toEqual(strict);
    expect(ir.valueObjects?.[0]).not.toHaveProperty('fields');
  });

  test('a value object that contains itself stops at the second level', () => {
    const ir = irOf(`module m
${entity}value Node "A node." {
  next?: Node
}
event Seen of Cart "Seen." {
  head: Node
}`);
    const props = ir.events[0]?.payloadSchema.properties as Record<string, any>;
    expect(props.head.properties).toEqual({ next: {} });
  });

  test('five open value objects expand and the sixth is {}', () => {
    const chain = ['A', 'B', 'C', 'D', 'E', 'F']
      .map((n, i, all) => {
        const next = all[i + 1];
        return `value ${n} "v." {\n  f: ${next ?? 'string'}\n}`;
      })
      .join('\n');
    const schema = inputOf(
      `module m\n${entity}${chain}\n${useCaseWith('    a: A')}`,
    );
    const props = schema?.properties as Record<string, any>;
    let node = props.a;
    for (let level = 0; level < 4; level++) {
      expect(node.type).toBe('object');
      node = node.properties.f;
    }
    // fifth open value object (E) expands; its field F is {}
    expect(node.type).toBe('object');
    expect(node.properties.f).toEqual({});
  });

  test('the second use of a large value object is {} once 100 fields are spent', () => {
    const fields = Array.from({ length: 60 }, (_, i) => `  f${i}: string`).join(
      '\n',
    );
    const schema = inputOf(
      `module m\n${entity}value Big "b." {\n${fields}\n}\n${useCaseWith('    one: Big\n    two: Big')}`,
    );
    const props = schema?.properties as Record<string, any>;
    expect(props.one.type).toBe('object');
    expect(Object.keys(props.one.properties)).toHaveLength(60);
    expect(props.two).toEqual({});
  });

  test('a value object of exactly 100 fields is still written in full', () => {
    const fields = Array.from(
      { length: 100 },
      (_, i) => `  f${i}: string`,
    ).join('\n');
    const schema = inputOf(
      `module m\n${entity}value Big "b." {\n${fields}\n}\n${useCaseWith('    one: Big')}`,
    );
    const props = schema?.properties as Record<string, any>;
    expect(Object.keys(props.one.properties)).toHaveLength(100);
  });

  test('input and output count their expanded fields apart', () => {
    const fields = Array.from({ length: 60 }, (_, i) => `  f${i}: string`).join(
      '\n',
    );
    const ir = irOf(
      `module m\n${entity}value Big "b." {\n${fields}\n}\nusecase do_it "Does it." {\n  when "Now."\n  input {\n    one: Big\n    two: Big\n  }\n  output {\n    one: Big\n  }\n  uses Cart.go\n}`,
    );
    const out = ir.useCases[0]?.outputSchema.properties as Record<string, any>;
    expect(out.one.type).toBe('object');
  });

  test('an entity-typed field stays {}', () => {
    const schema = inputOf(`module m\n${entity}${useCaseWith('    c: Cart')}`);
    expect(schema?.properties).toEqual({ c: {} });
  });
});

describe('langIR: field constraints', () => {
  const src = `module m
usecase c_o "d" {
  when "w"
  input {
    q: number integer min 1 "Quantidade"
    s: string values "a" | "b"
  }
}`;

  test('the rules reach the JSON Schema of the use case', () => {
    const schema = irOf(src).useCases[0]!.inputSchema as any;
    expect(schema.properties.q).toMatchObject({
      type: 'integer',
      minimum: 1,
      description: 'Quantidade',
    });
    expect(schema.properties.s).toMatchObject({ enum: ['a', 'b'] });
  });

  test('a value object field takes the rules of its value object', () => {
    const schema = irOf(`module m
value Money "v" {
  amount: number min 0
}
usecase c_o "d" {
  when "w"
  input {
    price: Money
  }
}`).useCases[0]!.inputSchema as any;
    expect(schema.properties.price.properties.amount.minimum).toBe(0);
  });
});

describe('langIR without extras', () => {
  test('builds the IR with no field rules', () => {
    const parsed = parseLang(SOURCE);
    if (!parsed.ok) throw new Error('parse failed');
    const checked = validateDelta(parsed.delta);
    if (!checked.ok) throw new Error('invalid');
    const ir = langIR({
      delta: checked.delta,
      positions: parsed.positions,
      file: 'a/b/x.agentic',
    });
    expect(ir.valueObjects!.map((v) => v.name)).toEqual(['Money']);
  });
});
