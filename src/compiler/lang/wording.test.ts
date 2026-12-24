import { describe, expect, test } from 'bun:test';
import type { ErrorCode } from '../../contracts/codes';
import { KEYWORDS } from './keywords';
import { languageOf, localize } from './wording';

describe('languageOf', () => {
  test.each([
    ['módulo x', 'pt'],
    ['modulo x', 'pt'],
    ['Módulo x', 'pt'],
    ['entidade X', 'pt'],
    ['module x', 'en'],
    ['entity X', 'en'],
    ['﻿módulo x', 'pt'],
    ['\n\n  \nmódulo x', 'pt'],
    ['// comentário\n\nmódulo x', 'pt'],
    ['// comment\n// outro\nmodule x', 'en'],
    ['', 'en'],
    ['modulox y', 'en'],
    ['módulo x', 'pt'],
    ['de x', 'pt'],
  ] as const)('%j is %s', (source, language) => {
    expect(languageOf(source)).toBe(language);
  });

  test('a file with no first word is read in linear time', () => {
    for (const source of ['/'.repeat(10_000), '// '.repeat(10_000)]) {
      const start = performance.now();
      expect(languageOf(source)).toBe('en');
      expect(performance.now() - start).toBeLessThan(200);
    }
  });

  test('every Portuguese spelling in KEYWORDS counts, the English one does not', () => {
    for (const [first, ...others] of Object.values(KEYWORDS)) {
      expect(languageOf(`${first} x`)).toBe('en');
      for (const word of others) expect(languageOf(`${word} x`)).toBe('pt');
    }
  });
});

const PASCAL_EN =
  'start with a capital letter, use only unaccented letters and digits, and avoid words the programming language already uses, such as Date or Map (for example: Order, OrderItem)';
const PASCAL_PT =
  'comece com letra maiúscula, use só letras sem acento e dígitos, e evite palavras que a linguagem de programação já usa, como Date ou Map (por exemplo: Order, OrderItem)';

// [code, canonical example, English, Portuguese]; null English means "same as canonical".
type Row = readonly [ErrorCode, string, string | null, string];

