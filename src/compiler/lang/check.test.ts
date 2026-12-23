import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { constraintProblem } from './constraints';
import {
  appendFragment,
  checkLang,
  checkProposal,
  parseProposal,
  proposalMessage,
} from './check';
import { baseIR } from '../delta/additions-fixture';
import { INSTANCE_MEMBERS } from '../delta/names';
import { positionOf } from './parse';
import { SHOP, SHOP_MONEY, SHOP_OPERATOR } from './__fixtures__/shop';

const ordersSource = readFileSync(
  join(import.meta.dir, '../../../examples/orders/orders.agentic'),
  'utf8',
);

const errorsOf = (source: string) => {
  const r = checkLang(source);
  if (r.ok) throw new Error('expected errors');
  return r.errors;
};

const SM = `module m
entity Order "d" {
  states pending | done
  go() "d" {
    pending -> nowhere
  }
}`;

describe('checkLang', () => {
  test('the orders example is valid', () => {
    expect(checkLang(ordersSource).ok).toBe(true);
  });

  test('a valid file returns the IR built with the given file', () => {
    const r = checkLang(ordersSource, {
      file: 'examples/orders/orders.agentic',
    });
    if (!r.ok) throw new Error('expected ok');
    expect(r.ir.entities[0]!.id).toBe('entity:Order');
    expect(r.ir.modules[0]!.path).toBe('examples/orders');
  });

  test('a transition to an unknown state points at the state', () => {
    expect(errorsOf(SM)).toEqual([
      expect.objectContaining({
        code: 'delta.reference-unknown',
        line: 5,
        column: 16,
      }),
    ]);
  });

  test('an event of an undeclared entity points at the entity name', () => {
    const src = `module m\nevent Done of Ghost "d" {\n  a: string\n}`;
    const [e] = errorsOf(src);
    expect(e).toMatchObject({ line: 2, column: 15 });
    expect(e?.code).toBe('delta.reference-unknown');
  });

  test('an accented entity name is invalid, an accented state is fine', () => {
    const [e] = errorsOf(`module m\nentity Pedído "d" {\n}`);
    expect(e).toMatchObject({
      code: 'delta.invalid-identifier',
      line: 2,
      column: 8,
    });
    expect(
      checkLang(`module m\nentity Order "d" {\n  states pendênte | done\n}`).ok,
    ).toBe(true);
  });

  test('errors are ordered by line, not by the Delta path order', () => {
    // The Delta lists the entity error (line 8) before the event error (line 2).
    const src = `module m
event Done of Ghost "d" {
  a: string
}
entity Order "d" {
  states a | b
  go() "d" {
    a -> x
  }
}`;
    expect(errorsOf(src).map((e) => e.line)).toEqual([2, 8]);
  });

  test('errors on one line are ordered by column', () => {
    // The Delta lists the method error (column 36) before the name error (column 8).
    const src = `module m
entity order "d" { states a  go(p: Nope) "d" { a -> a } }`;
    expect(errorsOf(src).map((e) => [e.code, e.line, e.column])).toEqual([
      ['delta.invalid-identifier', 2, 8],
      ['delta.reference-unknown', 2, 36],
    ]);
  });

  test('a use case without emits that uses two emitting methods gets one error per event, on the usecase word', () => {
    const src = `module m
entity Order "d" {
  a() "d" {
    emits EvA
  }
  b() "d" {
    emits EvB
  }
}
event EvA of Order "d" {
  x: string
}
event EvB of Order "d" {
  x: string
}
usecase do_both "d" {
  when "w"
  uses Order.a, Order.b
}`;
    const errors = errorsOf(src);
    expect(errors.map((e) => [e.line, e.column])).toEqual([
      [16, 1],
      [16, 1],
    ]);
    expect(errors[0]!.message).toBe(
      '"Order.a" emits "EvA", so this use case must list "EvA" in emits',
    );
    expect(errors[1]!.message).toContain('"Order.b" emits');
  });

  test('a syntax error passes through', () => {
    expect(errorsOf('module')[0]?.code).toBe('lang.syntax');
  });
});

describe('positionOf', () => {
  const positions = new Map([
    ['entities[0]', { line: 2, column: 1 }],
    ['entities[0].methods[1]', { line: 4, column: 3 }],
    ['entities[0].methods[1].name', { line: 4, column: 3 }],
    ['events[0]', { line: 9, column: 1 }],
  ]);

  test('an exact path', () => {
    expect(positionOf(positions, 'events[0]')).toEqual({ line: 9, column: 1 });
  });

  test('falls back to the parent after an [n]', () => {
    expect(positionOf(positions, 'entities[0].methods[1].params[3]')).toEqual({
      line: 4,
      column: 3,
    });
  });

  test('falls back to the parent after a .key', () => {
    expect(positionOf(positions, 'entities[0].zzz')).toEqual({
      line: 2,
      column: 1,
    });
  });

  test('falls back across several segments', () => {
    expect(
      positionOf(positions, 'entities[0].methods[1].params[3].type'),
    ).toEqual({
      line: 4,
      column: 3,
    });
  });

  test('a path with no parent is 1:1', () => {
    expect(positionOf(positions, 'ports')).toEqual({ line: 1, column: 1 });
    expect(positionOf(positions, '')).toEqual({ line: 1, column: 1 });
  });
});

const BASE = `module m
entity A "a." {
  go() "g."
}
usecase u "x" {
  when "w"
  uses A.go
}
`;

const codes = (source: string) => errorsOf(source).map((e) => e.code);

describe('checkLang extras', () => {
  test('contains an unknown name points at the name', () => {
    const src = `module m\nentity A "a." {\n  contains Ghost\n}`;
    expect(errorsOf(src)).toEqual([
      {
        code: 'delta.reference-unknown',
        message: '"Ghost" is not an entity or value declared in this file',
        line: 3,
        column: 12,
      },
    ]);
  });

  test('references an unknown name is unknown too', () => {
    const src = `module m\nentity A "a." {\n  references Ghost\n}`;
    expect(errorsOf(src)[0]).toMatchObject({
      code: 'delta.reference-unknown',
      line: 3,
      column: 14,
    });
  });

  test('can an undeclared use case points at the name', () => {
    const src = `${BASE}operator op "x" {\n  instructions "i"\n  can ghost_case\n}`;
    expect(errorsOf(src)).toEqual([
      {
        code: 'delta.reference-unknown',
        message: 'use case "ghost_case" is not declared in this file',
        line: 11,
        column: 7,
      },
    ]);
  });

  test('a repeated contains name is a collision at the second one', () => {
    const src = `module m\nentity B "b." {\n}\nentity A "a." {\n  contains B, B\n}`;
    expect(errorsOf(src)).toEqual([
      {
        code: 'delta.name-collision',
        message: '"B" is listed twice',
        line: 5,
        column: 15,
      },
    ]);
  });

  test('a repeated can name is a collision at the second one', () => {
    const src = `${BASE}operator op "x" {\n  instructions "i"\n  can u, u\n}`;
    expect(errorsOf(src)).toEqual([
      {
        code: 'delta.name-collision',
        message: '"u" is listed twice',
        line: 11,
        column: 10,
      },
    ]);
  });

  test('a repeated approval name is a collision', () => {
    const src = `${BASE}operator op "x" {\n  instructions "i"\n  can u\n  approval u, u\n}`;
    expect(codes(src)).toEqual(['delta.name-collision']);
  });

  test('a repeated references name is a collision', () => {
    const src = `module m\nentity B "b." {\n}\nentity A "a." {\n  references B, B\n}`;
    expect(codes(src)).toEqual(['delta.name-collision']);
  });

  test('extras errors wait for a valid Delta', () => {
    const src = `module m\nentity A "a." {\n  states s\n  contains Ghost\n  go() "g." {\n    s -> nowhere\n  }\n}`;
    expect(errorsOf(src).map((e) => [e.line, e.code])).toEqual([
      [6, 'delta.reference-unknown'],
    ]);
    const valid = src.replace('s -> nowhere', 's -> s');
    expect(errorsOf(valid).map((e) => [e.line, e.code])).toEqual([
      [4, 'delta.reference-unknown'],
    ]);
  });
});

