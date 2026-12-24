import type { FieldRules } from './fields';
import { KEYWORDS, TYPE_WORDS, isKeyword, type Keyword } from './keywords';
import {
  shown,
  tokenize,
  type LangError,
  type Position,
  type Token,
} from './tokens';

const typeOfWord = (word: string): string =>
  Object.entries(TYPE_WORDS).find(([, words]) => words.includes(word))?.[0] ??
  word;

export type Positions = ReadonlyMap<string, Position>;
export interface LangOperator {
  name: string;
  description: string;
  instructions: string;
  useCases: string[];
  requiresApproval: string[];
}
export interface LangExtras {
  relations: { contains: string[]; references: string[] }[];
  operators: LangOperator[];
  fieldRules: Map<string, FieldRules>;
  /** Entity name -> the fields of its `data`; an entity without the section has no entry. */
  data: Map<string, FieldOut[]>;
}
/** Id of an item, value, port or method, or `data:<Entity>` -> its declaration as the author wrote it. An entity comes without its non-static methods: each one is an item of its own. */
export type Written = ReadonlyMap<string, string>;
export type ParseResult =
  | {
      ok: true;
      delta: unknown;
      positions: Positions;
      extras: LangExtras;
      written: Written;
    }
  | { ok: false; errors: LangError[] };

type Obj = Record<string, unknown>;
type FieldOut = { name: string; type: string };
interface MethodOut extends Obj {
  emits?: string[];
  uses?: string[];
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
  ports: Obj[];
  useCases: Obj[];
}
interface UseCaseOut {
  whenToUse?: string;
  whenNotToUse?: string;
  input?: Obj[];
  output?: Obj[];
  uses?: string[];
  emits?: string[];
  ports?: string[];
}

interface RelationsOut {
  contains?: string[];
  references?: string[];
}
interface OperatorOut {
  instructions?: string;
  useCases?: string[];
  requiresApproval?: string[];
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
    case 'number':
    case 'sign':
      return shown(t.value);
    default:
      throw new Error('Unhandled case: ' + String(t.kind satisfies never));
  }
}

const TEXT = 'a text in double quotes';

// Each piece that says something starts on a line of its own, so no word or comment runs into the next one.
const joinLines = (pieces: readonly string[]): string =>
  pieces
    .map((p) => p.trimEnd())
    .filter((p) => p !== '')
    .map((p, i) => (i === 0 || /^[ \t\r]*\n/.test(p) ? p : `\n${p}`))
    .join('');

class Parser {
  private i = 0;
  readonly positions = new Map<string, Position>();
  readonly extras: LangExtras = {
    relations: [],
    operators: [],
    fieldRules: new Map(),
    data: new Map(),
  };
  readonly written = new Map<string, string>();

  constructor(
    private readonly tokens: readonly Token[],
    private readonly src: string,
  ) {}

  private gapBefore(i: number): string {
    return this.src.slice(
      (this.tokens[i - 1] as Token).end,
      (this.tokens[i] as Token).start,
    );
  }

  // Where the element at token `i` starts: at the comment lines right above it, when it has them.
  private startOf(i: number): number {
    const lines = this.gapBefore(i).split('\n');
    // Line 0 is the rest of the line before, whose comment belongs to what is there.
    let first = lines.length - 1;
    while (first > 1 && lines[first - 1]!.trim().startsWith('//')) first--;
    const above = lines.slice(first).join('\n').trimStart();
    return (this.tokens[i] as Token).start - above.length;
  }

  // Where the element that ends before token `i` ends: after the comment on its last line, when it has one.
  private endOf(i: number): number {
    const line = this.gapBefore(i).split('\n', 1)[0] as string;
    return (this.tokens[i - 1] as Token).end + line.trimEnd().length;
  }

