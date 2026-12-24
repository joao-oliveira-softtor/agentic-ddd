import type { ErrorCode } from '../../contracts/codes';
import { KEYWORDS } from './keywords';

export type Language = 'en' | 'pt';

const PORTUGUESE = new Set(
  Object.values(KEYWORDS).flatMap((row) => row.slice(1)),
);
// BOM and blank space are `\s`; then the first word, in NFC so that "o" + accent is one letter.
// A comment runs to the end of its line (the lookahead), so no split of it can be retried: linear.
const FIRST_WORD = /^(?:\s|\/\/[^\n]*(?![^\n]))*([\p{L}\p{N}_-]+)/u;

export function languageOf(source: string): Language {
  const word = FIRST_WORD.exec(source.normalize('NFC'))?.[1];
  return word !== undefined && PORTUGUESE.has(word.toLowerCase()) ? 'pt' : 'en';
}

const EXPECTED: Readonly<Record<string, string>> = {
  module: 'módulo',
  'entity, value, event, port, usecase or operator':
    'entidade, valor, evento, porta, caso-de-uso ou operador',
  'a name': 'um nome',
  'a text in double quotes': 'um texto entre aspas',
  of: 'de',
  'states, data, rule, contains, references or a method':
    'estados, dados, regra, contém, referencia ou um método',
  example: 'exemplo',
  given: 'dado',
  when: 'quando',
  // eslint-disable-next-line unicorn/no-thenable
  then: 'então',
  'a name or ")"': 'um nome ou ")"',
  '"," or ")"': '"," ou ")"',
  '":" or a text in double quotes': '":" ou um texto entre aspas',
  'a transition, emits, uses or rule': 'uma transição, emite, usa ou regra',
  '"|" or "->"': '"|" ou "->"',
  'a name or "}"': 'um nome ou "}"',
  'a method or "}"': 'um método ou "}"',
  'when, unless, input, output, uses, emits or needs':
    'quando, exceto, entrada, saída, usa, emite ou precisa',
  'instructions, can or approval': 'instruções, pode ou aprovação',
  instructions: 'instruções',
  can: 'pode',
  'a number': 'um número',
};

const FOUND: Readonly<Record<string, string>> = {
  'a text': 'um texto',
  'the end of the file': 'o fim do arquivo',
};

const TWICE: Readonly<Record<string, string>> = {
  states: 'estados',
  data: 'dados',
  'the transition': 'a transição',
  emits: 'emite',
  contains: 'contém',
  references: 'referencia',
  when: 'quando',
  unless: 'exceto',
  input: 'entrada',
  output: 'saída',
  uses: 'usa',
  needs: 'precisa',
  instructions: 'instruções',
  can: 'pode',
  approval: 'aprovação',
};

type Fill = (groups: readonly string[]) => string;
type Text = string | Fill;

interface Row {
  readonly code: ErrorCode;
  readonly pattern: RegExp;
  readonly en: Fill | null; // null: keep the canonical message
  readonly pt: Fill;
  readonly strip: boolean; // drop the type prefixes from the groups (delta.* and validate.*)
}

const fill =
  (template: string): Fill =>
  (groups) =>
    template.replace(/\$(\d)/g, (_, n: string) => groups[Number(n) - 1] ?? '');

// `\|` in the plan's tables is a plain `|`; the source here is the pattern itself.
const row = (
  code: ErrorCode,
  source: string,
  en: string | null,
  pt: Text,
): Row => ({
  code,
  pattern: new RegExp(`^${source}$`, 's'),
  en: en === null ? null : fill(en),
  pt: typeof pt === 'string' ? fill(pt) : pt,
  strip: !code.startsWith('lang.'),
});

const PASCAL_EN =
  'start with a capital letter, use only unaccented letters and digits, and avoid words the programming language already uses, such as Date or Map (for example: Order, OrderItem)';
const PASCAL_PT =
  'comece com letra maiúscula, use só letras sem acento e dígitos, e evite palavras que a linguagem de programação já usa, como Date ou Map (por exemplo: Order, OrderItem)';