describe('checkLang IR rules', () => {
  const op = (head: string, body = 'can u') =>
    `${BASE}operator ${head} {\n  instructions "i"\n  ${body}\n}`;
  const at = (src: string) => {
    const [e] = errorsOf(src);
    return [e?.code, e?.message, e?.line, e?.column];
  };

  test('approval outside can', () => {
    const src = `${BASE}usecase v "x" {\n  when "w"\n  uses A.go\n}\noperator op "x" {\n  instructions "i"\n  can u\n  approval v\n}`;
    expect(at(src)).toEqual([
      'validate.operator-approval-unknown',
      'approval lists "v", which is not in the can list of this operator',
      13,
      1,
    ]);
  });

  test('a one-line file with 800k positions reports instead of throwing', () => {
    // 700k still passes with Math.min(...columns); 800k overflows the call stack.
    const names = Array.from({ length: 800_000 }, (_, i) => `x${i}`).join(', ');
    const r = checkLang(
      `module m usecase u "x" { when "w" } operator op "x" { instructions "i" can u approval ${names} }`,
    );
    // No throw (stack safety); the 800k names overflow the 200 cap, one error.
    expect(!r.ok && r.errors.map((e) => [e.code, e.message])).toEqual([
      [
        'delta.schema-invalid',
        'too many items in the "approval" list: the limit is 200',
      ],
    ]);
  }, 30_000);

  test('operator name format', () => {
    expect(at(op('Order_Operator "x"'))).toEqual([
      'validate.operator-name-format',
      '"Order_Operator" cannot name this operator: use unaccented lowercase letters and digits, with a single hyphen between words, at most 64 characters (for example: order-operator)',
      9,
      1,
    ]);
  });

  test('empty instructions', () => {
    const src = `${BASE}operator op "x" {\n  instructions ""\n  can u\n}`;
    expect(at(src)).toEqual([
      'validate.required-empty',
      'the instructions of operator "op" cannot be empty',
      9,
      1,
    ]);
  });

  test('duplicate operator points at the second', () => {
    const src = `${op('op "x"')}\n${op('op "x"').slice(BASE.length)}`;
    expect(at(src)).toEqual([
      'validate.duplicate-id',
      'operator "op" is declared twice in this file',
      13,
      1,
    ]);
  });

  test('references a value object', () => {
    const src = `module m\nvalue Money "x" {\n  a: number\n}\nentity O "o." {\n  references Money\n}`;
    expect(at(src)).toEqual([
      'validate.references-value-object',
      '"O" references "Money", which is a value: references accepts only entities (for a value, use contains)',
      5,
      1,
    ]);
  });

  test('two owners point at the first owner by id', () => {
    const src = `module m\nentity B "b." {\n  contains C\n}\nentity A "a." {\n  contains C\n}\nentity C "c." {\n}`;
    expect(at(src)).toEqual([
      'validate.contains-multiple-owners',
      '"C" is contained by more than one entity (A, B): only one entity can contain it',
      5,
      1,
    ]);
  });

  test('a contains cycle points at the entity that closes it', () => {
    const src = `module m\nentity A "a." {\n  contains B\n}\nentity B "b." {\n  contains A\n}`;
    expect(at(src)).toEqual([
      'validate.contains-cycle',
      '"B" is part of a contains loop: an entity cannot contain itself, directly or through other entities',
      5,
      1,
    ]);
  });

  test('a port of a contained entity points at port', () => {
    const src = `module m\nentity A "a." {\n  contains B\n}\nentity B "b." {\n}\nport Repo of B "x" {\n}`;
    expect(at(src)).toEqual([
      'validate.port-root-not-aggregate',
      'port "Repo" is of "B", which another entity contains: a port can only be of an entity that no other entity contains',
      7,
      1,
    ]);
  });

  test('empty description, empty instructions and approval outside can: three errors, one position', () => {
    const src = `${BASE}usecase v "x" {\n  when "w"\n  uses A.go\n}\noperator op "" {\n  instructions ""\n  can u\n  approval v\n}`;
    const errors = errorsOf(src);
    expect(errors.map((e) => e.code)).toEqual([
      'validate.required-empty',
      'validate.required-empty',
      'validate.operator-approval-unknown',
    ]);
    expect(new Set(errors.map((e) => `${e.line}:${e.column}`)).size).toBe(1);
  });

  test('an error of step 2 stops step 3', () => {
    const src = `${BASE}operator op "x" {\n  instructions "i"\n  can u\n  approval ghost\n}\nentity Z "z." {\n  contains Ghost\n}`;
    expect(codes(src)).toEqual(['delta.reference-unknown']);
  });

  test.each([
    ['orders.agentic', ordersSource],
    ['Appendix B, port and use case', SHOP],
    ['Appendix B, relations and operator', SHOP_OPERATOR],
  ])('%s passes without error', (_name, source) => {
    expect(checkLang(source)).toMatchObject({ ok: true });
  });
});

// Appendix C of the plan: each row, from the text that triggers it, in both languages.
const EVENT = 'event Made of Order "Made." { id: string }';
const entity = (inside = '', create = 'create() "Creates." { emits Made }') =>
  `entity Order "An order." {\n  states pending | done\n  ${create}\n  ${inside}\n}\n${EVENT}`;
const UC_U = 'usecase u "x" { when "w" }';
const UC_V = 'usecase v "x" { when "w" }';
const PASCAL_EN = (word: string, what: string) =>
  `${word} cannot name this ${what}: start with a capital letter, use only unaccented letters and digits, and avoid words the programming language already uses, such as Date or Map (for example: Order, OrderItem)`;
const PASCAL_PT = (word: string, what: string) =>
  `${word} não pode ser o nome ${what}: comece com letra maiúscula, use só letras sem acento e dígitos, e evite palavras que a linguagem de programação já usa, como Date ou Map (por exemplo: Order, OrderItem)`;
const MEMBER = [...INSTANCE_MEMBERS][0]!;

type Row = {
  id: string;
  // The file, given the module word (`module` or `módulo`).
  source: (kw: string) => string;
  en: string;
  pt: string;
};
const withModule =
  (body: string) =>
  (kw: string): string =>
    `${kw} m\n${body}`;
const row = (id: string, body: string, en: string, pt: string): Row => ({
  id,
  source: withModule(body),
  en,
  pt,
});

