export type Keyword =
  | 'module'
  | 'entity'
  | 'value'
  | 'event'
  | 'of'
  | 'states'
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
  | 'approval';

// The first spelling of each row is the English one. Keywords are not reserved words: the parser
// only asks for one where the grammar expects it.
export const KEYWORDS: Readonly<Record<Keyword, readonly string[]>> = {
  module: ['module', 'módulo', 'modulo'],
  entity: ['entity', 'entidade'],
  value: ['value', 'valor'],
  event: ['event', 'evento'],
  of: ['of', 'de'],
  states: ['states', 'estados'],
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
};

// Both sides are NFC (the lexer normalizes), so a plain comparison is letter by letter.
export function isKeyword(text: string, keyword: Keyword): boolean {
  return KEYWORDS[keyword].includes(text);
}
