import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { validateDelta } from '../delta/schema';
import { PRIMITIVE_NAMES } from '../bundle/neutral';
import { TYPE_WORDS } from './keywords';
import type { FieldRules } from './fields';
import { parseLang } from './parse';
import { SHOP, SHOP_OPERATOR } from './__fixtures__/shop';

const ordersSource = readFileSync(
  join(import.meta.dir, '../../../examples/orders/orders.agentic'),
  'utf8',
);

const parsed = (source: string) => {
  const r = parseLang(source);
  if (!r.ok) throw new Error('unexpected error: ' + r.errors[0]?.message);
  return r;
};
const deltaOf = (source: string) => parsed(source).delta as any;
const errorOf = (source: string) => {
  const r = parseLang(source);
  if (r.ok) throw new Error('expected an error');
  expect(r.errors).toHaveLength(1);
  return r.errors[0];
};
// An entity at line 2; `body` starts on line 3, column 1.
const ent = (body: string) => `module m\nentity E "d" {\n${body}\n}`;
const EX = 'example given "a" when "b" then "c"';

const example = (given: string, when: string, then: string) => ({
  given,
  when,
  // eslint-disable-next-line unicorn/no-thenable
  then,
});
const field = (name: string, type: string) => ({ name, type });
const event = (name: string, description: string, payload: object[]) => ({
  name,
  entity: 'Order',
  description,
  payload,
});

const ordersDelta = {
  module: 'orders',
  ports: [],
  useCases: [
    {
      name: 'create_order',
      description:
        'Cria um pedido pendente para um cliente com os itens informados.',
      whenToUse: 'Quando o cliente quer abrir um novo pedido.',
      whenNotToUse: 'Para alterar itens de um pedido que já existe.',
      input: [
        field('order_id', 'string'),
        field('customer_id', 'string'),
        field('items', 'OrderItemInput[]'),
      ],
      output: [
        field('order_id', 'string'),
        field('status', 'string'),
        field('total', 'number'),
      ],
      uses: ['method:Order.create'],
      emits: ['OrderCreated'],
    },
    {
      name: 'confirm_order',
      description: 'Confirma um pedido pendente.',
      whenToUse:
        'Quando o cliente ou o atendente confirmar um pedido pendente.',
      whenNotToUse: 'Para pedidos já confirmados ou cancelados.',
      input: [field('order_id', 'string')],
      output: [field('order_id', 'string'), field('status', 'string')],
      uses: ['method:Order.confirm'],
      emits: ['OrderConfirmed'],
    },
    {
      name: 'cancel_order',
      description: 'Cancela um pedido pendente ou confirmado.',
      whenToUse:
        'Quando o cliente desistir de um pedido que ainda não foi cancelado.',
      whenNotToUse: 'Para pedidos já cancelados.',
      input: [field('order_id', 'string'), field('reason', 'string')],
      output: [field('order_id', 'string'), field('status', 'string')],
      uses: ['method:Order.cancel'],
      emits: ['OrderCancelled'],
    },
  ],
  valueObjects: [
    {
      name: 'OrderItem',
      description: 'Item de um pedido.',
      fields: [
        field('sku', 'string'),
        field('quantity', 'number'),
        field('unitPrice', 'number'),
      ],
    },
    {
      name: 'CreateOrderProps',
      description: 'Dados para criar um pedido.',
      fields: [
        field('id', 'string'),
        field('customerId', 'string'),
        field('items', 'OrderItem[]'),
      ],
    },
    {
      name: 'OrderItemInput',
      description: 'Item informado ao criar um pedido.',
      fields: [
        field('sku', 'string'),
        field('quantity', 'number'),
        field('unit_price', 'number'),
      ],
    },
  ],
  entities: [
    {
      name: 'Order',
      description:
        'Pedido de compra de um cliente, com itens e ciclo de vida pendente, confirmado ou cancelado.',
      states: ['pending', 'confirmed', 'cancelled'],
      invariants: [
        {
          id: 'ao-menos-um-item',
          text: 'Um pedido precisa ter ao menos um item.',
          examples: [
            example(
              'um pedido sem itens',
              'ele é criado',
              'a criação é rejeitada',
            ),
          ],
        },
        {
          id: 'total-nao-negativo',
          text: 'O total do pedido (soma de quantidade × preço unitário) nunca pode ser negativo.',
          examples: [
            example(
              'itens cuja soma é negativa',
              'o pedido é criado',
              'a criação é rejeitada',
            ),
          ],
        },
      ],
      methods: [
        {
          name: 'create',
          description: 'Cria um pedido pendente para um cliente.',
          static: true,
          params: [field('props', 'CreateOrderProps')],
          returns: 'Order',
          emits: ['OrderCreated'],
        },
        {
          name: 'confirm',
          description: 'Confirma um pedido pendente.',
          params: [],
          returns: 'void',
          emits: ['OrderConfirmed'],
          transition: { from: ['pending'], to: 'confirmed' },
        },
        {
          name: 'cancel',
          description: 'Cancela um pedido pendente ou confirmado.',
          params: [field('reason', 'string')],
          returns: 'void',
          emits: ['OrderCancelled'],
          transition: { from: ['pending', 'confirmed'], to: 'cancelled' },
          invariants: [
            {
              id: 'cancelamento-exige-motivo',
              text: 'Todo cancelamento precisa de um motivo não vazio.',
              examples: [
                example(
                  'um pedido pendente',
                  'ele é cancelado com motivo vazio',
                  'o cancelamento é rejeitado',
                ),
              ],
            },
          ],
        },
      ],
    },
  ],
  events: [
    event('OrderCreated', 'Um pedido foi criado e está pendente.', [
      field('orderId', 'string'),
      field('customerId', 'string'),
      field('total', 'number'),
    ]),
    event('OrderConfirmed', 'Um pedido pendente foi confirmado.', [
      field('orderId', 'string'),
    ]),
    event('OrderCancelled', 'Um pedido foi cancelado.', [
      field('orderId', 'string'),
    ]),
  ],
};