const ROWS: Row[] = [
  {
    id: 'C1',
    source: (kw) => `${kw} m @`,
    en: 'unknown character "@"',
    pt: 'caractere desconhecido "@"',
  },
  row(
    'C2',
    'entity A "x',
    'text is not closed on the same line',
    'o texto não foi fechado na mesma linha',
  ),
  row(
    'C3',
    'entity A "a\\q" { }',
    'unknown escape "\\q"',
    'escape desconhecido "\\q"',
  ),
  {
    id: 'C4',
    source: (kw) => `${kw} m x`,
    en: 'expected entity, value, event, port, usecase or operator, found "x"',
    pt: 'esperava entidade, valor, evento, porta, caso-de-uso ou operador, encontrou "x"',
  },
  row(
    'C5',
    'entity A "x" {\n  states a\n  states a\n}',
    'states is declared twice',
    '"estados" aparece duas vezes',
  ),
  {
    id: 'C6',
    source: (kw) => `${kw} Orders`,
    en: '"Orders" cannot name the module: use unaccented lowercase letters and digits, with a single hyphen between words (for example: orders, customer-care)',
    pt: '"Orders" não pode ser o nome do módulo: use letras minúsculas sem acento e dígitos, com um hífen entre as palavras (por exemplo: orders, customer-care)',
  },
  row(
    'C7',
    'entity order "x" { }',
    PASCAL_EN('"order"', 'entity'),
    PASCAL_PT('"order"', 'desta entidade'),
  ),
  row(
    'C8',
    'value item "x" { }',
    PASCAL_EN('"item"', 'value'),
    PASCAL_PT('"item"', 'deste valor'),
  ),
  row(
    'C9',
    `${entity()}\nport repo of Order "x" { }`,
    PASCAL_EN('"repo"', 'port'),
    PASCAL_PT('"repo"', 'desta porta'),
  ),
  row(
    'C10',
    `${entity()}\nevent made of Order "x" { }`,
    PASCAL_EN('"made"', 'event'),
    PASCAL_PT('"made"', 'deste evento'),
  ),
  row(
    'C11',
    'usecase Cancel "x" { when "w" }',
    '"Cancel" cannot name this use case: use unaccented lowercase letters and digits, with a single underscore between words, at most 64 characters (for example: cancel_order)',
    '"Cancel" não pode ser o nome deste caso de uso: use letras minúsculas sem acento e dígitos, com um sublinhado entre as palavras, até 64 caracteres (por exemplo: cancel_order)',
  ),
  row(
    'C12',
    entity('Cancel() "x"'),
    '"Cancel" cannot name this method: start with a lowercase letter and use only unaccented letters and digits (for example: cancel, addItem)',
    '"Cancel" não pode ser o nome deste método: comece com letra minúscula e use só letras sem acento e dígitos (por exemplo: cancel, addItem)',
  ),
  row(
    'C13',
    entity('cancel(Reason: string) "x"'),
    '"Reason" cannot name this parameter: start with a lowercase letter, use only unaccented letters and digits, and avoid words the programming language already uses, such as class or new (for example: reason, orderId)',
    '"Reason" não pode ser o nome deste parâmetro: comece com letra minúscula, use só letras sem acento e dígitos, e evite palavras que a linguagem de programação já usa, como class ou new (por exemplo: reason, orderId)',
  ),
  row(
    'C14',
    'value Money "x" { Total: number }',
    '"Total" cannot name this field: start with a lowercase letter and use only unaccented letters, digits and underscores (for example: total, unit_price)',
    '"Total" não pode ser o nome deste campo: comece com letra minúscula e use só letras sem acento, dígitos e sublinhados (por exemplo: total, unit_price)',
  ),
  row(
    'C15',
    entity('rule Bad_Id "t" example given "a" when "b" then "c"'),
    '"Bad_Id" cannot identify this rule: use unaccented lowercase letters and digits, with a single hyphen between words (for example: total-not-negative)',
    '"Bad_Id" não pode ser o identificador desta regra: use letras minúsculas sem acento e dígitos, com um hífen entre as palavras (por exemplo: total-nao-negativo)',
  ),
  row(
    'C16',
    entity(`${MEMBER}() "x"`),
    `"${MEMBER}" cannot name this method: the framework already uses that name`,
    `"${MEMBER}" não pode ser o nome deste método: o framework já usa esse nome`,
  ),
  row(
    'C17',
    'entity Con "x" { }',
    '"con" cannot be used as a name: Windows reserves it',
    '"con" não pode ser usado como nome: o Windows reserva essa palavra',
  ),
  row(
    'C18',
    'usecase date "x" { when "w" }',
    'this use case cannot have this name: written without underscores ("Date") it is a word the programming language already uses',
    'este caso de uso não pode ter este nome: sem os sublinhados ("Date") ele vira uma palavra que a linguagem de programação já usa',
  ),
  row(
    'C19',
    `${entity()}\nport Class of Order "x" { }\nusecase u "x" { when "w" needs Class }`,
    'port "Class" cannot be needed under this name: with a lowercase first letter it is a word the programming language already uses',
    'a porta "Class" não pode ser usada com este nome: com a primeira letra minúscula ele vira uma palavra que a linguagem de programação já usa',
  ),
  row(
    'C48',
    `${entity()}\nusecase u "x" { when "w" uses order.create }`,
    '"order.create" does not name a method: write the entity, a dot and the method, with the entity starting with a capital letter and the method with a lowercase letter, both with unaccented letters and digits only (for example: Order.cancel)',
    '"order.create" não indica um método: escreva a entidade, um ponto e o método, a entidade começando com maiúscula e o método com minúscula, os dois só com letras sem acento e dígitos (por exemplo: Order.cancel)',
  ),
  row(
    'C20',
    entity(
      'rule r "t" example given "a" when "b" then "c"\n  rule r "t" example given "a" when "b" then "c"',
    ),
    '"Order/r" is declared twice in this file',
    '"Order/r" foi declarado duas vezes neste arquivo',
  ),
  row(
    'C21',
    'entity Order "x" { }\nentity Order "y" { }',
    'the name "Order" is used by more than one declaration in this file: entities, values, ports, events and use cases share one set of names, and a value or a use case also reserves names made from its own (for example: OrderItemProps, CancelOrderInput)',
    'o nome "Order" é usado por mais de uma declaração neste arquivo: entidades, valores, portas, eventos e casos de uso dividem os mesmos nomes, e um valor ou um caso de uso também reserva nomes feitos a partir do seu (por exemplo: OrderItemProps, CancelOrderInput)',
  ),
  row(
    'C22',
    entity('', 'create() "Creates." { emits Made, Made }'),
    '"Made" is listed twice',
    '"Made" aparece duas vezes na lista',
  ),
  row(
    'C23',
    'value V "x" { a: money[] }',
    '"money" is not a type: use text, number, boolean, timestamp, the name of an entity or value declared in this file, or "list of" one of them',
    '"money" não é um tipo: use texto, número, booleano, data-hora, o nome de uma entidade ou de um valor declarado neste arquivo, ou "lista de" um deles',
  ),
  row(
    'C24',
    'value V "x" { a: Money }',
    'type "Money" is not declared in this file: declare it as an entity or a value',
    'o tipo "Money" não está declarado neste arquivo: declare-o como entidade ou valor',
  ),
  row(
    'C25',
    entity('go() "x" { emits Ghost }'),
    'event "Ghost" is not declared in this file',
    'o evento "Ghost" não está declarado neste arquivo',
  ),
  row(
    'C26',
    entity('go() "x" { pending -> shipped }'),
    'state "shipped" is not in the states of this entity',
    'o estado "shipped" não está nos estados desta entidade',
  ),
  row(
    'C29',
    'event E of Ghost "x" { }',
    'entity "Ghost" is not declared in this file',
    'a entidade "Ghost" não está declarada neste arquivo',
  ),
  row(
    'C30',
    `${entity()}\nusecase u "x" { when "w" uses Order.ghost }`,
    '"Order.ghost" is not a method declared in this file',
    '"Order.ghost" não é um método declarado neste arquivo',
  ),
  row(
    'C31',
    `${entity()}\nusecase u "x" { when "w" uses Order.create }`,
    '"Order.create" emits "Made", so this use case must list "Made" in emits',
    '"Order.create" emite "Made", então este caso de uso precisa listar "Made" em emite',
  ),
  row(
    'C32',
    `${entity()}\nusecase u "x" { when "w" emits Made }`,
    'event "Made" is not emitted by any method this use case uses',
    'o evento "Made" não é emitido por nenhum método que este caso de uso usa',
  ),
  row(
    'C33',
    'usecase u "x" { when "w" needs Ghost }',
    'port "Ghost" is not declared in this file',
    'a porta "Ghost" não está declarada neste arquivo',
  ),
  row(
    'C46',
    entity('contains Ghost'),
    '"Ghost" is not an entity or value declared in this file',
    '"Ghost" não é uma entidade nem um valor declarado neste arquivo',
  ),
  row(
    'C47',
    'operator op "x" { instructions "i" can ghost_case }',
    'use case "ghost_case" is not declared in this file',
    'o caso de uso "ghost_case" não está declarado neste arquivo',
  ),
  row(
    'C34',
    'entity A "" { }',
    'this text cannot be empty',
    'este texto não pode ficar vazio',
  ),
  row(
    'C35',
    entity('go(a?: string, b: string) "x"'),
    'a required parameter cannot follow an optional one',
    'um parâmetro obrigatório não pode vir depois de um opcional',
  ),
  row(
    'C36',
    entity(`rule r "t" example given "${'a'.repeat(1001)}" when "b" then "c"`),
    'this text is too long: the limit is 1000 characters',
    'este texto é longo demais: o limite é de 1000 caracteres',
  ),
  row(
    'C27',
    `entity A${'a'.repeat(200)} "x" { }`,
    'this name or text is too long: the limit is 200 characters',
    'este nome ou texto é longo demais: o limite é de 200 caracteres',
  ),
  row(
    'C28',
    entity(
      `go(${Array.from({ length: 21 }, (_, i) => `p${i}: string`).join(', ')}) "x"`,
    ),
    'too many items in the "parameter" list: the limit is 20',
    'há itens demais na lista "parâmetro": o limite é 20',
  ),
  row(
    'C37',
    `${UC_U}\noperator Order_Op "x" { instructions "i" can u }`,
    '"Order_Op" cannot name this operator: use unaccented lowercase letters and digits, with a single hyphen between words, at most 64 characters (for example: order-operator)',
    '"Order_Op" não pode ser o nome deste operador: use letras minúsculas sem acento e dígitos, com um hífen entre as palavras, até 64 caracteres (por exemplo: order-operator)',
  ),
  row(
    'C38',
    `${UC_U}\n${UC_V}\noperator op "x" { instructions "i" can u approval v }`,
    'approval lists "v", which is not in the can list of this operator',
    'aprovação lista "v", que não está na lista pode deste operador',
  ),
  row(
    'C39',
    `${UC_U}\noperator op "" { instructions "i" can u }`,
    'the description of operator "op" cannot be empty',
    'a descrição do operador "op" não pode ficar vazia',
  ),
  row(
    'C40',
    `${UC_U}\noperator op "x" { instructions "" can u }`,
    'the instructions of operator "op" cannot be empty',
    'as instruções do operador "op" não podem ficar vazias',
  ),
  row(
    'C41',
    `${UC_U}\noperator op "x" { instructions "i" can u }\noperator op "x" { instructions "i" can u }`,
    'operator "op" is declared twice in this file',
    'o operador "op" foi declarado duas vezes neste arquivo',
  ),
  row(
    'C42',
    'value Money "x" { a: number }\nentity Order "x" { references Money }',
    '"Order" references "Money", which is a value: references accepts only entities (for a value, use contains)',
    '"Order" referencia "Money", que é um valor: referencia só aceita entidade (para um valor, use contém)',
  ),
  row(
    'C43',
    'entity A "x" { contains C }\nentity B "x" { contains C }\nentity C "x" { }',
    '"C" is contained by more than one entity (A, B): only one entity can contain it',
    '"C" está contido em mais de uma entidade (A, B): só uma entidade pode contê-lo',
  ),
  row(
    'C44',
    'entity A "x" { contains B }\nentity B "x" { contains A }',
    '"B" is part of a contains loop: an entity cannot contain itself, directly or through other entities',
    '"B" faz parte de um ciclo de contém: uma entidade não pode conter a si mesma, nem direto nem por outras entidades',
  ),
  row(
    'C45',
    'entity A "x" { contains B }\nentity B "x" { }\nport Repo of B "x" { }',
    'port "Repo" is of "B", which another entity contains: a port can only be of an entity that no other entity contains',
    'a porta "Repo" é de "B", que outra entidade contém: uma porta só pode ser de uma entidade que nenhuma outra contém',
  ),
];