const ROWS: readonly Row[] = [
  [
    'lang.constraint-invalid',
    '"min" is above 9007199254740991',
    null,
    '"mín" passa de 9007199254740991',
  ],
  [
    'lang.syntax',
    'expected a number, found "x"',
    null,
    'esperava um número, encontrou "x"',
  ],
  [
    'lang.constraint-invalid',
    '"integer" applies only to number fields',
    '"integer" applies only to number fields',
    '"inteiro" só vale para campos numéricos',
  ],
  [
    'lang.constraint-invalid',
    '"min" applies only to text, number and list fields',
    '"min" applies only to text, number and list fields',
    '"mín" só vale para campos de texto, numéricos e listas',
  ],
  [
    'lang.constraint-invalid',
    '"values" applies only to text fields',
    '"values" applies only to text fields',
    '"valores" só vale para campos de texto',
  ],
  [
    'lang.constraint-invalid',
    '"min" and "values" cannot be combined on a text field',
    '"min" and "values" cannot be combined on a text field',
    '"mín" e "valores" não podem ser usados juntos num campo de texto',
  ],
  [
    'lang.constraint-invalid',
    'values lists "a" twice',
    'values lists "a" twice',
    '"valores" lista "a" duas vezes',
  ],
  [
    'lang.constraint-invalid',
    'a field of a declared type cannot have constraints or a description',
    'a field of a declared type cannot have constraints or a description',
    'um campo de tipo declarado não pode ter restrições nem descrição',
  ],
  [
    'lang.constraint-invalid',
    '"values" lists more than 50 values',
    null,
    '"valores" lista mais de 50 valores',
  ],
  [
    'lang.constraint-invalid',
    'a value of "values" is blank or longer than 200 characters',
    null,
    'um valor de "valores" está em branco ou passa de 200 caracteres',
  ],
  [
    'lang.constraint-invalid',
    'a description is blank or longer than 10000 characters',
    null,
    'a descrição está em branco ou passa de 10000 caracteres',
  ],
  ['lang.syntax', 'unknown character "@"', null, 'caractere desconhecido "@"'],
  [
    'lang.syntax',
    'text is not closed on the same line',
    null,
    'o texto não foi fechado na mesma linha',
  ],
  ['lang.syntax', 'unknown escape "\\q"', null, 'escape desconhecido "\\q"'],
  [
    'lang.syntax',
    'expected entity, value, event, port, usecase or operator, found "x"',
    null,
    'esperava entidade, valor, evento, porta, caso-de-uso ou operador, encontrou "x"',
  ],
  [
    'lang.syntax',
    'states is declared twice',
    null,
    '"estados" aparece duas vezes',
  ],
  [
    'delta.invalid-identifier',
    '"Orders" is not a valid kebab-case module name',
    '"Orders" cannot name the module: use unaccented lowercase letters and digits, with a single hyphen between words (for example: orders, customer-care)',
    '"Orders" não pode ser o nome do módulo: use letras minúsculas sem acento e dígitos, com um hífen entre as palavras (por exemplo: orders, customer-care)',
  ],
  [
    'delta.invalid-identifier',
    '"order" is not a valid PascalCase entity name',
    `"order" cannot name this entity: ${PASCAL_EN}`,
    `"order" não pode ser o nome desta entidade: ${PASCAL_PT}`,
  ],
  [
    'delta.invalid-identifier',
    '"item" is not a valid PascalCase value object name',
    `"item" cannot name this value: ${PASCAL_EN}`,
    `"item" não pode ser o nome deste valor: ${PASCAL_PT}`,
  ],
  [
    'delta.invalid-identifier',
    '"repo" is not a valid PascalCase port name',
    `"repo" cannot name this port: ${PASCAL_EN}`,
    `"repo" não pode ser o nome desta porta: ${PASCAL_PT}`,
  ],
  [
    'delta.invalid-identifier',
    '"made" is not a valid PascalCase event name',
    `"made" cannot name this event: ${PASCAL_EN}`,
    `"made" não pode ser o nome deste evento: ${PASCAL_PT}`,
  ],
  [
    'delta.invalid-identifier',
    '"Cancel" is not a valid snake_case use-case name',
    '"Cancel" cannot name this use case: use unaccented lowercase letters and digits, with a single underscore between words, at most 64 characters (for example: cancel_order)',
    '"Cancel" não pode ser o nome deste caso de uso: use letras minúsculas sem acento e dígitos, com um sublinhado entre as palavras, até 64 caracteres (por exemplo: cancel_order)',
  ],
  [
    'delta.invalid-identifier',
    '"Cancel" is not a valid camelCase method name',
    '"Cancel" cannot name this method: start with a lowercase letter and use only unaccented letters and digits (for example: cancel, addItem)',
    '"Cancel" não pode ser o nome deste método: comece com letra minúscula e use só letras sem acento e dígitos (por exemplo: cancel, addItem)',
  ],
  [
    'delta.invalid-identifier',
    '"Reason" is not a valid camelCase parameter name',
    '"Reason" cannot name this parameter: start with a lowercase letter, use only unaccented letters and digits, and avoid words the programming language already uses, such as class or new (for example: reason, orderId)',
    '"Reason" não pode ser o nome deste parâmetro: comece com letra minúscula, use só letras sem acento e dígitos, e evite palavras que a linguagem de programação já usa, como class ou new (por exemplo: reason, orderId)',
  ],
  [
    'delta.invalid-identifier',
    '"Total" is not a valid field name',
    '"Total" cannot name this field: start with a lowercase letter and use only unaccented letters, digits and underscores (for example: total, unit_price)',
    '"Total" não pode ser o nome deste campo: comece com letra minúscula e use só letras sem acento, dígitos e sublinhados (por exemplo: total, unit_price)',
  ],
  [
    'delta.invalid-identifier',
    '"Bad_Id" is not a valid kebab-case invariant id',
    '"Bad_Id" cannot identify this rule: use unaccented lowercase letters and digits, with a single hyphen between words (for example: total-not-negative)',
    '"Bad_Id" não pode ser o identificador desta regra: use letras minúsculas sem acento e dígitos, com um hífen entre as palavras (por exemplo: total-nao-negativo)',
  ],
  [
    'delta.invalid-identifier',
    '"toString" clashes with a built-in or inherited member',
    '"toString" cannot name this method: the framework already uses that name',
    '"toString" não pode ser o nome deste método: o framework já usa esse nome',
  ],
  [
    'delta.invalid-identifier',
    '"con" is a reserved Windows device name and cannot be a file name',
    '"con" cannot be used as a name: Windows reserves it',
    '"con" não pode ser usado como nome: o Windows reserva essa palavra',
  ],
  [
    'delta.invalid-identifier',
    'class "Date" would shadow a name the generated file uses',
    'this use case cannot have this name: written without underscores ("Date") it is a word the programming language already uses',
    'este caso de uso não pode ter este nome: sem os sublinhados ("Date") ele vira uma palavra que a linguagem de programação já usa',
  ],
  [
    'delta.invalid-identifier',
    'port "Class" would give a constructor parameter named after a reserved word',
    'port "Class" cannot be needed under this name: with a lowercase first letter it is a word the programming language already uses',
    'a porta "Class" não pode ser usada com este nome: com a primeira letra minúscula ele vira uma palavra que a linguagem de programação já usa',
  ],
  [
    'delta.invalid-identifier',
    '"method:order.create" must look like method:Entity.method',
    '"order.create" does not name a method: write the entity, a dot and the method, with the entity starting with a capital letter and the method with a lowercase letter, both with unaccented letters and digits only (for example: Order.cancel)',
    '"order.create" não indica um método: escreva a entidade, um ponto e o método, a entidade começando com maiúscula e o método com minúscula, os dois só com letras sem acento e dígitos (por exemplo: Order.cancel)',
  ],
  [
    'delta.name-collision',
    '"invariant:Order/r" is declared twice in the Delta',
    '"Order/r" is declared twice in this file',
    '"Order/r" foi declarado duas vezes neste arquivo',
  ],
  [
    'delta.name-collision',
    'class "Order" ("entity:Order") is already declared in this Delta',
    'the name "Order" is used by more than one declaration in this file: entities, values, ports, events and use cases share one set of names, and a value or a use case also reserves names made from its own (for example: OrderItemProps, CancelOrderInput)',
    'o nome "Order" é usado por mais de uma declaração neste arquivo: entidades, valores, portas, eventos e casos de uso dividem os mesmos nomes, e um valor ou um caso de uso também reserva nomes feitos a partir do seu (por exemplo: OrderItemProps, CancelOrderInput)',
  ],
  [
    'delta.name-collision',
    '"Made" is listed twice',
    '"Made" is listed twice',
    '"Made" aparece duas vezes na lista',
  ],
  [
    'delta.type-invalid',
    '"money[]" is not an allowed type',
    '"money" is not a type: use text, number, boolean, timestamp, the name of an entity or value declared in this file, or "list of" one of them',
    '"money" não é um tipo: use texto, número, booleano, data-hora, o nome de uma entidade ou de um valor declarado neste arquivo, ou "lista de" um deles',
  ],
  [
    'delta.type-invalid',
    '"text[][][][][][]" nests lists more than 5 levels deep',
    '"text[][][][][][]" nests lists more than 5 levels deep',
    '"text[][][][][][]" tem listas dentro de listas em mais de 5 níveis',
  ],
  [
    'delta.reference-unknown',
    'type "Money" is not declared',
    'type "Money" is not declared in this file: declare it as an entity or a value',
    'o tipo "Money" não está declarado neste arquivo: declare-o como entidade ou valor',
  ],
  [
    'delta.reference-unknown',
    'event "Ghost" is not declared in module "m"',
    'event "Ghost" is not declared in this file',
    'o evento "Ghost" não está declarado neste arquivo',
  ],
  [
    'delta.reference-unknown',
    'state "shipped" is not declared',
    'state "shipped" is not in the states of this entity',
    'o estado "shipped" não está nos estados desta entidade',
  ],
  [
    'delta.reference-unknown',
    'entity "Ghost" is not declared in this Delta or in module "m" of the base',
    'entity "Ghost" is not declared in this file',
    'a entidade "Ghost" não está declarada neste arquivo',
  ],
  [
    'delta.reference-unknown',
    'entity "Ghost" is not declared in module "m"',
    'entity "Ghost" is not declared in this file',
    'a entidade "Ghost" não está declarada neste arquivo',
  ],
  [
    'delta.reference-unknown',
    '"method:Order.ghost" is not declared in module "m"',
    '"Order.ghost" is not a method declared in this file',
    '"Order.ghost" não é um método declarado neste arquivo',
  ],
  [
    'delta.reference-unknown',
    '"method:Order.create" emits "Made", which is missing from emits',
    '"Order.create" emits "Made", so this use case must list "Made" in emits',
    '"Order.create" emite "Made", então este caso de uso precisa listar "Made" em emite',
  ],
  [
    'delta.reference-unknown',
    'event "Made" is not emitted by any method in uses',
    'event "Made" is not emitted by any method this use case uses',
    'o evento "Made" não é emitido por nenhum método que este caso de uso usa',
  ],
  [
    'delta.reference-unknown',
    'port "Ghost" is not declared in module "m"',
    'port "Ghost" is not declared in this file',
    'a porta "Ghost" não está declarada neste arquivo',
  ],
  [
    'delta.reference-unknown',
    '"Ghost" is not an entity or value declared in this file',
    null,
    '"Ghost" não é uma entidade nem um valor declarado neste arquivo',
  ],
  [
    'delta.reference-unknown',
    'use case "ghost_case" is not declared in this file',
    null,
    'o caso de uso "ghost_case" não está declarado neste arquivo',
  ],
  [
    'delta.schema-invalid',
    'must not be empty or whitespace only',
    'this text cannot be empty',
    'este texto não pode ficar vazio',
  ],
  [
    'delta.schema-invalid',
    'a required parameter cannot follow an optional one',
    null,
    'um parâmetro obrigatório não pode vir depois de um opcional',
  ],
  [
    'delta.schema-invalid',
    'must have at most 1000 characters',
    'this text is too long: the limit is 1000 characters',
    'este texto é longo demais: o limite é de 1000 caracteres',
  ],
  [
    'delta.schema-invalid',
    'Too big: expected string to have <=200 characters',
    'this name or text is too long: the limit is 200 characters',
    'este nome ou texto é longo demais: o limite é de 200 caracteres',
  ],
  [
    'delta.schema-invalid',
    'too many items in the "can" list: the limit is 200',
    null,
    'há itens demais na lista "pode": o limite é 200',
  ],
  [
    'delta.schema-invalid',
    'too many items in the "parameter" list: the limit is 20',
    null,
    'há itens demais na lista "parâmetro": o limite é 20',
  ],
  [
    'delta.schema-invalid',
    'Too big: expected array to have <=20 items',
    'too many items in this list: the limit is 20',
    'há itens demais nesta lista: o limite é 20',
  ],
  [
    'validate.operator-name-format',
    'operator:Order_Op: name must be kebab-case with up to 64 characters',
    '"Order_Op" cannot name this operator: use unaccented lowercase letters and digits, with a single hyphen between words, at most 64 characters (for example: order-operator)',
    '"Order_Op" não pode ser o nome deste operador: use letras minúsculas sem acento e dígitos, com um hífen entre as palavras, até 64 caracteres (por exemplo: order-operator)',
  ],
  [
    'validate.operator-approval-unknown',
    'operator:op: requiresApproval cites usecase:v, which is not in useCases',
    'approval lists "v", which is not in the can list of this operator',
    'aprovação lista "v", que não está na lista pode deste operador',
  ],
  [
    'validate.required-empty',
    'operator:op: description is required and cannot be empty',
    'the description of operator "op" cannot be empty',
    'a descrição do operador "op" não pode ficar vazia',
  ],
  [
    'validate.required-empty',
    'operator:op: instructions is required and cannot be empty',
    'the instructions of operator "op" cannot be empty',
    'as instruções do operador "op" não podem ficar vazias',
  ],
  [
    'validate.duplicate-id',
    'duplicate ID operator:op (also declared in m.agentic:9)',
    'operator "op" is declared twice in this file',
    'o operador "op" foi declarado duas vezes neste arquivo',
  ],
  [
    'validate.references-value-object',
    'entity:Order: references can only point to an entity, not to valueobject:Money',
    '"Order" references "Money", which is a value: references accepts only entities (for a value, use contains)',
    '"Order" referencia "Money", que é um valor: referencia só aceita entidade (para um valor, use contém)',
  ],
  [
    'validate.contains-multiple-owners',
    'entity:C is in the contains of more than one owner (entity:A, entity:B)',
    '"C" is contained by more than one entity (A, B): only one entity can contain it',
    '"C" está contido em mais de uma entidade (A, B): só uma entidade pode contê-lo',
  ],
  [
    'validate.contains-cycle',
    'entity:B: contains cycle between entities',
    '"B" is part of a contains loop: an entity cannot contain itself, directly or through other entities',
    '"B" faz parte de um ciclo de contém: uma entidade não pode conter a si mesma, nem direto nem por outras entidades',
  ],
  [
    'validate.port-root-not-aggregate',
    'port:Repo: root cites entity:B, which is not an aggregate root',
    'port "Repo" is of "B", which another entity contains: a port can only be of an entity that no other entity contains',
    'a porta "Repo" é de "B", que outra entidade contém: uma porta só pode ser de uma entidade que nenhuma outra contém',
  ],
];