const english = `module shop

value Money "An amount." {
  amount: number
}

entity Product "A product." {
  states draft | published

  rule price-positive "The price is above zero."
    example given "a product" when "its price is zero" then "it is rejected"

  static create(id: string, price: Money): Product "Creates a draft product." {
    emits ProductCreated
  }

  publish() "Publishes a draft." {
    draft -> published
  }
}

event ProductCreated of Product "A product was created." {
  productId: string
}
`;
const portuguese = `módulo shop

valor Money "An amount." {
  amount: number
}

entidade Product "A product." {
  estados draft | published

  regra price-positive "The price is above zero."
    exemplo dado "a product" quando "its price is zero" então "it is rejected"

  estático create(id: string, price: Money): Product "Creates a draft product." {
    emite ProductCreated
  }

  publish() "Publishes a draft." {
    draft -> published
  }
}

evento ProductCreated de Product "A product was created." {
  productId: string
}
`;
const mixed = english
  .replace('module', 'módulo')
  .replace('rule', 'regra')
  .replace('then', 'então')
  .replace('emits', 'emite');

describe('parseLang: the Delta', () => {
  test('orders.agentic gives the expected Delta', () => {
    expect(parsed(ordersSource).delta).toEqual(ordersDelta);
  });

  test('orders.agentic gives the expected extras: the operator, one entity with the OrderItem relation and the field rules', () => {
    expect(parsed(ordersSource).extras).toEqual({
      data: new Map(),
      relations: [{ contains: ['OrderItem'], references: [] }],
      operators: [
        {
          name: 'order-operator',
          description:
            'Opera o ciclo de vida de pedidos de compra: criar, confirmar e cancelar. Use quando a mensagem pedir uma ação sobre um pedido.',
          instructions:
            'Você opera pedidos de compra. Use apenas as tools disponíveis. Identifique o pedido pelo id antes de agir e responda em português.',
          useCases: ['create_order', 'confirm_order', 'cancel_order'],
          requiresApproval: ['cancel_order'],
        },
      ],
      fieldRules: new Map([
        [
          'valueobject:OrderItemInput/fields/sku',
          { description: 'Código do produto', min: 1 },
        ],
        [
          'valueobject:OrderItemInput/fields/quantity',
          { description: 'Quantidade', integer: true, min: 1 },
        ],
        [
          'valueobject:OrderItemInput/fields/unit_price',
          { description: 'Preço unitário em reais', min: 0 },
        ],
        [
          'usecase:create_order/input/order_id',
          { description: 'Id do novo pedido', min: 1 },
        ],
        [
          'usecase:create_order/input/customer_id',
          { description: 'Id do cliente', min: 1 },
        ],
        [
          'usecase:create_order/input/items',
          { description: 'Itens do pedido', min: 1 },
        ],
        ['usecase:create_order/output/status', { values: ['pending'] }],
        [
          'usecase:confirm_order/input/order_id',
          { description: 'Id do pedido a confirmar', min: 1 },
        ],
        ['usecase:confirm_order/output/status', { values: ['confirmed'] }],
        [
          'usecase:cancel_order/input/order_id',
          { description: 'Id do pedido a cancelar', min: 1 },
        ],
        [
          'usecase:cancel_order/input/reason',
          {
            description: 'Motivo do cancelamento informado pelo cliente',
            min: 1,
          },
        ],
        ['usecase:cancel_order/output/status', { values: ['cancelled'] }],
      ]),
    });
  });

  test('English, Portuguese and mixed spellings give the same Delta', () => {
    const delta = parsed(english).delta;
    expect((delta as any).module).toBe('shop');
    expect(parsed(portuguese).delta).toEqual(delta);
    expect(parsed(mixed).delta).toEqual(delta);
  });

  test('a rule after a method with a body belongs to the entity; one inside the body, to the method', () => {
    const e = deltaOf(
      ent(`m() "d" {\nrule inner "t" ${EX}\n}\nrule outer "t" ${EX}`),
    ).entities[0];
    expect(e.invariants.map((r: any) => r.id)).toEqual(['outer']);
    expect(e.methods[0].invariants.map((r: any) => r.id)).toEqual(['inner']);
  });

  test.each(['rule', 'emits', 'example'])(
    'a method named %s is read as a method',
    (name) => {
      const afterMethod = deltaOf(ent(`first() "d"\n${name}() "x"`));
      expect(afterMethod.entities[0].methods.map((m: any) => m.name)).toEqual([
        'first',
        name,
      ]);
      const afterRule = deltaOf(ent(`rule r "t" ${EX}\n${name}() "x"`));
      expect(afterRule.entities[0].invariants).toHaveLength(1);
      expect(afterRule.entities[0].methods[0].name).toBe(name);
    },
  );

  test.each([
    ['example -> done', { from: ['example'], to: 'done' }],
    ['exemplo | b -> c', { from: ['exemplo', 'b'], to: 'c' }],
  ])(
    'a state named example after a rule in a method body is a transition: %s',
    (clause, transition) => {
      const [m] = deltaOf(ent(`m() "d" {\nrule r "t" ${EX}\n${clause}\n}`))
        .entities[0].methods;
      expect(m.invariants).toHaveLength(1);
      expect(m.transition).toEqual(transition);
    },
  );

  test('a method named static is not a static method', () => {
    const [plain] = deltaOf(ent('static() "x"')).entities[0].methods;
    expect([plain.name, 'static' in plain]).toEqual(['static', false]);
    const [both] = deltaOf(ent('static static() "x"')).entities[0].methods;
    expect([both.name, both.static]).toEqual(['static', true]);
  });

  test('a field named valor and states named emits are plain names', () => {
    expect(
      deltaOf('module m value V "d" {\nvalor: string\n}').valueObjects[0]
        .fields,
    ).toEqual([field('valor', 'string')]);
    const m = deltaOf(ent('m() "d" {\nemits -> emits\n}')).entities[0]
      .methods[0];
    expect(m.transition).toEqual({ from: ['emits'], to: 'emits' });
  });

  test('optional parameter, array types, void return and no braces', () => {
    const m = deltaOf(ent('m(p?: T, q: T[][]) "d"')).entities[0].methods[0];
    expect(m.params).toEqual([field('p?', 'T'), field('q', 'T[][]')]);
    expect(m.returns).toBe('void');
    expect('static' in m || 'emits' in m || 'transition' in m).toBe(false);
    expect('invariants' in m).toBe(false);
  });

  test('emits A, B gives two events; an entity without states has no states key', () => {
    const e = deltaOf(ent('m() "d" {\nemits A, B\n}')).entities[0];
    expect(e.methods[0].emits).toEqual(['A', 'B']);
    expect('states' in e).toBe(false);
  });
});