// What the lexer, parser, validateDelta and validate say before localize (one error per row).
const CANONICAL: Record<string, string> = {
  C1: 'unknown character "@"',
  C2: 'text is not closed on the same line',
  C3: 'unknown escape "\\q"',
  C4: 'expected entity, value, event, port, usecase or operator, found "x"',
  C5: 'states is declared twice',
  C6: '"Orders" is not a valid kebab-case module name',
  C7: '"order" is not a valid PascalCase entity name',
  C8: '"item" is not a valid PascalCase value object name',
  C9: '"repo" is not a valid PascalCase port name',
  C10: '"made" is not a valid PascalCase event name',
  C11: '"Cancel" is not a valid snake_case use-case name',
  C12: '"Cancel" is not a valid camelCase method name',
  C13: '"Reason" is not a valid camelCase parameter name',
  C14: '"Total" is not a valid field name',
  C15: '"Bad_Id" is not a valid kebab-case invariant id',
  C16: '"constructor" clashes with a built-in or inherited member',
  C17: '"con" is a reserved Windows device name and cannot be a file name',
  C18: 'class "Date" would shadow a name the generated file uses',
  C19: 'port "Class" would give a constructor parameter named after a reserved word',
  C48: '"method:order.create" must look like method:Entity.method',
  C20: '"invariant:Order/r" is declared twice in the Delta',
  C21: 'class "Order" ("entity:Order") is already declared in this Delta',
  C22: '"Made" is listed twice',
  C23: '"money[]" is not an allowed type',
  C24: 'type "Money" is not declared',
  C25: 'event "Ghost" is not declared in module "m"',
  C26: 'state "shipped" is not declared',
  C29: 'entity "Ghost" is not declared in this Delta or in module "m" of the base',
  C30: '"method:Order.ghost" is not declared in module "m"',
  C31: '"method:Order.create" emits "Made", which is missing from emits',
  C32: 'event "Made" is not emitted by any method in uses',
  C33: 'port "Ghost" is not declared in module "m"',
  C46: '"Ghost" is not an entity or value declared in this file',
  C47: 'use case "ghost_case" is not declared in this file',
  C34: 'must not be empty or whitespace only',
  C35: 'a required parameter cannot follow an optional one',
  C36: 'must have at most 1000 characters',
  C27: 'Too big: expected string to have <=200 characters',
  C28: 'Too big: expected array to have <=20 items',
  C37: 'operator:Order_Op: name must be kebab-case with up to 64 characters',
  C38: 'operator:op: requiresApproval cites usecase:v, which is not in useCases',
  C39: 'operator:op: description is required and cannot be empty',
  C40: 'operator:op: instructions is required and cannot be empty',
  C41: 'duplicate ID operator:op (also declared in module.agentic:3)',
  C42: 'entity:Order: references can only point to an entity, not to valueobject:Money',
  C43: 'entity:C is in the contains of more than one owner (entity:A, entity:B)',
  C44: 'entity:B: contains cycle between entities',
  C45: 'port:Repo: root cites entity:B, which is not an aggregate root',
};

const messagesOf = (source: string) => errorsOf(source).map((e) => e.message);

describe('checkLang messages in the business wording (Appendix C)', () => {
  test.each(ROWS)('$id, in English', ({ source, en }) => {
    expect(messagesOf(source('module'))).toContain(en);
  });

  test.each(ROWS)('$id, in Portuguese', ({ source, pt }) => {
    expect(messagesOf(source('módulo'))).toContain(pt);
  });

  // A row whose pattern stopped matching would print the canonical message in a Portuguese file.
  test('no Portuguese message is the canonical one', () => {
    for (const { id, source } of ROWS)
      expect(messagesOf(source('módulo')), id).not.toContain(CANONICAL[id]!);
  });
});

const withField = (field: string) =>
  `module m
usecase c_o "d" {
  when "w"
  input {
    ${field}
  }
}`;

