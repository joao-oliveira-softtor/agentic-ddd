import { PRIMITIVE_NAMES } from '../bundle/neutral';
export type Keyword =
  | 'module'
  | 'entity'
  | 'value'
  | 'event'
  | 'of'
  | 'states'
  | 'data'
  | 'rule'
  | 'example'
  | 'given'
  | 'when'
  | 'then'
  | 'static'
  | 'emits'
  | 'port'
  | 'usecase'
  | 'unless'
  | 'input'
  | 'output'
  | 'uses'
  | 'needs'
  | 'contains'
  | 'references'
  | 'operator'
  | 'instructions'
  | 'can'
  | 'approval'
  | 'list'
  | 'integer'
  | 'min'
  | 'values';

// The first spelling of each row is the English one. Keywords are not reserved words: the parser
// only asks for one where the grammar expects it.
export const KEYWORDS: Readonly<Record<Keyword, readonly string[]>> = {
  module: ['module', 'módulo', 'modulo'],
  entity: ['entity', 'entidade'],
  value: ['value', 'valor'],
  event: ['event', 'evento'],
  of: ['of', 'de'],
  states: ['states', 'estados'],
  data: ['data', 'dados'],
  rule: ['rule', 'regra'],
  example: ['example', 'exemplo'],
  given: ['given', 'dado'],
  when: ['when', 'quando'],
  // eslint-disable-next-line unicorn/no-thenable
  then: ['then', 'então', 'entao'],
  static: ['static', 'estático', 'estatico'],
  emits: ['emits', 'emite'],
  port: ['port', 'porta'],
  usecase: ['usecase', 'caso-de-uso'],
  unless: ['unless', 'exceto'],
  input: ['input', 'entrada'],
  output: ['output', 'saída', 'saida'],
  uses: ['uses', 'usa'],
  needs: ['needs', 'precisa'],
  contains: ['contains', 'contém', 'contem'],
  references: ['references', 'referencia'],
  operator: ['operator', 'operador'],
  instructions: ['instructions', 'instruções', 'instrucoes'],
  can: ['can', 'pode'],
  approval: ['approval', 'aprovação', 'aprovacao'],
  list: ['list', 'lista'],
  integer: ['integer', 'inteiro'],
  min: ['min', 'mín'],
  values: ['values', 'valores'],
};

// Not grammar words: names the type position reads as the Delta's primitive types. The first
// spelling is the one the spec prints (PRIMITIVE_NAMES).
export const TYPE_WORDS: Readonly<
  Record<'string' | 'number' | 'boolean' | 'Date', readonly string[]>
> = {
  string: [PRIMITIVE_NAMES.string, 'texto'],
  number: [PRIMITIVE_NAMES.number, 'número', 'numero'],
  boolean: [PRIMITIVE_NAMES.boolean, 'booleano'],
  Date: [PRIMITIVE_NAMES.Date, 'data-hora'],
};

// Both sides are NFC (the lexer normalizes), so a plain comparison is letter by letter.
export function isKeyword(text: string, keyword: Keyword): boolean {
  return KEYWORDS[keyword].includes(text);
}
