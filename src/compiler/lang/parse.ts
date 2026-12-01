import { KEYWORDS, isKeyword, type Keyword } from './keywords';
import { tokenize, type LangError, type Position, type Token } from './tokens';

export type Positions = ReadonlyMap<string, Position>;
export type ParseResult =
  | { ok: true; delta: unknown; positions: Positions }
  | { ok: false; errors: LangError[] };

type Obj = Record<string, unknown>;
interface MethodOut extends Obj {
  emits?: string[];
  transition?: { from: string[]; to: string };
  invariants?: Obj[];
}
interface EntityOut extends Obj {
  invariants: Obj[];
  methods: MethodOut[];
  states?: string[];
}
interface DeltaOut {
  module: string;
  entities: EntityOut[];
  valueObjects: Obj[];
  events: Obj[];
  ports: never[];
  useCases: never[];
}

const LAST_SEGMENT = /(\[\d+\]|\.[^.[\]]+)$/;
const START: Position = { line: 1, column: 1 };

/** The position of `path`, or of its closest parent that has one; 1:1 when none does. */
export function positionOf(positions: Positions, path: string): Position {
  for (let p = path; p !== ''; p = p.replace(LAST_SEGMENT, '')) {
    const found = positions.get(p);
    if (found) return found;
    if (!LAST_SEGMENT.test(p)) break;
  }
  return START;
}

// Thrown by the parser, caught only in parseLang.
class SyntaxFail extends Error {
  constructor(readonly error: LangError) {
    super(error.message);
  }
}

function found(t: Token): string {
  switch (t.kind) {
    case 'text':
      return 'a text';
    case 'end':
      return 'the end of the file';
    case 'name':
    case 'sign':
      return `"${t.value}"`;
    default:
      throw new Error('Unhandled case: ' + String(t.kind satisfies never));
  }
}

const TEXT = 'a text in double quotes';

class Parser {
  private i = 0;
  readonly positions = new Map<string, Position>();

  constructor(private readonly tokens: readonly Token[]) {}

  private at(n = 0): Token {
    return this.tokens[Math.min(this.i + n, this.tokens.length - 1)] as Token;
  }

  private next(): Token {
    const t = this.at();
    if (t.kind !== 'end') this.i++;
    return t;
  }

  private sign(value: string, n = 0): boolean {
    const t = this.at(n);
    return t.kind === 'sign' && t.value === value;
  }

  private word(keyword: Keyword, n = 0): boolean {
    const t = this.at(n);
    return t.kind === 'name' && isKeyword(t.value, keyword);
  }

  private fail(message: string): never {
    const { line, column } = this.at();
    throw new SyntaxFail({ code: 'lang.syntax', message, line, column });
  }

  private expected(what: string): never {
    return this.fail(`expected ${what}, found ${found(this.at())}`);
  }

  private mark(path: string, t: Token): void {
    this.positions.set(path, { line: t.line, column: t.column });
  }

  private takeSign(value: string, what = `"${value}"`): Token {
    if (!this.sign(value)) this.expected(what);
    return this.next();
  }

  private takeWord(keyword: Keyword): Token {
    if (!this.word(keyword)) this.expected(KEYWORDS[keyword][0]);
    return this.next();
  }

  private takeName(what = 'a name'): Token {
    if (this.at().kind !== 'name') this.expected(what);
    return this.next();
  }

  private nameAt(path: string): string {
    const t = this.takeName();
    this.mark(path, t);
    return t.value;
  }

  private textAt(path: string): string {
    if (this.at().kind !== 'text') this.expected(TEXT);
    const t = this.next();
    this.mark(path, t);
    return t.value;
  }

  file(): DeltaOut {
    this.takeWord('module');
    const delta: DeltaOut = {
      module: this.nameAt('module'),
      entities: [],
      valueObjects: [],
      events: [],
      ports: [],
      useCases: [],
    };
    while (this.at().kind !== 'end') this.declaration(delta);
    return delta;
  }

  private declaration(d: DeltaOut): void {
    if (this.word('entity')) d.entities.push(this.entity(d.entities.length));
    else if (this.word('value')) {
      d.valueObjects.push(this.valueObject(d.valueObjects.length));
    } else if (this.word('event')) d.events.push(this.event(d.events.length));
    else this.expected('entity, value or event');
  }

  private entity(index: number): EntityOut {
    const path = `entities[${index}]`;
    const name = this.declared(path);
    const description = this.textAt(`${path}.description`);
    this.takeSign('{');
    const e: EntityOut = { name, description, invariants: [], methods: [] };
    while (!this.sign('}')) this.member(path, e);
    this.next();
    return e;
  }

  private methodAhead(): boolean {
    if (this.at().kind === 'name' && this.sign('(', 1)) return true;
    return (
      this.word('static') && this.at(1).kind === 'name' && this.sign('(', 2)
    );
  }

  private member(path: string, e: EntityOut): void {
    if (this.methodAhead()) {
      e.methods.push(this.method(`${path}.methods[${e.methods.length}]`));
    } else if (this.word('states')) this.states(path, e);
    else if (this.word('rule')) {
      e.invariants.push(
        this.rule(`${path}.invariants[${e.invariants.length}]`),
      );
    } else this.expected('states, rule or a method');
  }

  private states(path: string, e: EntityOut): void {
    e.states = this.keywordList(e.states, 'states', `${path}.states`, '|');
  }

  // `keyword name sep name ...`; `taken` is the list the keyword already filled.
  private keywordList(
    taken: unknown,
    keyword: string,
    path: string,
    separator: string,
  ): string[] {
    if (taken) this.fail(`${keyword} is declared twice`);
    this.mark(path, this.next());
    return this.nameList(path, separator);
  }

