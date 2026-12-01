import { describe, expect, test } from 'bun:test';
import { DEFAULT_LIMITS } from '@agentic-ddd/decorators';
import { validateDelta } from '../delta/schema';
import { langIR } from './build-ir';
import { parseLang } from './parse';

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
        xs: { type: 'array', items: {} },
      },
    });
    expect(alpha?.payloadSchema).not.toHaveProperty('$schema');
  });
});

const SHOP = `module shop

entity Product "A product." {
  states draft | published

  static create(id: string): Product "Creates a draft product." {
    emits ProductCreated
  }

  publish() "Publishes a draft." {
    draft -> published
  }
}

event ProductCreated of Product "A product was created." {
  productId: string
}

port ProductRepository of Product "Stores products." {
  save(product: Product) "Saves a product."
  findById(id: string): Product "Finds a product by id."
}

usecase create_product "Creates a product." {
  when "When a new product arrives."
  unless "For a product that already exists."
  input {
    product_id: string
    note?: string
  }
  output {
    product_id: string
  }
  uses Product.create
  emits ProductCreated
  needs ProductRepository
}`;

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

const SHOP_OPERATOR =
  SHOP.replace(
    '  states draft | published\n',
    '  states draft | published\n  contains Price, Variant\n  references Supplier\n',
  ) +
  `

value Price "A price." {
  amount: number
}

entity Variant "A variant of a product." {
}

entity Supplier "A supplier." {
}

operator shop-operator "Operates the shop." {
  instructions "Create products when asked."
  can create_product
  approval create_product
}`;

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