describe('localize: the table', () => {
  test.each(ROWS)('%s: %s', (code, canonical, en, pt) => {
    expect(localize({ code, message: canonical }, 'en')).toBe(en ?? canonical);
    expect(localize({ code, message: canonical }, 'pt')).toBe(pt);
  });

  test('a name-collision message does not fall into the lang.syntax row', () => {
    const message = '"x" is declared twice in the Delta';
    expect(localize({ code: 'delta.name-collision', message }, 'pt')).toBe(
      '"x" foi declarado duas vezes neste arquivo',
    );
    expect(localize({ code: 'lang.syntax', message }, 'pt')).toBe(message);
  });

  test('prefixes are stripped from the groups, not from the finished sentence', () => {
    const en = localize(
      {
        code: 'delta.invalid-identifier',
        message: '"entity:order" is not a valid PascalCase entity name',
      },
      'en',
    );
    expect(en.startsWith('"order" cannot name this entity: start')).toBe(true);
    expect(
      localize(
        {
          code: 'delta.invalid-identifier',
          message: '"x" clashes with a built-in or inherited member',
        },
        'en',
      ),
    ).toBe('"x" cannot name this method: the framework already uses that name');
    expect(
      localize(
        {
          code: 'validate.contains-multiple-owners',
          message:
            'entity:C is in the contains of more than one owner (entity:A, entity:B)',
        },
        'pt',
      ),
    ).toBe(
      '"C" está contido em mais de uma entidade (A, B): só uma entidade pode contê-lo',
    );
  });

  test('a message with no matching row comes back unchanged in both languages', () => {
    for (const code of [
      'lang.syntax',
      'delta.schema-invalid',
      'validate.contains-cycle',
    ] as const) {
      expect(localize({ code, message: 'something else' }, 'en')).toBe(
        'something else',
      );
      expect(localize({ code, message: 'something else' }, 'pt')).toBe(
        'something else',
      );
    }
    // right text, wrong code
    expect(
      localize(
        {
          code: 'lang.syntax',
          message: 'must not be empty or whitespace only',
        },
        'pt',
      ),
    ).toBe('must not be empty or whitespace only');
  });

  test('a message that only contains a pattern is not rewritten (anchored)', () => {
    expect(
      localize(
        {
          code: 'lang.syntax',
          message: 'x text is not closed on the same line',
        },
        'pt',
      ),
    ).toBe('x text is not closed on the same line');
  });

  test('a pattern spans line breaks', () => {
    expect(
      localize(
        { code: 'lang.syntax', message: 'unknown character "\n"' },
        'pt',
      ),
    ).toBe('caractere desconhecido "\n"');
  });
});