const NOT_DECLARED = 'delta.reference-unknown';
// The English list word is a Keyword id (its Portuguese spelling is the second one in KEYWORDS) or one of four by hand.
const HAND_PT: Readonly<Record<string, string>> = {
  method: 'método',
  parameter: 'parâmetro',
  field: 'campo',
  transition: 'transição',
};
const listWordPt = (word: string): string =>
  Object.hasOwn(KEYWORDS, word)
    ? KEYWORDS[word as keyof typeof KEYWORDS][1]!
    : Object.hasOwn(HAND_PT, word)
      ? HAND_PT[word]
      : word;
const LINK_PT: Readonly<Record<string, string>> = {
  ' contains ': ' contém ',
  ' uses ': ' usa ',
  ' is done after ': ' é feito depois de ',
  ' and ': ' e ',
  '(static, done with ': '(estático, feito com ',
};
const linksPt = (steps: string): string =>
  Object.entries(LINK_PT).reduce((s, [en, pt]) => s.replaceAll(en, pt), steps);
const BAD_NAME = 'delta.invalid-identifier';
const COLLISION = 'delta.name-collision';
const SCHEMA = 'delta.schema-invalid';

const pascal = (kind: string, en: string, pt: string): Row =>
  row(
    BAD_NAME,
    String.raw`(".*") is not a valid PascalCase ${kind} name`,
    `$1 cannot name this ${en}: ${PASCAL_EN}`,
    `$1 não pode ser o nome ${pt}: ${PASCAL_PT}`,
  );