  // Keeps the source of the element from token `from` to the last one read, with its comments and
  // without the `skipped` elements (token ranges, end excluded) nor its own indentation.
  private write(
    id: string,
    from: number,
    skipped: readonly (readonly [from: number, to: number])[] = [],
  ): void {
    const pieces: string[] = [];
    let start = this.startOf(from);
    for (const [first, end] of skipped) {
      pieces.push(this.src.slice(start, this.startOf(first)));
      start = this.endOf(end);
    }
    pieces.push(this.src.slice(start, this.endOf(this.i)));
    const indent = (this.tokens[from] as Token).column - 1;
    this.written.set(
      id,
      joinLines(pieces).replace(
        /\n([ \t]*)/g,
        (_, blank: string) => `\n${blank.slice(indent)}`,
      ),
    );
  }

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
      d.valueObjects.push(
        this.kept('valueobject', () =>
          this.valueObject(d.valueObjects.length),
        ),
      );
    } else if (this.word('event')) d.events.push(this.event(d.events.length));
    else if (this.word('port'))
      d.ports.push(this.kept('port', () => this.port(d.ports.length)));
    else if (this.word('usecase')) {
      d.useCases.push(
        this.kept('usecase', () => this.useCase(d.useCases.length)),
      );
    } else if (this.word('operator')) {
      this.extras.operators.push(
        this.kept('operator', () =>
          this.operator(this.extras.operators.length),
        ),
      );
    } else this.expected('entity, value, event, port, usecase or operator');
  }

  private kept<T extends { name?: unknown }>(kind: string, read: () => T): T {
    const from = this.i;
    const item = read();
    this.write(`${kind}:${item.name}`, from);
    return item;
  }

  private entity(index: number): EntityOut {
    const path = `entities[${index}]`;
    const from = this.i;
    const skipped: [number, number][] = [];
    const name = this.declared(path);
    const description = this.textAt(`${path}.description`);
    this.takeSign('{');
    const e: EntityOut = { name, description, invariants: [], methods: [] };
    const rel: RelationsOut = {};
    while (!this.sign('}')) this.member(path, e, rel, skipped);
    this.next();
    this.write(`entity:${name}`, from, skipped);
    this.extras.relations.push({
      contains: rel.contains ?? [],
      references: rel.references ?? [],
    });
    return e;
  }

  private methodAhead(): boolean {
    if (this.at().kind === 'name' && this.sign('(', 1)) return true;
    return (
      this.word('static') && this.at(1).kind === 'name' && this.sign('(', 2)
    );
  }

  private member(
    path: string,
    e: EntityOut,
    rel: RelationsOut,
    skipped: [number, number][],
  ): void {
    if (this.methodAhead()) {
      const from = this.i;
      const m = this.method(`${path}.methods[${e.methods.length}]`);
      e.methods.push(m);
      this.write(`method:${e.name}.${m.name}`, from);
      if (!m.static) skipped.push([from, this.i]);
    } else if (this.word('states')) this.states(path, e);
    else if (this.word('data')) this.data(path, e.name as string);
    else if (this.word('rule')) {
      e.invariants.push(
        this.rule(`${path}.invariants[${e.invariants.length}]`),
      );
    } else if (this.word('contains')) {
      rel.contains = this.keywordList(
        rel.contains,
        'contains',
        `${path}.contains`,
        ',',
      );
    } else if (this.word('references')) {
      rel.references = this.keywordList(
        rel.references,
        'references',
        `${path}.references`,
        ',',
      );
    } else this.expected(
        'states, data, rule, contains, references or a method',
      );
  }

  private states(path: string, e: EntityOut): void {
    e.states = this.keywordList(e.states, 'states', `${path}.states`, '|');
  }

  private data(path: string, entity: string): void {
    const from = this.i;
    const taken = this.extras.data.get(entity);
    const owner = `entity:${entity}/data`;
    this.extras.data.set(
      entity,
      this.block(taken, 'data', `${path}.data`, owner),
    );
    this.write(`data:${entity}`, from);
  }

  // `keyword name sep name ...`; `taken` is the list the keyword already filled.
  private keywordList(
    taken: unknown,
    keyword: string,
    path: string,
    separator: string,
    item: (path: string) => string = (p) => this.nameAt(p),
  ): string[] {
    if (taken) this.fail(`${keyword} is declared twice`);
    this.mark(path, this.next());
    return this.nameList(path, separator, item);
  }

  // One name, then any number of `separator name`; each name is mapped at `path[n]`.
  private nameList(
    path: string,
    separator: string,
    item: (path: string) => string = (p) => this.nameAt(p),
  ): string[] {
    const names = [item(`${path}[0]`)];
    while (this.sign(separator)) {
      this.next();
      names.push(item(`${path}[${names.length}]`));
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
    const m = this.signature(path);
    if (isStatic) m.static = true;
    if (this.sign('{')) {
      this.next();
      while (!this.sign('}')) this.clause(path, m);
      this.next();
    }
    return m;
  }

  // `name(params) [: type] "text"`: a method without its static and its body.
  private signature(path: string): MethodOut {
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
    return { name: nameTok.value, description, params, returns };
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

  // A constraint word is a word only when it does not start a field
  // (`min: number`).
  private modifier(keyword: Keyword): boolean {
    return this.word(keyword) && !this.sign(':', 1) && !this.sign('?', 1);
  }

  // After the type, fixed order: integer, min N, values "a" | "b",
  // description; each optional.
  private constraints(path: string): FieldRules {
    const rules: { -readonly [K in keyof FieldRules]: FieldRules[K] } = {};
    if (this.modifier('integer')) {
      this.next();
      rules.integer = true;
    }
    if (this.modifier('min')) {
      this.next();
      if (this.at().kind !== 'number') this.expected('a number');
      rules.min = Number(this.next().value);
    }
    if (this.modifier('values')) {
      this.next();
      rules.values = this.nameList(`${path}.values`, '|', (p) =>
        this.textAt(p),
      );
    }
    if (this.at().kind === 'text') rules.description = this.next().value;
    return rules;
  }

  private field(path: string, what = 'a name', owner?: string): FieldOut {
    const nameTok = this.takeName(what);
    const optional = this.sign('?') ? this.next().value : '';
    this.takeSign(':');
    const type = this.type(`${path}.type`);
    if (owner !== undefined) {
      const rules = this.constraints(path);
      if (Object.keys(rules).length > 0) {
        this.extras.fieldRules.set(`${owner}/${nameTok.value}`, rules);
      }
    }
    this.mark(path, nameTok);
    this.mark(`${path}.name`, nameTok);
    return { name: nameTok.value + optional, type };
  }

  private type(path: string): string {
    this.mark(path, this.at());
    return this.typeBody();
  }

  private typeBody(): string {
    let lists = 0;
    while (this.word('list') && this.word('of', 1)) {
      this.next();
      this.next();
      lists++;
    }
    const first = this.takeName();
    let text = typeOfWord(first.value);
    while (this.sign('[')) {
      this.next();
      this.takeSign(']');
      text += '[]';
    }
    return text + '[]'.repeat(lists);
  }

  private clause(path: string, m: MethodOut): void {
    if (
      this.at().kind === 'name' &&
      (this.sign('|', 1) || this.sign('->', 1))
    ) {
      this.transition(`${path}.transition`, m);
    } else if (this.word('emits')) this.emits(path, m);
    else if (this.word('uses')) this.uses(path, m);
    else if (this.word('rule')) {
      const invariants = (m.invariants ??= []);
      invariants.push(this.rule(`${path}.invariants[${invariants.length}]`));
    } else this.expected('a transition, emits, uses or rule');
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

  private uses(path: string, out: { uses?: string[] }): void {
    out.uses = this.keywordList(out.uses, 'uses', `${path}.uses`, ',', (p) =>
      this.methodRef(p),
    );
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
    return {
      name,
      description,
      fields: this.fields(`${path}.fields`, `valueobject:${name}/fields`),
    };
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
      payload: this.fields(`${path}.payload`, `event:${name}/payload`),
    };
  }

  private port(index: number): Obj {
    const path = `ports[${index}]`;
    const name = this.declared(path);
    this.takeWord('of');
    const root = this.nameAt(`${path}.root`);
    const description = this.textAt(`${path}.description`);
    this.takeSign('{');
    const methods: Obj[] = [];
    while (!this.sign('}')) {
      if (!(this.at().kind === 'name' && this.sign('(', 1))) {
        this.expected('a method or "}"');
      }
      methods.push(this.signature(`${path}.methods[${methods.length}]`));
    }
    this.next();
    return { name, root, description, methods };
  }

  private useCase(index: number): Obj {
    const path = `useCases[${index}]`;
    const name = this.declared(path);
    const description = this.textAt(`${path}.description`);
    this.takeSign('{');
    const u: UseCaseOut = {};
    while (!this.sign('}')) this.useCasePart(path, u, name);
    if (u.whenToUse === undefined) this.expected('when');
    this.next();
    const out: Obj = { name, description, whenToUse: u.whenToUse };
    if (u.whenNotToUse !== undefined) out.whenNotToUse = u.whenNotToUse;
    out.input = u.input ?? [];
    out.output = u.output ?? [];
    out.uses = u.uses ?? [];
    out.emits = u.emits ?? [];
    if (u.ports) out.ports = u.ports;
    return out;
  }

  private useCasePart(path: string, u: UseCaseOut, name: string): void {
    if (this.word('when')) {
      u.whenToUse = this.once(u.whenToUse, 'when', `${path}.whenToUse`);
    } else if (this.word('unless')) {
      u.whenNotToUse = this.once(
        u.whenNotToUse,
        'unless',
        `${path}.whenNotToUse`,
      );
    } else if (this.word('input')) {
      u.input = this.block(
        u.input,
        'input',
        `${path}.input`,
        `usecase:${name}/input`,
      );
    } else if (this.word('output')) {
      u.output = this.block(
        u.output,
        'output',
        `${path}.output`,
        `usecase:${name}/output`,
      );
    } else if (this.word('uses')) this.uses(path, u);
    else if (this.word('emits')) {
      u.emits = this.keywordList(u.emits, 'emits', `${path}.emits`, ',');
    } else if (this.word('needs')) {
      u.ports = this.keywordList(u.ports, 'needs', `${path}.ports`, ',');
    } else {
      this.expected('when, unless, input, output, uses, emits or needs');
    }
  }

  private operator(index: number): LangOperator {
    const path = `operators[${index}]`;
    const name = this.declared(path);
    const description = this.textAt(`${path}.description`);
    this.takeSign('{');
    const o: OperatorOut = {};
    while (!this.sign('}')) this.operatorPart(path, o);
    if (o.instructions === undefined) this.expected('instructions');
    if (!o.useCases) this.expected('can');
    this.next();
    return {
      name,
      description,
      instructions: o.instructions,
      useCases: o.useCases,
      requiresApproval: o.requiresApproval ?? [],
    };
  }

  private operatorPart(path: string, o: OperatorOut): void {
    if (this.word('instructions')) {
      o.instructions = this.once(
        o.instructions,
        'instructions',
        `${path}.instructions`,
      );
    } else if (this.word('can')) {
      o.useCases = this.keywordList(o.useCases, 'can', `${path}.useCases`, ',');
    } else if (this.word('approval')) {
      o.requiresApproval = this.keywordList(
        o.requiresApproval,
        'approval',
        `${path}.requiresApproval`,
        ',',
      );
    } else this.expected('instructions, can or approval');
  }

  private once(
    taken: string | undefined,
    keyword: Keyword,
    path: string,
  ): string {
    if (taken !== undefined) this.fail(`${keyword} is declared twice`);
    return this.phrase(keyword, path);
  }

  private block(
    taken: Obj[] | undefined,
    keyword: string,
    path: string,
    owner: string,
  ): FieldOut[] {
    if (taken) this.fail(`${keyword} is declared twice`);
    this.next();
    return this.fields(path, owner);
  }

  // `Entity.method`, kept as `method:Entity.method`; the position is the entity name's.
  private methodRef(path: string): string {
    const entity = this.nameAt(path);
    this.takeSign('.');
    return `method:${entity}.${this.takeName().value}`;
  }

  private fields(path: string, owner?: string): FieldOut[] {
    this.mark(path, this.takeSign('{'));
    const list: FieldOut[] = [];
    while (!this.sign('}')) {
      list.push(
        this.field(`${path}[${list.length}]`, 'a name or "}"', owner),
      );
    }
    this.next();
    return list;
  }
}

export function parseLang(source: string): ParseResult {
  const lexed = tokenize(source);
  if (!lexed.ok) return { ok: false, errors: [lexed.error] };
  const parser = new Parser(lexed.tokens, lexed.src);
  try {
    const delta = parser.file();
    return {
      ok: true,
      delta,
      positions: parser.positions,
      extras: parser.extras,
      written: parser.written,
    };
  } catch (error) {
    if (error instanceof SyntaxFail)
      return { ok: false, errors: [error.error] };
    throw error;
  }
}