  // One name, then any number of `separator name`; each name is mapped at `path[n]`.
  private nameList(path: string, separator: string): string[] {
    const names = [this.nameAt(`${path}[0]`)];
    while (this.sign(separator)) {
      this.next();
      names.push(this.nameAt(`${path}[${names.length}]`));
    }
    return names;
  }

  private rule(path: string): Obj {
    this.mark(path, this.next());
    const id = this.nameAt(`${path}.id`);
    const text = this.textAt(`${path}.text`);
    const examples: Obj[] = [];
    while (this.exampleAhead()) {
      examples.push(this.example(`${path}.examples[${examples.length}]`));
    }
    if (examples.length === 0) this.expected('example');
    return { id, text, examples };
  }

  // `example (` is a method and `example ->` or `example |` a transition from a
  // state named example: both end the list.
  private exampleAhead(): boolean {
    return (
      this.word('example') &&
      !['(', '|', '->'].some((sign) => this.sign(sign, 1))
    );
  }

  private phrase(keyword: Keyword, path: string): string {
    this.takeWord(keyword);
    return this.textAt(path);
  }

  private example(path: string): Obj {
    this.mark(path, this.next());
    const given = this.phrase('given', `${path}.given`);
    const when = this.phrase('when', `${path}.when`);
    const then = this.phrase('then', `${path}.then`);
    // eslint-disable-next-line unicorn/no-thenable
    return { given, when, then };
  }

  private method(path: string): MethodOut {
    const isStatic = this.word('static') && !this.sign('(', 1);
    if (isStatic) this.mark(`${path}.static`, this.next());
    const nameTok = this.takeName();
    this.mark(path, nameTok);
    this.mark(`${path}.name`, nameTok);
    const params = this.params(path);
    let returns = 'void';
    if (this.sign(':')) {
      this.next();
      returns = this.type(`${path}.returns`);
    } else if (this.at().kind !== 'text') {
      this.expected(`":" or ${TEXT}`);
    }
    const description = this.textAt(`${path}.description`);
    const m: MethodOut = { name: nameTok.value, description, params, returns };
    if (isStatic) m.static = true;
    if (this.sign('{')) {
      this.next();
      while (!this.sign('}')) this.clause(path, m);
      this.next();
    }
    return m;
  }

  private params(path: string): Obj[] {
    this.mark(`${path}.params`, this.takeSign('('));
    const list: Obj[] = [];
    if (!this.sign(')')) {
      list.push(this.field(`${path}.params[0]`, 'a name or ")"'));
      while (this.sign(',')) {
        this.next();
        list.push(this.field(`${path}.params[${list.length}]`));
      }
      if (!this.sign(')')) this.expected('"," or ")"');
    }
    this.next();
    return list;
  }

  private field(path: string, what = 'a name'): Obj {
    const nameTok = this.takeName(what);
    const optional = this.sign('?') ? this.next().value : '';
    this.takeSign(':');
    const type = this.type(`${path}.type`);
    this.mark(path, nameTok);
    this.mark(`${path}.name`, nameTok);
    return { name: nameTok.value + optional, type };
  }

  private type(path: string): string {
    const first = this.takeName();
    this.mark(path, first);
    let text = first.value;
    while (this.sign('[')) {
      this.next();
      this.takeSign(']');
      text += '[]';
    }
    return text;
  }

  private clause(path: string, m: MethodOut): void {
    if (
      this.at().kind === 'name' &&
      (this.sign('|', 1) || this.sign('->', 1))
    ) {
      this.transition(`${path}.transition`, m);
    } else if (this.word('emits')) this.emits(path, m);
    else if (this.word('rule')) {
      const invariants = (m.invariants ??= []);
      invariants.push(this.rule(`${path}.invariants[${invariants.length}]`));
    } else this.expected('a transition, emits or rule');
  }

  private transition(path: string, m: MethodOut): void {
    if (m.transition) this.fail('the transition is declared twice');
    this.mark(path, this.at());
    const from = this.nameList(`${path}.from`, '|');
    this.takeSign('->', '"|" or "->"');
    m.transition = { from, to: this.nameAt(`${path}.to`) };
  }

  private emits(path: string, m: MethodOut): void {
    m.emits = this.keywordList(m.emits, 'emits', `${path}.emits`, ',');
  }

  // The keyword at `path`, then the declared name.
  private declared(path: string): string {
    this.mark(path, this.next());
    return this.nameAt(`${path}.name`);
  }

  private valueObject(index: number): Obj {
    const path = `valueObjects[${index}]`;
    const name = this.declared(path);
    const description = this.textAt(`${path}.description`);
    return { name, description, fields: this.fields(`${path}.fields`) };
  }

  private event(index: number): Obj {
    const path = `events[${index}]`;
    const name = this.declared(path);
    this.takeWord('of');
    const entity = this.nameAt(`${path}.entity`);
    const description = this.textAt(`${path}.description`);
    return {
      name,
      entity,
      description,
      payload: this.fields(`${path}.payload`),
    };
  }

  private fields(path: string): Obj[] {
    this.mark(path, this.takeSign('{'));
    const list: Obj[] = [];
    while (!this.sign('}')) {
      list.push(this.field(`${path}[${list.length}]`, 'a name or "}"'));
    }
    this.next();
    return list;
  }
}

export function parseLang(source: string): ParseResult {
  const lexed = tokenize(source);
  if (!lexed.ok) return { ok: false, errors: [lexed.error] };
  const parser = new Parser(lexed.tokens);
  try {
    const delta = parser.file();
    return { ok: true, delta, positions: parser.positions };
  } catch (error) {
    if (error instanceof SyntaxFail)
      return { ok: false, errors: [error.error] };
    throw error;
  }
}