describe('parseLang: errors', () => {
  test('a lexer error is passed on as is', () => {
    expect(errorOf('module m #')).toEqual({
      code: 'lang.syntax',
      message: 'unknown character "#"',
      line: 1,
      column: 10,
    });
  });

  test.each([
    ['', 'expected module, found the end of the file', 1, 1],
    ['entity E', 'expected module, found "entity"', 1, 1],
    [
      'module m x',
      'expected entity, value, event, port, usecase or operator, found "x"',
      1,
      10,
    ],
    ['module m entity', 'expected a name, found the end of the file', 1, 16],
    [
      'module m entity E x',
      'expected a text in double quotes, found "x"',
      1,
      19,
    ],
    ['module m entity E "d" x', 'expected "{", found "x"', 1, 23],
    ['module m event V "d"', 'expected of, found a text', 1, 18],
    ['module m event V of "d"', 'expected a name, found a text', 1, 21],
    ['module m event V of E "d" x', 'expected "{", found "x"', 1, 27],
    ['module m value V "d" { , }', 'expected a name or "}", found ","', 1, 24],
    [
      'module m entity E "d" {',
      'expected states, data, rule, contains, references or a method, found the end of the file',
      1,
      24,
    ],
    ['module m value', 'expected a name, found the end of the file', 1, 15],
    ['module m event', 'expected a name, found the end of the file', 1, 15],
    [
      'module m value V x',
      'expected a text in double quotes, found "x"',
      1,
      18,
    ],
    ['module m value V "d" x', 'expected "{", found "x"', 1, 22],
    [
      'module m event V of E x',
      'expected a text in double quotes, found "x"',
      1,
      23,
    ],
    [
      'module m value V "d" {\n}\nx',
      'expected entity, value, event, port, usecase or operator, found "x"',
      3,
      1,
    ],
    [
      'module m event V of E "d" { , }',
      'expected a name or "}", found ","',
      1,
      29,
    ],
    [ent('rule }'), 'expected a name, found "}"', 3, 6],
    [ent('rule r }'), 'expected a text in double quotes, found "}"', 3, 8],
    [
      ent('rule r "t" example given "a" when x'),
      'expected a text in double quotes, found "x"',
      3,
      35,
    ],
    [
      ent('rule r "t" example given "a" when "b" then x'),
      'expected a text in double quotes, found "x"',
      3,
      44,
    ],
    [ent('m() "d" { a | }'), 'expected a name, found "}"', 3, 15],
    [
      ent('foo'),
      'expected states, data, rule, contains, references or a method, found "foo"',
      3,
      1,
    ],
    [
      ent('static foo "x"'),
      'expected states, data, rule, contains, references or a method, found "static"',
      3,
      1,
    ],
    [ent('states'), 'expected a name, found "}"', 4, 1],
    [ent('states a |'), 'expected a name, found "}"', 4, 1],
    [ent('rule r "t"'), 'expected example, found "}"', 4, 1],
    [ent('rule r "t" example when'), 'expected given, found "when"', 3, 20],
    [
      ent('rule r "t" example given x'),
      'expected a text in double quotes, found "x"',
      3,
      26,
    ],
    [
      ent('rule r "t" example given "a" then'),
      'expected when, found "then"',
      3,
      30,
    ],
    [
      ent('rule r "t" example given "a" when "b" x'),
      'expected then, found "x"',
      3,
      39,
    ],
    [ent('m(:'), 'expected a name or ")", found ":"', 3, 3],
    [ent('m(a b'), 'expected ":", found "b"', 3, 5],
    [ent('m(a: T b'), 'expected "," or ")", found "b"', 3, 8],
    [ent('m(a: T'), 'expected "," or ")", found "}"', 4, 1],
    [ent('m(a: T[x'), 'expected "]", found "x"', 3, 8],
    [ent('m() x'), 'expected ":" or a text in double quotes, found "x"', 3, 5],
    [ent('m() }'), 'expected ":" or a text in double quotes, found "}"', 3, 5],
    [ent('m(): }'), 'expected a name, found "}"', 3, 6],
    [ent('m(): T x'), 'expected a text in double quotes, found "x"', 3, 8],
    [
      ent('m() "d" { foo }'),
      'expected a transition, emits, uses or rule, found "foo"',
      3,
      11,
    ],
    [ent('m() "d" { a | b c }'), 'expected "|" or "->", found "c"', 3, 17],
    [ent('m() "d" { a -> }'), 'expected a name, found "}"', 3, 16],
    [ent('m() "d" { emits }'), 'expected a name, found "}"', 3, 17],
    [ent('m() "d" { emits A, }'), 'expected a name, found "}"', 3, 20],
  ])('%j reports %s at %i:%i', (source, message, line, column) => {
    expect(errorOf(source)).toEqual({
      code: 'lang.syntax',
      message,
      line,
      column,
    });
  });

  test.each([
    ['states', ent('states a\nstates b'), 'states is declared twice', 4],
    [
      'the transition',
      ent('m() "d" {\na -> b\nc -> d\n}'),
      'the transition is declared twice',
      5,
    ],
    [
      'emits',
      ent('m() "d" {\nemits A\nemits B\n}'),
      'emits is declared twice',
      5,
    ],
  ])(
    '%s declared twice is reported at its second occurrence',
    (_n, source, message, line) => {
      expect(errorOf(source)).toEqual({
        code: 'lang.syntax',
        message,
        line,
        column: 1,
      });
    },
  );

  test.each([
    'module m value V "d" { a: T, b: T }',
    ent('m(a: T,) "d"'),
    ent('m(a: T,, b: T) "d"'),
  ])('a stray comma is a syntax error: %j', (source) => {
    expect(errorOf(source).code).toBe('lang.syntax');
  });
});