describe('checkLang: field constraints', () => {
  test.each([
    ['f: number integer min 1 "q"', true],
    ['f: string min 1', true],
    ['f: string values "a" | "b"', true],
    ['f: boolean "d"', true],
    ['f: Date "d"', true],
    ['f: string[] min 1', true],
    ['f: number integer', true],
    ['f: string integer', false],
    ['f: boolean integer', false],
    ['f: boolean min 1', false],
    ['f: Date min 1', false],
    ['f: number values "a"', false],
    ['f: string[] values "a"', false],
    ['f: string[] integer', false],
    ['f: string min 1 values "a"', false],
    ['f: string values "a" | "a"', false],
    ['f: number min 9007199254740992', false],
    ['f: number min 99999999999999999999', false],
    [`f: number min ${'9'.repeat(400)}`, false],
    ['f: number min 9007199254740991', true],
    ['f: string ""', false],
    ['f: string "   "', false],
    [`f: string "${'a'.repeat(10_000)}"`, true],
    [`f: string "${'a'.repeat(10_001)}"`, false],
    ['f: string values ""', false],
    [`f: string values "${'a'.repeat(200)}"`, true],
    [`f: string values "${'a'.repeat(201)}"`, false],
    [
      `f: string values ${Array.from({ length: 50 }, (_, i) => `"v${i}"`).join(' | ')}`,
      true,
    ],
    [
      `f: string values ${Array.from({ length: 51 }, (_, i) => `"v${i}"`).join(' | ')}`,
      false,
    ],
  ])('%s', (field, ok) => {
    const r = checkLang(withField(field));
    expect(r.ok).toBe(ok);
    if (!r.ok) {
      expect(r.errors).toEqual([
        expect.objectContaining({
          code: 'lang.constraint-invalid',
          line: 5,
          column: 5,
        }),
      ]);
    }
  });

  test('a named type without a list takes no constraint, not even a description', () => {
    const src = `module m
value Money "v" {
  a: number
}
usecase c_o "d" {
  when "w"
  input {
    f: Money "d"
  }
}`;
    const r = checkLang(src);
    if (r.ok) throw new Error('expected errors');
    expect(r.errors[0]).toMatchObject({
      code: 'lang.constraint-invalid',
      line: 8,
    });
    expect(checkLang(src.replace('Money "d"', 'Money[] min 1 "d"')).ok).toBe(
      true,
    );
  });

  test('value object and event payload fields are checked too', () => {
    const src = `module m
value Money "v" {
  a: boolean min 1
}
entity E "d" {
  states s
}
event Ev of E "d" {
  q: string integer
}`;
    const r = checkLang(src);
    if (r.ok) throw new Error('expected errors');
    expect(r.errors.map((e) => [e.code, e.line])).toEqual([
      ['lang.constraint-invalid', 3],
      ['lang.constraint-invalid', 9],
    ]);
  });

  test('the message is localized', () => {
    const r = checkLang(
      withField('f: string integer').replace('module', 'módulo'),
    );
    if (r.ok) throw new Error('expected errors');
    expect(r.errors[0]!.message).toBe(
      '"inteiro" só vale para campos numéricos',
    );
  });

  test('the ok result carries the extras with the rules', () => {
    const r = checkLang(withField('f: number min 1'));
    if (!r.ok) throw new Error('expected ok');
    expect(r.extras.fieldRules.get('usecase:c_o/input/f')).toEqual({ min: 1 });
  });

  test('the shop text with constraints passes', () => {
    expect(checkLang(SHOP_MONEY).ok).toBe(true);
  });
});

describe('checkLang: a long values list', () => {
  test('is checked for repeats without quadratic work', () => {
    const values = Array.from({ length: 40_000 }, (_, i) => `v${i}`);
    const t = performance.now();
    constraintProblem('string', { values: [...values, 'v0'] });
    expect(performance.now() - t).toBeLessThan(500);
  });
});

describe('checkLang list depth (#218 note 3)', () => {
  const depthText = (kw: string, type: string) =>
    `${kw} m\n\nentity A "a." {\n  states x | y\n}\n\nevent E of A "e." {\n  b: ${type}\n}\n`;
  const deepErrors = (source: string) =>
    errorsOf(source).filter((e) => e.code === 'delta.type-invalid');

  test('6 levels of [] fail on the field line; 5 pass', () => {
    expect(checkLang(depthText('module', 'text[][][][][]')).ok).toBe(true);
    expect(deepErrors(depthText('module', 'text[][][][][][]'))).toEqual([
      expect.objectContaining({
        line: 8,
        message: '"string[][][][][][]" nests lists more than 5 levels deep',
      }),
    ]);
  });

  test('the same message in Portuguese', () => {
    const [e] = deepErrors(depthText('módulo', 'texto[][][][][][]'));
    expect(e!.message).toBe(
      '"string[][][][][][]" tem listas dentro de listas em mais de 5 níveis',
    );
  });

  test('list of x6 and 97 [] give the same code', () => {
    const lo = deepErrors(depthText('module', `${'list of '.repeat(6)}text`));
    expect(lo.map((e) => e.code)).toEqual(['delta.type-invalid']);
    expect(
      deepErrors(depthText('module', `text${'[]'.repeat(97)}`)),
    ).toHaveLength(1);
  });
});

describe('checkLang names that collide with Object.prototype (#218 notes 3 and 5)', () => {
  const stateText = (name: string) =>
    `module m\n\nentity A "a." {\n  states ${name} | y\n}\n`;

  test('a field called constructor is an own key of the payload schema', () => {
    const r = checkLang(
      `module m\n\nentity A "a." {\n  states x | y\n}\n\nevent E of A "e." {\n  constructor: text\n}\n`,
    );
    if (!r.ok) throw new Error(JSON.stringify(r.errors));
    const props = r.ir.events[0]!.payloadSchema.properties as object;
    expect(Object.hasOwn(props, 'constructor')).toBe(true);
  });

  test.each([
    ['pending\u{fe0f}', 'U+FE0F'],
    ['\u3164x', 'U+3164'],
  ])(
    'a state with a default-ignorable code point is refused: %j',
    (name, hex) => {
      const r = checkLang(stateText(name));
      expect(r.ok).toBe(false);
      if (!r.ok)
        expect(r.errors[0]!.message).toBe(`unknown character "${hex}"`);
    },
  );

  test('an accented state is still accepted', () => {
    expect(checkLang(stateText('concluído')).ok).toBe(true);
  });
});