const ROWS: readonly Row[] = [
  row(
    'lang.constraint-invalid',
    '"integer" applies only to number fields',
    null,
    '"inteiro" só vale para campos numéricos',
  ),
  row(
    'lang.constraint-invalid',
    '"min" applies only to text, number and list fields',
    null,
    '"mín" só vale para campos de texto, numéricos e listas',
  ),
  row(
    'lang.constraint-invalid',
    '"values" applies only to text fields',
    null,
    '"valores" só vale para campos de texto',
  ),
  row(
    'lang.constraint-invalid',
    '"min" and "values" cannot be combined on a text field',
    null,
    '"mín" e "valores" não podem ser usados juntos num campo de texto',
  ),
  row(
    'lang.constraint-invalid',
    '"values" lists more than (\\d+) values',
    null,
    '"valores" lista mais de $1 valores',
  ),
  row(
    'lang.constraint-invalid',
    'a value of "values" is blank or longer than (\\d+) characters',
    null,
    'um valor de "valores" está em branco ou passa de $1 caracteres',
  ),
  row(
    'lang.constraint-invalid',
    'a description is blank or longer than (\\d+) characters',
    null,
    'a descrição está em branco ou passa de $1 caracteres',
  ),
  row(
    'lang.constraint-invalid',
    '"min" is above 9007199254740991',
    null,
    '"mín" passa de 9007199254740991',
  ),
  row(
    'lang.constraint-invalid',
    'values lists (".*") twice',
    null,
    '"valores" lista $1 duas vezes',
  ),
  row(
    'lang.constraint-invalid',
    'a field of a declared type cannot have constraints or a description',
    null,
    'um campo de tipo declarado não pode ter restrições nem descrição',
  ),
  row(
    'lang.not-proposable',
    'operators, relations .*',
    null,
    'operators, relações (contém, referencia) e dados de entidade ainda não podem ser propostos em texto: proponha só entidades, valores, eventos, portas e casos de uso novos',
  ),
  row(
    'lang.not-proposable',
    'field constraints and descriptions .*',
    null,
    'restrições e descrições de campo (mín, inteiro, valores, a descrição de um campo) não podem ser propostas em texto para um módulo escrito em decorators',
  ),
  row(
    'lang.syntax',
    String.raw`unknown character (".*")`,
    null,
    'caractere desconhecido $1',
  ),
  row(
    'lang.syntax',
    'text is not closed on the same line',
    null,
    'o texto não foi fechado na mesma linha',
  ),
  row(
    'lang.syntax',
    String.raw`unknown escape (".*")`,
    null,
    'escape desconhecido $1',
  ),
  // Lazy first group: the label never holds ", found ", but a found text between quotes may.
  row(
    'lang.syntax',
    'expected (.+?), found (.+)',
    null,
    ([wanted = '', got = '']) =>
      `esperava ${Object.hasOwn(EXPECTED, wanted) ? EXPECTED[wanted] : wanted}, encontrou ${Object.hasOwn(FOUND, got) ? FOUND[got] : got}`,
  ),
  row(
    'lang.syntax',
    '(.+) is declared twice',
    null,
    ([word = '']) =>
      `"${Object.hasOwn(TWICE, word) ? TWICE[word] : word}" aparece duas vezes`,
  ),
  row(
    BAD_NAME,
    String.raw`(".*") is not a valid kebab-case module name`,
    '$1 cannot name the module: use unaccented lowercase letters and digits, with a single hyphen between words (for example: orders, customer-care)',
    '$1 não pode ser o nome do módulo: use letras minúsculas sem acento e dígitos, com um hífen entre as palavras (por exemplo: orders, customer-care)',
  ),
  pascal('entity', 'entity', 'desta entidade'),
  pascal('value object', 'value', 'deste valor'),
  pascal('port', 'port', 'desta porta'),
  pascal('event', 'event', 'deste evento'),
  row(
    BAD_NAME,
    String.raw`(".*") is not a valid snake_case use-case name`,
    '$1 cannot name this use case: use unaccented lowercase letters and digits, with a single underscore between words, at most 64 characters (for example: cancel_order)',
    '$1 não pode ser o nome deste caso de uso: use letras minúsculas sem acento e dígitos, com um sublinhado entre as palavras, até 64 caracteres (por exemplo: cancel_order)',
  ),
  row(
    BAD_NAME,
    String.raw`(".*") is not a valid camelCase method name`,
    '$1 cannot name this method: start with a lowercase letter and use only unaccented letters and digits (for example: cancel, addItem)',
    '$1 não pode ser o nome deste método: comece com letra minúscula e use só letras sem acento e dígitos (por exemplo: cancel, addItem)',
  ),
  row(
    BAD_NAME,
    String.raw`(".*") is not a valid camelCase parameter name`,
    '$1 cannot name this parameter: start with a lowercase letter, use only unaccented letters and digits, and avoid words the programming language already uses, such as class or new (for example: reason, orderId)',
    '$1 não pode ser o nome deste parâmetro: comece com letra minúscula, use só letras sem acento e dígitos, e evite palavras que a linguagem de programação já usa, como class ou new (por exemplo: reason, orderId)',
  ),
  row(
    BAD_NAME,
    String.raw`(".*") is not a valid field name`,
    '$1 cannot name this field: start with a lowercase letter and use only unaccented letters, digits and underscores (for example: total, unit_price)',
    '$1 não pode ser o nome deste campo: comece com letra minúscula e use só letras sem acento, dígitos e sublinhados (por exemplo: total, unit_price)',
  ),
  row(
    BAD_NAME,
    String.raw`(".*") is not a valid kebab-case invariant id`,
    '$1 cannot identify this rule: use unaccented lowercase letters and digits, with a single hyphen between words (for example: total-not-negative)',
    '$1 não pode ser o identificador desta regra: use letras minúsculas sem acento e dígitos, com um hífen entre as palavras (por exemplo: total-nao-negativo)',
  ),
  row(
    BAD_NAME,
    String.raw`(".*") clashes with a built-in or inherited member`,
    '$1 cannot name this method: the framework already uses that name',
    '$1 não pode ser o nome deste método: o framework já usa esse nome',
  ),
  row(
    BAD_NAME,
    String.raw`(".*") is a reserved Windows device name and cannot be a file name`,
    '$1 cannot be used as a name: Windows reserves it',
    '$1 não pode ser usado como nome: o Windows reserva essa palavra',
  ),
  row(
    BAD_NAME,
    String.raw`class (".*") would shadow a name the generated file uses`,
    'this use case cannot have this name: written without underscores ($1) it is a word the programming language already uses',
    'este caso de uso não pode ter este nome: sem os sublinhados ($1) ele vira uma palavra que a linguagem de programação já usa',
  ),
  row(
    BAD_NAME,
    String.raw`port (".*") would give a constructor parameter named after a reserved word`,
    'port $1 cannot be needed under this name: with a lowercase first letter it is a word the programming language already uses',
    'a porta $1 não pode ser usada com este nome: com a primeira letra minúscula ele vira uma palavra que a linguagem de programação já usa',
  ),
  row(
    BAD_NAME,
    String.raw`"method:(.*)" must look like method:Entity.method`,
    '"$1" does not name a method: write the entity, a dot and the method, with the entity starting with a capital letter and the method with a lowercase letter, both with unaccented letters and digits only (for example: Order.cancel)',
    '"$1" não indica um método: escreva a entidade, um ponto e o método, a entidade começando com maiúscula e o método com minúscula, os dois só com letras sem acento e dígitos (por exemplo: Order.cancel)',
  ),
  row(
    'verify.tactical-foreign-root',
    '(".*") cannot be the type of a data field of (".*"): .*',
    null,
    '$1 não pode ser o tipo de um campo dos dados de $2: é a raiz de outro agregado: guarde o id, como texto',
  ),
  row(
    'verify.tactical-foreign-child',
    '(".*") cannot be the type of a data field of (".*"): .*',
    null,
    '$1 não pode ser o tipo de um campo dos dados de $2: é de outro agregado: guarde o id, como texto',
  ),
  row(
    'verify.tactical-vo-outside-contains',
    '(".*") cannot be the type of a data field of (".*"): .*',
    null,
    '$1 não pode ser o tipo de um campo dos dados de $2: não está no contém da entidade: acrescente lá',
  ),
  row(
    BAD_NAME,
    '"id" cannot be a data field: .*',
    null,
    '"id" não pode ser um campo dos dados: toda entidade já tem o seu id',
  ),
  row(
    BAD_NAME,
    '"state" cannot be a data field: .*',
    null,
    '"state" não pode ser um campo dos dados: o estado atual já vem dos estados da entidade',
  ),
  row(
    BAD_NAME,
    '"data" cannot name a method of an entity that declares data: .*',
    null,
    '"data" não pode ser o nome de um método de uma entidade que declara dados: a classe gerada já o usa',
  ),
  row(
    COLLISION,
    'the data of entity (".*") takes the name (".*"), which another declaration in this file has',
    null,
    'os dados da entidade $1 ocupam o nome $2, que outra declaração deste arquivo tem',
  ),
  row(
    COLLISION,
    String.raw`(".*") is declared twice in the Delta`,
    '$1 is declared twice in this file',
    '$1 foi declarado duas vezes neste arquivo',
  ),
  row(
    COLLISION,
    String.raw`class (".*") \(".*"\) is already declared in this Delta`,
    'the name $1 is used by more than one declaration in this file: entities, values, ports, events and use cases share one set of names, and a value or a use case also reserves names made from its own (for example: OrderItemProps, CancelOrderInput)',
    'o nome $1 é usado por mais de uma declaração neste arquivo: entidades, valores, portas, eventos e casos de uso dividem os mesmos nomes, e um valor ou um caso de uso também reserva nomes feitos a partir do seu (por exemplo: OrderItemProps, CancelOrderInput)',
  ),
  row(
    COLLISION,
    String.raw`(".*") already exists in the base; removing or redeclaring existing items is not supported`,
    null,
    '$1 já existe no projeto; esta proposta só acrescenta itens novos',
  ),
  row(
    COLLISION,
    String.raw`class (".*") \((".*")\) already exists in the base; removing or renaming existing items is not supported`,
    null,
    '$1 ($2) já existe no projeto; esta proposta só acrescenta itens novos',
  ),
  row(
    COLLISION,
    String.raw`(".*") is listed twice`,
    '$1 is listed twice',
    '$1 aparece duas vezes na lista',
  ),
  row(
    'delta.type-invalid',
    String.raw`"(.*?)(?:\[\])*" is not an allowed type`,
    '"$1" is not a type: use text, number, boolean, timestamp, the name of an entity or value declared in this file, or "list of" one of them',
    '"$1" não é um tipo: use texto, número, booleano, data-hora, o nome de uma entidade ou de um valor declarado neste arquivo, ou "lista de" um deles',
  ),
  row(
    'delta.type-invalid',
    String.raw`(".*") nests lists more than (\d+) levels deep`,
    '$1 nests lists more than $2 levels deep',
    '$1 tem listas dentro de listas em mais de $2 níveis',
  ),
  row(
    NOT_DECLARED,
    String.raw`type (".*") is not declared`,
    'type $1 is not declared in this file: declare it as an entity or a value',
    'o tipo $1 não está declarado neste arquivo: declare-o como entidade ou valor',
  ),
  row(
    NOT_DECLARED,
    String.raw`event (".*") is not declared in module ".*"`,
    'event $1 is not declared in this file',
    'o evento $1 não está declarado neste arquivo',
  ),
  row(
    NOT_DECLARED,
    String.raw`state (".*") is not declared`,
    'state $1 is not in the states of this entity',
    'o estado $1 não está nos estados desta entidade',
  ),
  row(
    NOT_DECLARED,
    String.raw`entity (".*") is not declared in (?:module|this Delta or in module) ".*"(?: of the base)?`,
    'entity $1 is not declared in this file',
    'a entidade $1 não está declarada neste arquivo',
  ),
  row(
    NOT_DECLARED,
    String.raw`"method:(.*)" is not declared in module ".*"`,
    '"$1" is not a method declared in this file',
    '"$1" não é um método declarado neste arquivo',
  ),
  row(
    NOT_DECLARED,
    '"method:(.*)" cannot use itself',
    '"$1" cannot use itself',
    '"$1" não pode usar a si mesmo',
  ),
  row(
    NOT_DECLARED,
    String.raw`"method:(.*)" emits (".*"), which is missing from emits`,
    '"$1" emits $2, so this use case must list $2 in emits',
    '"$1" emite $2, então este caso de uso precisa listar $2 em emite',
  ),
  row(
    NOT_DECLARED,
    String.raw`event (".*") is not emitted by any method in uses`,
    'event $1 is not emitted by any method this use case uses',
    'o evento $1 não é emitido por nenhum método que este caso de uso usa',
  ),
  row(
    NOT_DECLARED,
    String.raw`port (".*") is not declared in module ".*"`,
    'port $1 is not declared in this file',
    'a porta $1 não está declarada neste arquivo',
  ),
  row(
    NOT_DECLARED,
    String.raw`(".*") is not an entity or value declared in this file`,
    null,
    '$1 não é uma entidade nem um valor declarado neste arquivo',
  ),
  row(
    NOT_DECLARED,
    String.raw`use case (".*") is not declared in this file`,
    null,
    'o caso de uso $1 não está declarado neste arquivo',
  ),
  row(
    SCHEMA,
    'must not be empty or whitespace only',
    'this text cannot be empty',
    'este texto não pode ficar vazio',
  ),
  row(
    SCHEMA,
    'a required parameter cannot follow an optional one',
    null,
    'um parâmetro obrigatório não pode vir depois de um opcional',
  ),
  row(
    SCHEMA,
    String.raw`must have at most (\d+) characters`,
    'this text is too long: the limit is $1 characters',
    'este texto é longo demais: o limite é de $1 caracteres',
  ),
  row(
    SCHEMA,
    String.raw`Too big: expected string to have <=(\d+) characters`,
    'this name or text is too long: the limit is $1 characters',
    'este nome ou texto é longo demais: o limite é de $1 caracteres',
  ),
  row(
    SCHEMA,
    String.raw`too many items in the "(.+)" list: the limit is (\d+)`,
    null,
    ([word, limit]) =>
      `há itens demais na lista "${listWordPt(word!)}": o limite é ${limit}`,
  ),
  row(
    SCHEMA,
    String.raw`Too big: expected array to have <=(\d+) items`,
    'too many items in this list: the limit is $1',
    'há itens demais nesta lista: o limite é $1',
  ),
  row(
    'validate.operator-name-format',
    'operator:(.*): name must be kebab-case with up to 64 characters',
    '"$1" cannot name this operator: use unaccented lowercase letters and digits, with a single hyphen between words, at most 64 characters (for example: order-operator)',
    '"$1" não pode ser o nome deste operador: use letras minúsculas sem acento e dígitos, com um hífen entre as palavras, até 64 caracteres (por exemplo: order-operator)',
  ),
  row(
    'validate.operator-approval-unknown',
    'operator:(.*): requiresApproval cites usecase:(.*), which is not in useCases',
    'approval lists "$2", which is not in the can list of this operator',
    'aprovação lista "$2", que não está na lista pode deste operador',
  ),
  row(
    'validate.required-empty',
    'operator:(.*): description is required and cannot be empty',
    'the description of operator "$1" cannot be empty',
    'a descrição do operador "$1" não pode ficar vazia',
  ),
  row(
    'validate.required-empty',
    'operator:(.*): instructions is required and cannot be empty',
    'the instructions of operator "$1" cannot be empty',
    'as instruções do operador "$1" não podem ficar vazias',
  ),
  row(
    'validate.duplicate-id',
    String.raw`duplicate ID operator:(.*) \(also declared in .*\)`,
    'operator "$1" is declared twice in this file',
    'o operador "$1" foi declarado duas vezes neste arquivo',
  ),
  row(
    'validate.references-value-object',
    'entity:(.*): references can only point to an entity, not to valueobject:(.*)',
    '"$1" references "$2", which is a value: references accepts only entities (for a value, use contains)',
    '"$1" referencia "$2", que é um valor: referencia só aceita entidade (para um valor, use contém)',
  ),
  row(
    'validate.contains-multiple-owners',
    String.raw`entity:(.*) is in the contains of more than one owner \((.*)\)`,
    '"$1" is contained by more than one entity ($2): only one entity can contain it',
    '"$1" está contido em mais de uma entidade ($2): só uma entidade pode contê-lo',
  ),
  row(
    'validate.contains-cycle',
    'entity:(.*): contains cycle between entities',
    '"$1" is part of a contains loop: an entity cannot contain itself, directly or through other entities',
    '"$1" faz parte de um ciclo de contém: uma entidade não pode conter a si mesma, nem direto nem por outras entidades',
  ),
  row(
    'validate.method-uses-cycle',
    'uses cycle between methods: (.*)',
    'these methods use each other in a loop, so none can be done first: $1',
    'estes métodos usam uns aos outros em círculo, então nenhum pode ser feito primeiro: $1',
  ),
  row(
    'validate.method-uses-cycle',
    String.raw`uses cycle between items: (.*)\. Take one of these links out`,
    'these items wait for each other in a loop, so none can be done first: $1. Take one of these links out: a use case can call the methods in turn',
    ([steps = '']) =>
      `estes itens esperam uns pelos outros em círculo, então nenhum pode ser feito primeiro: ${linksPt(steps)}. Tire uma destas ligações: um caso de uso pode chamar os métodos um depois do outro`,
  ),
  row(
    'validate.port-root-not-aggregate',
    'port:(.*): root cites entity:(.*), which is not an aggregate root',
    'port "$1" is of "$2", which another entity contains: a port can only be of an entity that no other entity contains',
    'a porta "$1" é de "$2", que outra entidade contém: uma porta só pode ser de uma entidade que nenhuma outra contém',
  ),
];

const TYPE_PREFIX =
  /\b(?:entity|valueobject|usecase|method|invariant|event|port|operator):/g;

export function localize(
  error: { readonly code: ErrorCode; readonly message: string },
  language: Language,
): string {
  for (const { code, pattern, en, pt, strip } of ROWS) {
    if (code !== error.code) continue;
    const match = pattern.exec(error.message);
    if (!match) continue;
    const text = language === 'en' ? en : pt;
    if (text === null) return error.message;
    const groups = match
      .slice(1)
      .map((g) => (strip ? g.replace(TYPE_PREFIX, '') : g));
    return text(groups);
  }
  return error.message;
}