describe('parseLang: positions', () => {
  const { positions } = parsed(ordersSource);
  const at = (path: string) => positions.get(path);
  const lines = ordersSource.split('\n');
  const E = 'entities[0]';

  test('the key places', () => {
    expect(at('module')).toEqual({ line: 1, column: 8 });
    expect(at(E)).toEqual({ line: 15, column: 1 });
    expect(at(`${E}.states[1]`)).toEqual({ line: 16, column: 20 });
    expect(at(`${E}.methods[1].transition.to`)).toEqual({
      line: 30,
      column: 16,
    });
    const then = '"o cancelamento é rejeitado"';
    expect(at(`${E}.methods[2].invariants[0].examples[0].then`)).toEqual({
      line: 38,
      column: (lines[37] as string).indexOf(then) + 1,
    });
    expect(at('events[0].payload[1].type')).toEqual({ line: 44, column: 15 });
  });

  test('every path of the table is mapped', () => {
    const M = `${E}.methods`;
    const R = `${E}.invariants[0]`;
    const present = [
      'module',
      ...['name', 'description', 'states', 'states[0]'].map((k) => `${E}.${k}`),
      ...['', '.id', '.text', '.examples[0]'].map((k) => R + k),
      ...['.given', '.when', '.then'].map((k) => `${R}.examples[0]${k}`),
      ...['', '.name', '.static', '.params', '.params[0]'].map(
        (k) => `${M}[0]${k}`,
      ),
      ...['.params[0].name', '.params[0].type', '.returns'].map(
        (k) => `${M}[0]${k}`,
      ),
      ...['.emits', '.emits[0]'].map((k) => `${M}[0]${k}`),
      ...['', '.from[0]', '.to'].map((k) => `${M}[2].transition${k}`),
      `${M}[2].invariants[0].id`,
      ...['', '.name', '.description', '.fields', '.fields[0]'].map(
        (k) => `valueObjects[0]${k}`,
      ),
      ...['.fields[0].name', '.fields[0].type'].map(
        (k) => `valueObjects[0]${k}`,
      ),
      ...['', '.name', '.entity', '.description', '.payload'].map(
        (k) => `events[0]${k}`,
      ),
      ...['.payload[0]', '.payload[0].name'].map((k) => `events[0]${k}`),
    ];
    for (const path of present)
      expect([path, at(path)]).toEqual([path, expect.any(Object)]);
    for (const path of [
      `${M}[1].static`,
      `${M}[1].returns`,
      'entities',
      'ports',
    ]) {
      expect(at(path)).toBeUndefined();
    }
  });

  test('the key set is exact, with a rule inside a method body', () => {
    const rule = (p: string) =>
      [
        '',
        '.id',
        '.text',
        '.examples[0]',
        ...['given', 'when', 'then'].map((k) => `.examples[0].${k}`),
      ].map((k) => p + k);
    const sub = (p: string, ks: string[]) => ks.map((k) => p + k);
    const source = `module shop
value Money "An amount." {
  amount: number
}
entity Product "A product." {
  states draft | published
  rule r "t"
    ${EX}
  static create(id: string): Product "d" {
    emits ProductCreated, Other
  }
  publish() "p" {
    draft | published -> draft
    rule q "t"
      ${EX}
  }
}
event ProductCreated of Product "e" {
  productId: string
}
`;
    const E = 'entities[0]';
    const expected = [
      'module',
      ...sub('valueObjects[0]', [
        '',
        '.name',
        '.description',
        '.fields',
        '.fields[0]',
        '.fields[0].name',
        '.fields[0].type',
      ]),
      ...sub(E, [
        '',
        '.name',
        '.description',
        '.states',
        '.states[0]',
        '.states[1]',
      ]),
      ...rule(`${E}.invariants[0]`),
      ...sub(`${E}.methods[0]`, [
        '',
        '.name',
        '.description',
        '.static',
        '.params',
        '.params[0]',
        '.params[0].name',
        '.params[0].type',
        '.returns',
        '.emits',
        '.emits[0]',
        '.emits[1]',
      ]),
      ...sub(`${E}.methods[1]`, [
        '',
        '.name',
        '.description',
        '.params',
        '.transition',
        '.transition.from[0]',
        '.transition.from[1]',
        '.transition.to',
      ]),
      ...rule(`${E}.methods[1].invariants[0]`),
      ...sub('events[0]', [
        '',
        '.name',
        '.entity',
        '.description',
        '.payload',
        '.payload[0]',
        '.payload[0].name',
        '.payload[0].type',
      ]),
    ];
    expect([...parsed(source).positions.keys()].sort()).toEqual(
      expected.sort(),
    );
  });
});