describe('checkLang list caps (#218 notes 1, 2 and 4)', () => {
  const CART = `module shop

entity Cart "Um carrinho." {
  states open | closed
  static open(id: string): Cart "Abre um carrinho."
  close() "Fecha o carrinho." {
    open -> closed
  }
}

usecase close_cart "Fecha um carrinho." {
  when "Quando o cliente termina."
  uses Cart.close
}
`;
  const repeat = (n: number, word: string) =>
    Array.from({ length: n }, () => word).join(', ');
  const operator = (inside: string, name = 'big-op') =>
    `\noperator ${name} "Opera." {\n  instructions "Feche."\n  ${inside}\n}\n`;
  const overflow = (source: string) =>
    errorsOf(source).map(({ code, message }) => ({ code, message }));
  const tooMany = (word: string, limit = 200) => [
    {
      code: 'delta.schema-invalid' as const,
      message: `too many items in the "${word}" list: the limit is ${limit}`,
    },
  ];

  test('201 operators give one error naming the list', () => {
    const operators = Array.from({ length: 201 }, (_, i) =>
      operator('can close_cart', `op-${i}`),
    ).join('');
    expect(overflow(CART + operators)).toEqual(tooMany('operator'));
  });

  test.each([
    ['can', (n: number) => `can ${repeat(n, 'close_cart')}`],
    [
      'approval',
      (n: number) => `can close_cart\n  approval ${repeat(n, 'close_cart')}`,
    ],
  ])('an operator with 201 names in %s gives one error', (word, inside) => {
    expect(overflow(CART + operator(inside(201)))).toEqual(tooMany(word));
  });

  test.each(['contains', 'references'])(
    'an entity with 201 names in %s gives one error',
    (word) => {
      const source = CART.replace(
        '  states open',
        `  ${word} ${repeat(201, 'Cart')}\n  states open`,
      );
      expect(overflow(source)).toEqual(tooMany(word));
    },
  );

  test('100,000 repeated names give one error', () => {
    expect(
      overflow(CART + operator(`can ${repeat(100_000, 'close_cart')}`)),
    ).toEqual(tooMany('can'));
  });

  test('a value with 101 fields names "field", in both languages', () => {
    const fields = (n: number) =>
      Array.from({ length: n }, (_, i) => `f${i}: string`).join('\n  ');
    const value = (kw: string, v: string) =>
      `${kw} m\n\nvalue V "v." {\n  ${fields(101)}\n}\n`.replace('value', v);
    expect(overflow(value('module', 'value'))).toEqual(tooMany('field', 100));
    expect(overflow(value('módulo', 'valor'))).toEqual([
      {
        code: 'delta.schema-invalid' as const,
        message: 'há itens demais na lista "campo": o limite é 100',
      },
    ]);
  });

  test('201 entities name "entity"', () => {
    const entities = Array.from(
      { length: 201 },
      (_, i) => `entity E${i} "e." {\n  states a | b\n}\n`,
    ).join('');
    expect(overflow(`module m\n\n${entities}`)).toEqual(tooMany('entity'));
  });

  test('201 names in Portuguese use the Portuguese word', () => {
    const source = CART.replace('module', 'módulo').replace(
      '  states open',
      `  contém ${repeat(201, 'Cart')}\n  states open`,
    );
    expect(overflow(source)).toEqual([
      {
        code: 'delta.schema-invalid' as const,
        message: 'há itens demais na lista "contém": o limite é 200',
      },
    ]);
  });

  test('"enxurrada": a file over 250 KiB gives at most 2 errors', () => {
    let source = 'module m\n';
    for (let i = 0; source.length <= 250 * 1024; i++)
      source += `entity E${i} "e." {\n  states a | b\n  contains ${repeat(10, 'Q')}\n}\n`;
    const { length } = errorsOf(source);
    expect(length).toBeGreaterThan(0);
    expect(length).toBeLessThanOrEqual(2);
  });

  test('exactly 200 operators are accepted', () => {
    const operators = Array.from({ length: 200 }, (_, i) =>
      operator('can close_cart', `op-${i}`),
    ).join('');
    expect(checkLang(CART + operators).ok).toBe(true);
  });

  test('the overflow error points at the 201st operator', () => {
    const operators = Array.from({ length: 201 }, (_, i) =>
      operator('can close_cart', `op-${i}`),
    ).join('');
    const source = CART + operators;
    const [e] = errorsOf(source);
    const line =
      source.split('\n').findIndex((l) => l.startsWith('operator op-200 ')) + 1;
    expect([e!.line, e!.column]).toEqual([line, 1]);
  });

  test('101 states in a transition name "transition"', () => {
    const from = Array.from({ length: 101 }, () => 'a').join(' | ');
    const source = `module m\n\nentity E "e." {\n  states a | b\n  go() "g." {\n    ${from} -> b\n  }\n}\n`;
    expect(overflow(source)).toEqual(tooMany('transition', 100));
  });

  test('101 names in the needs of a use case name "needs"', () => {
    const ports = Array.from({ length: 101 }, (_, i) => `P${i}`);
    const source = `${CART}${ports.map((p) => `port ${p} of Cart "x." { }\n`).join('')}usecase u "x." {\n  when "w"\n  needs ${ports.join(', ')}\n}\n`;
    expect(overflow(source)).toEqual([
      ...tooMany('port', 100),
      ...tooMany('needs', 100),
    ]);
  });

  test('"enxurrada distinta": one error per distinct unknown name and list', () => {
    const names = Array.from({ length: 200 }, (_, i) => `N${i}`).join(', ');
    const source = `module m\n${Array.from({ length: 200 }, (_, i) => `entity E${i} "e." {\n  states a | b\n  contains ${names}\n}\n`).join('')}`;
    expect(errorsOf(source)).toHaveLength(200 * 200);
  });

  test('N4b: a chain of 200 entities that each contain the next terminates', () => {
    const source = `module m\n${Array.from({ length: 200 }, (_, i) => `entity E${i} "e." {\n  states a | b\n${i < 199 ? `  contains E${i + 1}\n` : ''}}\n`).join('')}`;
    expect(checkLang(source).ok).toBe(true);
  });

  test('a repeated and an unknown name are each reported once per list', () => {
    const source = CART.replace(
      '  states open',
      '  contains Ghost, Ghost, Ghost, Cart, Cart\n  states open',
    );
    expect(overflow(source).map((e) => e.code)).toEqual([
      'delta.reference-unknown',
      'delta.name-collision',
      'delta.name-collision',
    ]);
  });
});

describe('checkLang: long and invisible names in messages', () => {
  const LONG = 'x'.repeat(100000);
  const cut = `"${'x'.repeat(80)}..."`;
  test.each([
    ['module', 'entity', 'contains'],
    ['módulo', 'entidade', 'contém'],
  ])('a name of 100000 characters in contains (%s)', (m, e, c) => {
    const msgs = errorsOf(`${m} m\n${e} A "a." {\n  ${c} ${LONG}\n}`).map(
      (x) => x.message,
    );
    expect(msgs.length).toBe(1);
    expect(msgs[0]).toContain(cut);
    expect(msgs[0].length).toBeLessThan(300);
  });

  test.each([
    ['module', 'operator', 'can'],
    ['módulo', 'operador', 'pode'],
  ])('a name of 100000 characters in can (%s)', (m, o, c) => {
    const msgs = errorsOf(
      `${m} m\n${o} op "x" {\n  instructions "i"\n  ${c} ${LONG}\n}`,
    ).map((x) => x.message);
    expect(msgs.length).toBe(1);
    expect(msgs[0]).toContain(cut);
    expect(msgs[0].length).toBeLessThan(300);
  });

  test('a repeated long name is cut too', () => {
    const src = `module m\nentity B "b." {\n}\nentity A "a." {\n  contains ${LONG}, ${LONG}, B\n}`;
    expect(errorsOf(src).map((x) => x.message)).toContain(
      `${cut} is listed twice`,
    );
  });

  test('a long found name is cut in Portuguese too', () => {
    const r = checkLang(`módulo m\n\n${LONG}\n`);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    const e = r.errors[0];
    expect(e?.code).toBe('lang.syntax');
    expect(e?.message.length).toBeLessThan(200);
    expect(e?.message.startsWith('esperava')).toBe(true);
    expect(e?.message.endsWith('..."')).toBe(true);
  });
});

const SETTLE = `module shop

usecase settle_order "Settles a paid order." {
  when "When the payment clears."
  uses Order.pay
  emits OrderPaid
}
`;
const SETTLE_PT = `módulo shop

caso-de-uso settle_order "Settles a paid order." {
  quando "When the payment clears."
  usa Order.refund
  emite OrderPaid
}
`;
const REFUND = `module shop

entity Refund "A refund." {
  states requested | done
  static request(orderId: string): Refund "Requests a refund."
  complete() "Completes the refund." {
    requested -> done
    emits RefundCompleted
  }
}

event RefundCompleted of Refund "Refund completed." {
  refundId: string
}

usecase complete_refund "Completes a refund." {
  when "When the payment provider confirms."
  uses Refund.complete
  emits RefundCompleted
}
`;
const OPERATOR = `module shop

entity Refund "r." {
  states a | b
  close() "c." {
    a -> b
  }
}

usecase close_refund "c." {
  when "w."
  uses Refund.close
}

operator refund-operator "o." {
  instructions "i."
  can close_refund
}
`;
const RELATION_FIRST = `module shop

entity Refund "r." {
  states a | b
  contains Line
}

operator refund-operator "o." {
  instructions "i."
  can close_refund
}
`;
const OPERATOR_FIRST = `module shop

operator refund-operator "o." {
  instructions "i."
  can close_refund
}

entity Refund "r." {
  states a | b
  contains Line
}
`;
const CONTAINS = `module shop

entity Refund "r." {
  states a | b
  contains Line
}

entity Line "l." {
  states x | y
}
`;
const GHOST_PT = `módulo shop

entidade Reembolso "x." {
  estados a | b
}

evento Feito de Fantasma "f." {
  id: texto
}
`;
const COLLISION_PT = `módulo shop

entidade Order "x." {
  estados a | b
}
`;
interface Failed {
  code: string;
  message: string;
  line: number;
  column: number;
}
const fails = (r: { ok: boolean; errors?: Failed[] }): Failed[] => {
  if (r.ok || !r.errors) throw new Error('expected errors');
  return r.errors;
};

describe('parseProposal', () => {
  test('gives the module without looking at the base', () => {
    expect(parseProposal(SETTLE)).toEqual({ ok: true, module: 'shop' });
  });

  test.each([
    ['operator', OPERATOR, 15],
    ['contains', CONTAINS, 5],
  ])('refuses %s with one lang.not-proposable', (_, text, line) => {
    const errors = fails(parseProposal(text));
    expect(errors.map((e) => [e.code, e.line])).toEqual([
      ['lang.not-proposable', line],
    ]);
    expect(errors[0].message).toStartWith('operators, relations');
  });

  test.each([
    ['the relation', RELATION_FIRST, 5],
    ['the operator', OPERATOR_FIRST, 3],
  ])('reports %s when it comes first', (_, text, line) => {
    expect(fails(parseProposal(text)).map((e) => [e.code, e.line])).toEqual([
      ['lang.not-proposable', line],
    ]);
  });

  test('says it in Portuguese when the text is', () => {
    const errors = fails(parseProposal(OPERATOR.replace('module', 'módulo')));
    expect(errors[0].message).toStartWith('operators, relações');
  });
});