describe('localize: dictionaries of expected and found', () => {
  const EXPECTED: readonly (readonly [string, string])[] = [
    ['module', 'módulo'],
    [
      'entity, value, event, port, usecase or operator',
      'entidade, valor, evento, porta, caso-de-uso ou operador',
    ],
    ['a name', 'um nome'],
    ['a text in double quotes', 'um texto entre aspas'],
    ['of', 'de'],
    [
      'states, data, rule, contains, references or a method',
      'estados, dados, regra, contém, referencia ou um método',
    ],
    ['example', 'exemplo'],
    ['given', 'dado'],
    ['when', 'quando'],
    ['then', 'então'],
    ['a name or ")"', 'um nome ou ")"'],
    ['"," or ")"', '"," ou ")"'],
    ['":" or a text in double quotes', '":" ou um texto entre aspas'],
    ['a transition, emits, uses or rule', 'uma transição, emite, usa ou regra'],
    ['"|" or "->"', '"|" ou "->"'],
    ['a name or "}"', 'um nome ou "}"'],
    ['a method or "}"', 'um método ou "}"'],
    [
      'when, unless, input, output, uses, emits or needs',
      'quando, exceto, entrada, saída, usa, emite ou precisa',
    ],
    ['instructions, can or approval', 'instruções, pode ou aprovação'],
    ['instructions', 'instruções'],
    ['can', 'pode'],
  ];

  test.each(EXPECTED)('expected %s', (en, pt) => {
    const message = `expected ${en}, found "x"`;
    expect(localize({ code: 'lang.syntax', message }, 'pt')).toBe(
      `esperava ${pt}, encontrou "x"`,
    );
    expect(localize({ code: 'lang.syntax', message }, 'en')).toBe(message);
  });

  test('a list named "constructor" keeps its name, not a function body', () => {
    expect(
      localize(
        {
          code: 'delta.schema-invalid',
          message: 'too many items in the "constructor" list: the limit is 200',
        },
        'pt',
      ),
    ).toBe('há itens demais na lista "constructor": o limite é 200');
  });

  test.each(['constructor', 'toString', '__proto__', 'hasOwnProperty'])(
    '%s is text, never a function from the prototype',
    (word) => {
      expect(
        localize(
          { code: 'lang.syntax', message: `expected ${word}, found "x"` },
          'pt',
        ),
      ).toBe(`esperava ${word}, encontrou "x"`);
      expect(
        localize(
          { code: 'lang.syntax', message: `expected a name, found ${word}` },
          'pt',
        ),
      ).toBe(`esperava um nome, encontrou ${word}`);
      expect(
        localize(
          { code: 'lang.syntax', message: `${word} is declared twice` },
          'pt',
        ),
      ).toBe(`"${word}" aparece duas vezes`);
    },
  );

  test('a label outside the dictionary stays as it is', () => {
    expect(
      localize(
        { code: 'lang.syntax', message: 'expected a banana, found "x"' },
        'pt',
      ),
    ).toBe('esperava a banana, encontrou "x"');
  });

  test.each([
    ['a text', 'um texto'],
    ['the end of the file', 'o fim do arquivo'],
    ['"foo"', '"foo"'],
    ['"a, found b"', '"a, found b"'],
  ])('found %s', (en, pt) => {
    expect(
      localize(
        { code: 'lang.syntax', message: `expected a name, found ${en}` },
        'pt',
      ),
    ).toBe(`esperava um nome, encontrou ${pt}`);
  });

  test.each([
    ['states', 'estados'],
    ['data', 'dados'],
    ['the transition', 'a transição'],
    ['emits', 'emite'],
    ['contains', 'contém'],
    ['references', 'referencia'],
    ['when', 'quando'],
    ['unless', 'exceto'],
    ['input', 'entrada'],
    ['output', 'saída'],
    ['uses', 'usa'],
    ['needs', 'precisa'],
    ['instructions', 'instruções'],
    ['can', 'pode'],
    ['approval', 'aprovação'],
    ['banana', 'banana'],
  ])('declared twice: %s', (en, pt) => {
    expect(
      localize(
        { code: 'lang.syntax', message: `${en} is declared twice` },
        'pt',
      ),
    ).toBe(`"${pt}" aparece duas vezes`);
  });
});