const PT_WORDS: [string, string][] = [
  ['module', 'módulo'],
  ['entity', 'entidade'],
  ['states', 'estados'],
  ['static', 'estático'],
  ['emits', 'emite'],
  ['event', 'evento'],
  [' of ', ' de '],
  ['port ', 'porta '],
  ['usecase', 'caso-de-uso'],
  ['when', 'quando'],
  ['unless', 'exceto'],
  ['input', 'entrada'],
  ['output', 'saída'],
  ['uses', 'usa'],
  ['needs', 'precisa'],
];
// Only the fixed words change, never the quoted texts: every use sits at a line start or around ` of `.
const SHOP_PT = PT_WORDS.reduce(
  (text, [en, pt]) => text.replaceAll(en, pt),
  SHOP,
);
const SHOP_PORT = {
  name: 'ProductRepository',
  root: 'Product',
  description: 'Stores products.',
  methods: [
    {
      name: 'save',
      description: 'Saves a product.',
      params: [field('product', 'Product')],
      returns: 'void',
    },
    {
      name: 'findById',
      description: 'Finds a product by id.',
      params: [field('id', 'string')],
      returns: 'Product',
    },
  ],
};
const SHOP_USECASE = {
  name: 'create_product',
  description: 'Creates a product.',
  whenToUse: 'When a new product arrives.',
  whenNotToUse: 'For a product that already exists.',
  input: [field('product_id', 'string'), field('note?', 'string')],
  output: [field('product_id', 'string')],
  uses: ['method:Product.create'],
  emits: ['ProductCreated'],
  ports: ['ProductRepository'],
};
// A use case at line 2; `body` starts on line 3, column 1.
const uc = (body: string) => `module m\nusecase U "d" {\n${body}\n}`;
const WHEN = 'when "w"';