describe('checkProposal', () => {
  test('settle passes against the base', () => {
    const r = checkProposal(SETTLE, baseIR());
    if (!r.ok) throw new Error(JSON.stringify(r.errors));
    expect(r.delta.useCases[0]?.uses).toEqual(['method:Order.pay']);
    expect(r.delta.useCases[0]?.emits).toEqual(['OrderPaid']);
  });

  test('settle without a base is an unknown reference', () => {
    expect(fails(checkProposal(SETTLE, null)).map((e) => e.code)).toContain(
      'delta.reference-unknown',
    );
  });

  test('a method the base lacks fails on the uses line, worded for the base', () => {
    const text = SETTLE.replace('Order.pay', 'Order.refund');
    const en = fails(checkProposal(text, baseIR()));
    expect(en[0].code).toBe('delta.reference-unknown');
    expect(en[0].line).toBe(5);
    expect(en[0].message).toBe(
      '"Order.refund" is not a method declared in this text or in the project',
    );
    const pt = fails(checkProposal(SETTLE_PT, baseIR()));
    expect(pt.map((e) => e.message)).toContain(
      '"Order.refund" não é um método declarado neste texto nem no projeto',
    );
  });

  test('refund passes', () => {
    expect(checkProposal(REFUND, baseIR()).ok).toBe(true);
  });

  test('a collision with the base is worded for a proposal', () => {
    const errors = fails(checkProposal(COLLISION_PT, baseIR()));
    expect(errors[0].message).toBe(
      '"Order" ("Order") já existe no projeto; esta proposta só acrescenta itens novos',
    );
  });

  test.each([
    [
      'en',
      'module shop\n\nentity Dup "d." {\n  states a | b\n}\n\nentity Dup "d." {\n  states a | b\n}\n',
      'in this file',
    ],
    [
      'pt',
      'módulo shop\n\nentidade Dup "d." {\n  estados a | b\n}\n\nentidade Dup "d." {\n  estados a | b\n}\n',
      'neste arquivo',
    ],
  ])(
    'a duplicate inside the text keeps "%s" file wording',
    (_, text, wording) => {
      const messages = fails(checkProposal(text, baseIR())).map(
        (e) => e.message,
      );
      expect(messages.some((m) => m.includes(wording))).toBe(true);
      expect(messages.join('\n')).not.toContain('projeto');
      expect(messages.join('\n')).not.toContain('the project');
    },
  );

  test('a ghost entity in Portuguese', () => {
    expect(fails(checkProposal(GHOST_PT, baseIR()))[0].message).toBe(
      'a entidade "Fantasma" não está declarada neste texto nem no projeto',
    );
  });

  test('checkLang of the same texts keeps saying "arquivo"', () => {
    expect(fails(checkLang(GHOST_PT))[0].message).toBe(
      'a entidade "Fantasma" não está declarada neste arquivo',
    );
    expect(
      fails(checkLang(SETTLE.replace('Order.pay', 'Order.refund')))[0].message,
    ).toContain('declared in this file');
    expect(checkLang(OPERATOR).ok).toBe(true);
  });
});

describe('checkProposal: a module written in decorators (decision G1)', () => {
  const refused = (text: string, options?: { textModule?: boolean }) =>
    fails(checkProposal(text, baseIR(), options)).map((e) => [e.code, e.line]);
  const withInput = (field: string) =>
    `module shop\n\nusecase place_order "Places." {\n  when "w"\n  input { ${field} }\n}\n`;

  test.each([
    ['a number rule', 'quantity: number integer min 1'],
    ['values', 'status: string values "a"'],
    ['a description only', 'note: string "n"'],
  ])('refuses %s on the line of the field', (_, field) => {
    const text = withInput(field).replace(
      '{ ' + field + ' }',
      '{\n    ' + field + '\n  }',
    );
    expect(refused(text)).toEqual([['lang.not-proposable', 6]]);
  });

  test('says it in English and in Portuguese', () => {
    const text = withInput('quantity: number integer min 1');
    expect(fails(checkProposal(text, baseIR()))[0].message).toBe(
      'field constraints and descriptions (min, integer, values, a field description) cannot be proposed as text for a module written in decorators',
    );
    const pt = `módulo shop\n\ncaso-de-uso place_order "Places." {\n  quando "w"\n  entrada {\n    quantity: number inteiro mín 1\n  }\n}\n`;
    expect(fails(checkProposal(pt, baseIR()))[0].message).toBe(
      'restrições e descrições de campo (mín, inteiro, valores, a descrição de um campo) não podem ser propostas em texto para um módulo escrito em decorators',
    );
  });

  test('one error per field, in the order of the lines (the value object is read after the use case)', () => {
    const text = `module shop

value Qty "q." {
  amount: number integer
}

usecase place_order "Places." {
  when "w"
  input {
    quantity: number min 1
  }
}
`;
    expect(refused(text)).toEqual([
      ['lang.not-proposable', 4],
      ['lang.not-proposable', 10],
    ]);
  });

  test('a fragment without constraints passes, and the operator is still refused', () => {
    expect(checkProposal(SETTLE, baseIR()).ok).toBe(true);
    expect(refused(OPERATOR)).toEqual([['lang.not-proposable', 15]]);
  });
});

describe('proposal edges', () => {
  const broken = 'module shop\n\nentity {';
  test('an unreadable text fails with a lang error in both entry points', () => {
    expect(fails(parseProposal(broken))[0].code).toStartWith('lang.');
    expect(fails(checkProposal(broken, baseIR()))[0].code).toStartWith('lang.');
  });

  test('a single contains is refused as not proposable', () => {
    const text = 'module shop\n\nentity A "a." {\n  contains Order\n}\n';
    expect(fails(parseProposal(text)).map((e) => e.code)).toEqual([
      'lang.not-proposable',
    ]);
  });

  test('a single references is refused as not proposable', () => {
    const text = 'module shop\n\nentity A "a." {\n  references Order\n}\n';
    expect(fails(parseProposal(text)).map((e) => e.code)).toEqual([
      'lang.not-proposable',
    ]);
  });

  test('exactly 10 errors are not announced as cut', () => {
    const text =
      'module shop\n\n' +
      Array.from(
        { length: 10 },
        (_, i) => `event Gone${i} of Ghost "g." {\n  id: text\n}\n`,
      ).join('\n');
    const errors = fails(checkProposal(text, baseIR()));
    expect(proposalMessage(errors as never)).toStartWith(
      '10 error(s) in the text:\n',
    );
  });
});

describe('proposalMessage', () => {
  test('keeps the first 10 of 15 errors', () => {
    const text =
      'module shop\n\n' +
      Array.from(
        { length: 15 },
        (_, i) => `event Gone${i} of Ghost "g." {\n  id: text\n}\n`,
      ).join('\n');
    const errors = fails(checkProposal(text, baseIR()));
    expect(errors.length).toBe(15);
    const message = proposalMessage(errors as never);
    const lines = message.split('\n');
    expect(lines[0]).toBe('15 error(s) in the text, first 10:');
    expect(lines.length).toBe(11);
    expect(lines[1]).toMatch(/^3:\d+: .*\[delta\.reference-unknown\]$/);
  });
});