describe('parseLang: port and usecase', () => {
  test('the Delta of the first Appendix text, in English and in Portuguese', () => {
    for (const source of [SHOP, SHOP_PT]) {
      const d = deltaOf(source);
      expect(d.ports).toEqual([SHOP_PORT]);
      expect(d.useCases).toEqual([SHOP_USECASE]);
    }
  });

  test('SHOP_PT keeps no English fixed word outside the quoted texts', () => {
    const outsideQuotes = SHOP_PT.replace(/"[^"]*"/g, '""');
    for (const [en] of PT_WORDS) {
      expect(outsideQuotes).not.toMatch(new RegExp(`\\b${en.trim()}\\b`));
    }
  });

  test('a use case with only when has empty lists and no optional keys', () => {
    const u = deltaOf(uc(WHEN)).useCases[0];
    expect(u).toEqual({
      name: 'U',
      description: 'd',
      whenToUse: 'w',
      input: [],
      output: [],
      uses: [],
      emits: [],
    });
    expect('whenNotToUse' in u).toBe(false);
    expect('ports' in u).toBe(false);
  });

  test('the parts come in any order', () => {
    const body = [
      'when "w"',
      'unless "x"',
      'input { a: T }',
      'output { b: T }',
      'uses A.b',
      'emits X',
      'needs P',
    ];
    const expected = deltaOf(uc(body.join('\n'))).useCases;
    expect(deltaOf(uc([...body].reverse().join('\n'))).useCases).toEqual(
      expected,
    );
  });

  test('a signature without a type returns void; a port without signatures has no methods', () => {
    const p = deltaOf(
      'module m\nport P of E "d" {\nf() "x"\n}\nport Q of E "d" {\n}',
    ).ports;
    expect(p[0].methods[0].returns).toBe('void');
    expect(p[1].methods).toEqual([]);
  });

  test('several references in uses, emits and needs', () => {
    const u = deltaOf(uc('when "w"\nuses A.b, C.d\nemits X, Y\nneeds P, Q'))
      .useCases[0];
    expect(u.uses).toEqual(['method:A.b', 'method:C.d']);
    expect(u.emits).toEqual(['X', 'Y']);
    expect(u.ports).toEqual(['P', 'Q']);
  });

  test('words that are keywords stay valid as names', () => {
    const d = deltaOf(
      'module m\nentity E "d" {\nuses() "x"\nneeds() "y"\n}\nvalue V "d" {\ninput: string\n}\nusecase when "d" {\nwhen "w"\n}',
    );
    expect(d.entities[0].methods.map((m: any) => m.name)).toEqual([
      'uses',
      'needs',
    ]);
    expect(d.valueObjects[0].fields).toEqual([field('input', 'string')]);
    expect(d.useCases[0].name).toBe('when');
  });

  test.each([
    ['when', uc('when "a"\nwhen "b"'), 4],
    ['unless', uc('when "a"\nunless "a"\nunless "b"'), 5],
    ['input', uc('input {}\ninput {}'), 4],
    ['output', uc('output {}\noutput {}'), 4],
    ['uses', uc('uses A.b\nuses C.d'), 4],
    ['emits', uc('emits A\nemits B'), 4],
    ['needs', uc('needs A\nneeds B'), 4],
  ])('%s twice is reported at the second one', (word, source, line) => {
    expect(errorOf(source)).toEqual({
      code: 'lang.syntax',
      message: `${word} is declared twice`,
      line,
      column: 1,
    });
  });

  const P = (body: string) => `module m\nport P of E "d" {\n${body}\n}`;
  test.each([
    ['module m port', 'expected a name, found the end of the file', 1, 14],
    ['module m port P x', 'expected of, found "x"', 1, 17],
    ['module m port P of "d"', 'expected a name, found a text', 1, 20],
    [
      'module m port P of E x',
      'expected a text in double quotes, found "x"',
      1,
      22,
    ],
    ['module m port P of E "d" x', 'expected "{", found "x"', 1, 26],
    [P('foo'), 'expected a method or "}", found "foo"', 3, 1],
    [P('static f() "x"'), 'expected a method or "}", found "static"', 3, 1],
    [P('f() "x" {'), 'expected a method or "}", found "{"', 3, 9],
    [P('f() x'), 'expected ":" or a text in double quotes, found "x"', 3, 5],
    [P('f(): T x'), 'expected a text in double quotes, found "x"', 3, 8],
    ['module m usecase', 'expected a name, found the end of the file', 1, 17],
    [
      'module m usecase U x',
      'expected a text in double quotes, found "x"',
      1,
      20,
    ],
    ['module m usecase U "d" x', 'expected "{", found "x"', 1, 24],
    [
      uc('foo'),
      'expected when, unless, input, output, uses, emits or needs, found "foo"',
      3,
      1,
    ],
    [uc('when x'), 'expected a text in double quotes, found "x"', 3, 6],
    [
      uc('when "w"\nunless x'),
      'expected a text in double quotes, found "x"',
      4,
      8,
    ],
    [uc('when "w"\ninput x'), 'expected "{", found "x"', 4, 7],
    [uc('when "w"\noutput x'), 'expected "{", found "x"', 4, 8],
    [uc('uses'), 'expected a name, found "}"', 4, 1],
    [uc('uses A'), 'expected ".", found "}"', 4, 1],
    [uc('uses A.'), 'expected a name, found "}"', 4, 1],
    [uc('uses A.b,'), 'expected a name, found "}"', 4, 1],
    [uc('emits'), 'expected a name, found "}"', 4, 1],
    [uc('needs'), 'expected a name, found "}"', 4, 1],
    [uc('needs A,'), 'expected a name, found "}"', 4, 1],
    [uc('unless "x"'), 'expected when, found "}"', 4, 1],
    [
      'module m usecase U "d" {',
      'expected when, unless, input, output, uses, emits or needs, found the end of the file',
      1,
      25,
    ],
  ])('%j reports %s at %i:%i', (source, message, line, column) => {
    expect(errorOf(source)).toEqual({
      code: 'lang.syntax',
      message,
      line,
      column,
    });
  });

  test('positions of the port and the use case', () => {
    const { positions } = parsed(SHOP);
    const at = (path: string) => positions.get(path);
    expect(at('ports[0]')).toEqual({ line: 19, column: 1 });
    expect(at('ports[0].root')).toEqual({ line: 19, column: 27 });
    expect(at('ports[0].methods[0].name')).toEqual({ line: 20, column: 3 });
    expect(at('useCases[0]')).toEqual({ line: 24, column: 1 });
    expect(at('useCases[0].whenToUse')).toEqual({ line: 25, column: 8 });
    expect(at('useCases[0].input[0].type')).toEqual({ line: 28, column: 17 });
    expect(at('useCases[0].uses[0]')).toEqual({ line: 34, column: 8 });
    expect(at('useCases[0].emits[0]')).toEqual({ line: 35, column: 9 });
    expect(at('useCases[0].ports[0]')).toEqual({ line: 36, column: 9 });
  });
});

const NEW_PT_WORDS: [string, string][] = [
  ['contains', 'contém'],
  ['references', 'referencia'],
  ['value', 'valor'],
  ['operator', 'operador'],
  ['instructions', 'instruções'],
  ['can', 'pode'],
  ['approval', 'aprovação'],
];
// Fixed words change only outside the quoted texts.
const SHOP_OPERATOR_PT = SHOP_OPERATOR.split(/("[^"]*")/)
  .map((part, i) =>
    i % 2
      ? part
      : [...PT_WORDS, ...NEW_PT_WORDS].reduce(
          (text, [en, pt]) =>
            NEW_PT_WORDS.some(([w]) => w === en)
              ? text.replace(new RegExp(`^(\\s*)${en}\\b`, 'gm'), `$1${pt}`)
              : text.replaceAll(en, pt),
          part,
        ),
  )
  .join('');
const SHOP_EXTRAS = {
  relations: [
    { contains: ['Price', 'Variant'], references: ['Supplier'] },
    { contains: [], references: [] },
    { contains: [], references: [] },
  ],
  operators: [
    {
      name: 'shop-operator',
      description: 'Operates the shop.',
      instructions: 'Create products when asked.',
      useCases: ['create_product'],
      requiresApproval: ['create_product'],
    },
  ],
  fieldRules: new Map(),
  data: new Map(),
};
// An operator at line 2; `body` starts on line 3, column 1.
const op = (body: string) => `module m\noperator O "d" {\n${body}\n}`;
const INS = 'instructions "i"\ncan a';

describe('parseLang: relations and operator', () => {
  test('the extras of the second Appendix text, in English and Portuguese', () => {
    for (const source of [SHOP_OPERATOR, SHOP_OPERATOR_PT]) {
      const r = parsed(source);
      expect(r.extras).toEqual(SHOP_EXTRAS);
      expect(validateDelta(r.delta).ok).toBe(true);
    }
    expect(SHOP_OPERATOR_PT).toContain('operador shop-operator');
    expect(SHOP_OPERATOR_PT).toContain('contém Price');
  });

  test('without relations or operators the extras are empty per entity', () => {
    expect(parsed(ent('')).extras).toEqual({
      relations: [{ contains: [], references: [] }],
      operators: [],
      fieldRules: new Map(),
      data: new Map(),
    });
  });

  test('an operator without approval requires none', () => {
    expect(parsed(op(INS)).extras.operators[0].requiresApproval).toEqual([]);
  });

  test('methods named contains and references stay methods', () => {
    const d = deltaOf(ent('contains() "x"\nreferences() "y"'));
    expect(d.entities[0].methods.map((m: any) => m.name)).toEqual([
      'contains',
      'references',
    ]);
  });

  test.each([
    ['contains', ent('contains A\ncontains B'), 4],
    ['references', ent('references A\nreferences B'), 4],
    ['instructions', op('instructions "a"\ninstructions "b"'), 4],
    ['can', op('can a\ncan b'), 4],
    ['approval', op('approval a\napproval b'), 4],
  ])('%s twice is reported at the second one', (word, source, line) => {
    expect(errorOf(source)).toEqual({
      code: 'lang.syntax',
      message: `${word} is declared twice`,
      line,
      column: 1,
    });
  });

  test.each([
    [ent('contains'), 'expected a name, found "}"', 4, 1],
    [ent('contains A,'), 'expected a name, found "}"', 4, 1],
    [ent('references'), 'expected a name, found "}"', 4, 1],
    [ent('references A,'), 'expected a name, found "}"', 4, 1],
    ['module m operator', 'expected a name, found the end of the file', 1, 18],
    [
      'module m operator O',
      'expected a text in double quotes, found the end of the file',
      1,
      20,
    ],
    [op('instructions'), 'expected a text in double quotes, found "}"', 4, 1],
    [
      'module m operator O "d"',
      'expected "{", found the end of the file',
      1,
      24,
    ],
    [op('can'), 'expected a name, found "}"', 4, 1],
    [op('can a,'), 'expected a name, found "}"', 4, 1],
    [op('approval'), 'expected a name, found "}"', 4, 1],
    [op('approval a,'), 'expected a name, found "}"', 4, 1],
    [op('x'), 'expected instructions, can or approval, found "x"', 3, 1],
    [op('can a'), 'expected instructions, found "}"', 4, 1],
    [op('instructions "i"'), 'expected can, found "}"', 4, 1],
    [op('approval a'), 'expected instructions, found "}"', 4, 1],
  ])('%j reports %s at %i:%i', (source, message, line, column) => {
    expect(errorOf(source)).toEqual({
      code: 'lang.syntax',
      message,
      line,
      column,
    });
  });

  test('positions of the relations and the operator', () => {
    const { positions } = parsed(SHOP_OPERATOR);
    const at = (path: string) => positions.get(path);
    expect(at('entities[0].contains')).toEqual({ line: 5, column: 3 });
    expect(at('entities[0].contains[1]')).toEqual({ line: 5, column: 19 });
    expect(at('entities[0].references[0]')).toEqual({ line: 6, column: 14 });
    expect(at('operators[0]')).toEqual({ line: 51, column: 1 });
    expect(at('operators[0].name')).toEqual({ line: 51, column: 10 });
    expect(at('operators[0].description')).toEqual({ line: 51, column: 24 });
    expect(at('operators[0].instructions')).toEqual({ line: 52, column: 16 });
    expect(at('operators[0].useCases')).toEqual({ line: 53, column: 3 });
    expect(at('operators[0].useCases[0]')).toEqual({ line: 53, column: 7 });
    expect(at('operators[0].requiresApproval[0]')).toEqual({
      line: 54,
      column: 12,
    });
  });
});

describe('parseLang: friendly types', () => {
  const fieldType = (type: string) =>
    deltaOf(`module m\nvalue V "d" {\n  f: ${type}\n}`).valueObjects[0]
      .fields[0].type;

  test('the five examples', () => {
    expect(fieldType('list of text')).toBe('string[]');
    expect(fieldType('lista de lista de OrderItem')).toBe('OrderItem[][]');
    expect(fieldType('list of number[]')).toBe('number[][]');
    expect(fieldType('string')).toBe('string');
    expect(fieldType('Texto')).toBe('Texto');
  });

  test('every type word, in both languages', () => {
    for (const [type, words] of Object.entries(TYPE_WORDS)) {
      for (const w of words) {
        expect(fieldType(w)).toBe(type);
        const d = deltaOf(`module m\nentity E "d" {\n  m(p: ${w}): ${w} "d"\n}`)
          .entities[0].methods[0];
        expect(d.params[0].type).toBe(type);
        expect(d.returns).toBe(type);
      }
    }
  });

  test('the first spelling of each row is the one the spec prints', () => {
    for (const [type, words] of Object.entries(TYPE_WORDS)) {
      expect(words[0]).toBe(
        PRIMITIVE_NAMES[type as keyof typeof PRIMITIVE_NAMES],
      );
    }
  });

  test('no type word is in two rows', () => {
    const all = Object.values(TYPE_WORDS).flat();
    expect(new Set(all).size).toBe(all.length);
  });

  test('100,000 nested list of do not overflow the stack', () => {
    const type = fieldType('list of '.repeat(100_000) + 'text');
    expect(type).toBe('string' + '[]'.repeat(100_000));
  });

  test('list of without a name', () => {
    expect(errorOf('module m\nvalue V "d" {\n  f: list of }')).toMatchObject({
      message: 'expected a name, found "}"',
    });
  });

  test('the position of a list type is the word list', () => {
    const { positions } = parsed(
      'module m\nvalue V "d" {\n  f: list of text\n}',
    );
    expect(positions.get('valueObjects[0].fields[0].type')).toEqual({
      line: 3,
      column: 6,
    });
  });

  test('fields called list and text stay valid', () => {
    const fields = deltaOf(
      'module m\nvalue V "d" {\n  list: text\n  text: list of list\n}',
    ).valueObjects[0].fields;
    expect(fields).toMatchObject([
      { name: 'list', type: 'string' },
      { name: 'text', type: 'list[]' },
    ]);
  });

  test('R7: a name with combining marks is one name', () => {
    const states = deltaOf(ent('states e\u0323\u0301gbe\u0323\u0301 | x'))
      .entities[0].states;
    expect(states).toHaveLength(2);
    expect(errorOf(ent('states \u0301x'))).toMatchObject({
      message: 'unknown character "\u0301"',
    });
  });
});

// A use case at line 2 with the field on line 5.
const ucWith = (field: string) =>
  `module m\nusecase c_o "d" {\n  when "w"\n  input {\n    ${field}\n  }\n}`;
const rulesOf = (field: string) =>
  parsed(ucWith(field)).extras.fieldRules.get('usecase:c_o/input/f');

describe('parseLang: field constraints', () => {
  test.each<[string, FieldRules]>([
    ['f: string min 1 "Id"', { min: 1, description: 'Id' }],
    [
      'f: number integer min 1 "Quantidade"',
      { integer: true, min: 1, description: 'Quantidade' },
    ],
    ['f: number min 0 "Preço"', { min: 0, description: 'Preço' }],
    ['f: Item[] min 1 "Itens"', { min: 1, description: 'Itens' }],
    [
      'f: string values "pending" "Situação"',
      { values: ['pending'], description: 'Situação' },
    ],
    [
      'f: string values "pending" | "confirmed"',
      { values: ['pending', 'confirmed'] },
    ],
    ['f?: string "d"', { description: 'd' }],
  ])('%s', (field, rules) => {
    expect(rulesOf(field)).toEqual(rules);
  });

  test('Portuguese words give the same rules', () => {
    expect(rulesOf('f: número inteiro mín 1 "Q"')).toEqual({
      integer: true,
      min: 1,
      description: 'Q',
    });
    expect(rulesOf('f: texto valores "a" | "b"')).toEqual({
      values: ['a', 'b'],
    });
  });

  test('a field without constraints has no entry', () => {
    expect(parsed(ucWith('f: string')).extras.fieldRules.size).toBe(0);
  });

  test('keys follow the owner: output, event payload, value object', () => {
    const src = `module m
value Money "v" {
  amount: number min 0
}
event Ev of E "d" {
  q: number integer
}
usecase c_o "d" {
  when "w"
  output {
    s: string min 2
  }
}`;
    expect([...parsed(src).extras.fieldRules.keys()].sort()).toEqual([
      'event:Ev/payload/q',
      'usecase:c_o/output/s',
      'valueobject:Money/fields/amount',
    ]);
  });

  test('fields named like the words still parse', () => {
    const src = ucWith(
      'min: number\n    integer?: number\n    values: string min 1',
    );
    expect(
      parsed(src).extras.fieldRules.get('usecase:c_o/input/values'),
    ).toEqual({ min: 1 });
  });

  test('the fixed order: min before integer is a syntax error', () => {
    const r = parseLang(ucWith('f: number min 1 integer'));
    expect(r.ok).toBe(false);
  });

  test('min 1.5 is an error', () => {
    expect(parseLang(ucWith('f: number min 1.5')).ok).toBe(false);
  });

  test('min needs a number', () => {
    const e = errorOf(ucWith('f: number min "x"'));
    expect(e.message).toBe('expected a number, found a text');
  });

  test('method parameters take no constraints', () => {
    expect(parseLang(ent('m(a: number min 1) "d"')).ok).toBe(false);
  });
});

describe('parseLang: names in messages', () => {
  test('a no-break space shows as U+00A0', () => {
    expect(errorOf('module shop\n')).toMatchObject({
      code: 'lang.syntax',
      message: 'unknown character "U+00A0"',
      line: 1,
      column: 7,
    });
  });

  test('a token of 100000 characters is cut at 80', () => {
    const e = errorOf(`module m\n\n${'x'.repeat(100000)}\n`);
    expect(e.message.length).toBeLessThan(200);
    expect(e.message.endsWith('..."')).toBe(true);
  });
});

describe('parseLang: the data of an entity', () => {
  test('goes to the extras, with its rules, and not to the Delta', () => {
    for (const source of [
      'data { total: number min 0 "Sum"\n note?: text }',
      'dados { total: número mín 0 "Sum"\n note?: texto }',
    ]) {
      const r = parsed(ent(source));
      expect([...r.extras.data]).toEqual([
        [
          'E',
          [
            { name: 'total', type: 'number' },
            { name: 'note?', type: 'string' },
          ],
        ],
      ]);
      expect(r.extras.fieldRules.get('entity:E/data/total')).toEqual({
        min: 0,
        description: 'Sum',
      });
      expect(JSON.stringify(r.delta)).not.toContain('total');
    }
  });

  test('a method named data is a method', () => {
    const r = parsed(ent('data() "Reads."'));
    expect(r.extras.data.size).toBe(0);
    expect(r.delta).toMatchObject({
      entities: [{ methods: [{ name: 'data' }] }],
    });
  });

  test('is declared once', () => {
    const r = parseLang(ent('data { } data { }'));
    expect(r.ok ? '' : r.errors[0]!.message).toBe('data is declared twice');
  });
});