describe('checkProposal: a module written in text keeps its field constraints (decision E1)', () => {
  const field = (f: string) =>
    `module shop\n\nusecase place_order "Places." {\n  when "w"\n  input {\n    ${f}\n  }\n}\n`;

  test('accepts integer min 1 on a number field', () => {
    expect(
      checkProposal(field('quantity: number integer min 1'), baseIR(), {
        textModule: true,
      }).ok,
    ).toBe(true);
  });

  test('a rule that does not fit the type is lang.constraint-invalid on the line of the fragment', () => {
    const errors = fails(
      checkProposal(field('flag: boolean min 1'), baseIR(), {
        textModule: true,
      }),
    );
    expect(errors.map((e) => [e.code, e.line])).toEqual([
      ['lang.constraint-invalid', 6],
    ]);
  });

  test('the Portuguese fragment gets the errors in Portuguese', () => {
    const pt = `módulo shop\n\ncaso-de-uso place_order "Places." {\n  quando "w"\n  entrada {\n    flag: boolean mín 1\n  }\n}\n`;
    const [error] = fails(checkProposal(pt, baseIR(), { textModule: true }));
    expect([error.code, error.line]).toEqual(['lang.constraint-invalid', 6]);
    expect(error.message).toContain('"mín"');
  });
});

describe('the data of an entity', () => {
  const withData = (fields: string, more = '') =>
    `module m\nentity Loan "d" {\n  states open\n  data {\n    ${fields}\n  }\n${more}}\n`;
  const errorOf = (source: string) =>
    errorsOf(source).map((e) => [e.code, e.line, e.message]);

  test('takes the types and constraints of the fields of a value', () => {
    const fields =
      'due_at: timestamp\n titles: list of text min 1\n days?: number integer min 1 "d"\n parent?: Loan\n kind: text values "a" | "b"';
    expect(checkLang(withData(fields)).ok).toBe(true);
  });

  test.each([
    ['X: text', 'delta.invalid-identifier', '"X" cannot name this field'],
    ['a: text a?: text', 'delta.name-collision', '"a" is declared twice'],
    ['a: Ghost', 'delta.reference-unknown', 'type "Ghost" is not declared'],
    ['a: LoanData', 'delta.reference-unknown', 'type "LoanData" is not'],
    ['a: Map', 'delta.type-invalid', '"Map" is not a type'],
    ['a: text integer', 'lang.constraint-invalid', '"integer" applies only'],
    ['id: text', 'delta.invalid-identifier', '"id" cannot be a data field'],
    ['id?: text', 'delta.invalid-identifier', '"id" cannot be a data field'],
    ['state: text', 'delta.invalid-identifier', '"state" cannot be a data'],
  ])('refuses %s', (fields, code, message) => {
    const errors = errorOf(withData(fields));
    expect(errors).toEqual([[code, 5, expect.stringContaining(message)]]);
  });

  test('refuses more fields than a value takes, naming the list', () => {
    const many = Array.from({ length: 101 }, (_, i) => `f${i}: text`).join(' ');
    expect(errorOf(withData(many))).toEqual([
      [
        'delta.schema-invalid',
        4,
        'too many items in the "data" list: the limit is 100',
      ],
    ]);
  });

  test('state is free when the entity has no states', () => {
    const text = withData('state: text').replace('  states open\n', '');
    expect(checkLang(text).ok).toBe(true);
  });

  test('a method named data clashes with it, unless it is static or there is no data', () => {
    const text = withData('a: text', '  data() "Reads."\n');
    expect(errorOf(text)).toEqual([
      [
        'delta.invalid-identifier',
        7,
        '"data" cannot name a method of an entity that declares data: the generated class already uses it',
      ],
    ]);
    expect(checkLang(text.replace('data()', 'static data()')).ok).toBe(true);
    expect(checkLang(text.replace(/data \{[^}]*\}/, '')).ok).toBe(true);
  });

  test.each([
    ['value LoanData "v" { a: text }', true],
    ['entity LoanData "v" { }', true],
    ['event LoanData of Loan "v" { }', true],
    ['port LoanData of Loan "v" { }', true],
    ['usecase loan_data "v" { when "w" }', true],
    ['value LoanDate "v" { a: text }', false],
  ])('%s takes the name of the generated type: %p', (declaration, clash) => {
    const text = withData('a: text') + declaration;
    if (!clash) return expect(checkLang(text).ok).toBe(true);
    expect(errorOf(text)).toEqual([
      [
        'delta.name-collision',
        2,
        'the data of entity "Loan" takes the name "LoanData", which another declaration in this file has',
      ],
    ]);
  });

  const AGGREGATES = `module m
entity Loan "d" {
  contains Period, Item
  references Member
  data {
    TYPE
  }
}
entity Item "i" { data { loan: Loan } }
entity Member "m" { contains Card }
entity Card "c" { }
value Period "p" { days: number }
value Money "v" { cents: number }
`;

  test.each(['a: Period', 'a: list of Item', 'a?: Loan', 'a: text'])(
    'may hold what belongs to the aggregate: %s',
    (field) => {
      expect(checkLang(AGGREGATES.replace('TYPE', field))).toMatchObject({ ok: true });
    },
  );

  test.each([
    ['Member', 'verify.tactical-foreign-root', 'it is the root of another aggregate: keep its id, as text', 'é a raiz de outro agregado: guarde o id, como texto'],
    ['Card', 'verify.tactical-foreign-child', 'it belongs to another aggregate: keep its id, as text', 'é de outro agregado: guarde o id, como texto'],
    ['Money', 'verify.tactical-vo-outside-contains', 'it is not in the contains of the entity: add it there', 'não está no contém da entidade: acrescente lá'],
  ])('refuses %s, as gate T does, at the type', (type, code, en, pt) => {
    const text = AGGREGATES.replace('TYPE', `b: text\n    a: list of ${type}`);
    expect(errorOf(text)).toEqual([
      [code, 7, `"${type}" cannot be the type of a data field of "Loan": ${en}`],
    ]);
    expect(errorOf(text.replace('module', 'módulo'))[0]![2]).toBe(
      `"${type}" não pode ser o tipo de um campo dos dados de "Loan": ${pt}`,
    );
  });

  test('says it in Portuguese when the text is', () => {
    const pt = `módulo m\nentidade Loan "d" {\n  estados open\n  dados {\n    id: texto\n    state: texto\n  }\n  data() "x"\n}\nvalor LoanData "v" { a: texto }\n`;
    expect(errorOf(pt).map(([, , message]) => message)).toEqual([
      'os dados da entidade "Loan" ocupam o nome "LoanData", que outra declaração deste arquivo tem',
      '"id" não pode ser um campo dos dados: toda entidade já tem o seu id',
      '"state" não pode ser um campo dos dados: o estado atual já vem dos estados da entidade',
      '"data" não pode ser o nome de um método de uma entidade que declara dados: a classe gerada já o usa',
    ]);
  });

  test('cannot be proposed, in either kind of module', () => {
    const text = withData('a: text');
    const refusal = [['lang.not-proposable', 4]];
    expect(fails(parseProposal(text)).map((e) => [e.code, e.line])).toEqual(refusal);
    for (const textModule of [true, false])
      expect(
        fails(checkProposal(text, baseIR(), { textModule })).map((e) => [e.code, e.line]),
      ).toEqual(refusal);
    expect(fails(parseProposal(text))[0].message).toContain('entity data');
  });
});

describe('appendFragment', () => {
  const base = 'module shop\n\nentity A "a." {\n  states x | y\n}\n\n';
  const tail = 'event E of A "e." {\n}\n';
  test('puts the fragment after one blank line, without its module line, ending in a newline', () => {
    expect(appendFragment(base, `module shop\n\n${tail}`)).toBe(
      `module shop\n\nentity A "a." {\n  states x | y\n}\n\n${tail}`,
    );
  });
  test.each([
    ['a comment before the module line', `// note\nmodule shop\n// again\n${tail}`],
    ['the Portuguese word', `// nota\nmódulo shop\n${tail}`],
    ['a BOM', `\uFEFFmodule shop\n${tail}`],
  ])('drops the module declaration even with %s', (_, fragment) => {
    expect(appendFragment(base, fragment)).toBe(
      `${base.trimEnd()}\n\n${tail}`,
    );
  });
  test('a fragment the lexer refuses is appended whole (the caller checks the result)', () => {
    expect(appendFragment(base, 'module shop\n"open')).toBe(
      `${base.trimEnd()}\n\nmodule shop\n"open\n`,
    );
  });
});
