# Business language

A `.agentic` text states a domain in plain words: entities, values, rules, events, ports, use cases and operators. It is read, never executed. There are two uses, and they accept different things:

- **The module's file** (`text` in `agentic.config.ts`): the whole module, with every construct below. Edit it and run `bun run agentic generate`.
- **A `propose_change` fragment** over the MCP: only new items, with some constructs refused. See "What `propose_change` accepts".

## Writing

- The first declaration is `module <kebab-name>`. The rest may come in any order.
- Every keyword has a Portuguese spelling. A text may use either; write one language.
- Texts are in double quotes, on one line; the escapes are `\"`, `\\` and `\n`. `//` starts a comment.
- Fields inside `{ }` are separated by a space or a new line, never by a comma. Parameters and lists of names use commas.
- Names: module, rule and operator in `kebab-case`; entity, value, event and port in `PascalCase`; use case in `snake_case`; method and parameter in `camelCase`; a field starts with a lowercase letter and may have `_`. Class names are unique in the project.
- Reserved names, refused by the check: an entity, value, event, port or parameter cannot have a word of TypeScript or a name the generated code uses (`Map`, `Date`, `Error`, `ValueObject`, `class`). An entity method cannot be `id`, `equals`, `record`, `pullEvents`, `toString` or `constructor`; a `static` one cannot be `name`, `length`, `apply`, `call` or `bind`. A value `Money` also takes the name `MoneyProps`; an entity `Loan` with `data` takes `LoanData`.

## Constructs

At the top of the file:

| English | Portuguese | Use |
|---|---|---|
| `module` | `módulo` | `module shop` |
| `entity` | `entidade` | `entity Name "Description." { ... }` |
| `value` | `valor` | `value Name "Description." { field: type }` |
| `event ... of` | `evento ... de` | `event Name of Entity "Description." { field: type }` |
| `port ... of` | `porta ... de` | `port Name of Entity "Description." { method(param: type): type "Description." }`; the entity is an aggregate root |
| `usecase` | `caso-de-uso` | `usecase snake_name "Description." { ... }` |
| `operator` | `operador` | `operator kebab-name "Description." { ... }` |

Inside an entity:

| English | Portuguese | Use |
|---|---|---|
| `states` | `estados` | `states a \| b \| c`, once |
| `data` | `dados` | `data { field: type }`, once: the data the entity holds. See "The data of an entity" |
| `contains` | `contém` | `contains Name, Other`: values and child entities of the same aggregate, declared in this file. A child entity has one owner. Once: every name in one list |
| `references` | `referencia` | `references Name, Other`: entities of this file that are roots of other aggregates. Once |
| `rule` | `regra` | `rule kebab-id "The rule."`, then one or more examples. The id is unique in the whole entity, counting the rules of its methods |
| `example`, `given`, `when`, `then` | `exemplo`, `dado`, `quando`, `então` | `example given "x" when "y" then "z"`, after its rule |
| a method | same | `name(param: type, other?: type): type "Description." { ... }`. Without `: type` it returns nothing; without a body, omit the `{ }` |
| `static` | `estático` | before a method that builds the entity: `static create(id: string): Name "..."` |

Inside a method's `{ }`, in any order:

| English | Portuguese | Use |
|---|---|---|
| `a -> b`, `a \| b -> c` | same | the state transition, at most one; the states are declared |
| `emits` | `emite` | `emits EventName, Other`, once |
| `uses` | `usa` | `uses Entity.method, Other.method`, once: the methods it calls, of this entity or another one of this file. They are implemented first, and whoever implements this one sees their contract. No loops. An entity is implemented with its `static` methods and after what it `contains`, so these are loops too: a `static` method that uses a non-static one of its entity; `Cage contains Zoo` while a `static` of `Zoo` uses a `static` of `Cage`; and a `static` of `A` that uses one of `B` while another `static` of `B` uses one of `A`. A use case can call the methods in turn instead |
| `rule` | `regra` | a rule this method guarantees, with its examples |

Inside a use case, each at most once:

| English | Portuguese | Use |
|---|---|---|
| `when` | `quando` | `when "When to use it."`, required |
| `unless` | `exceto` | `unless "When not to use it."` |
| `input`, `output` | `entrada`, `saída` | `input { field: type }` |
| `uses` | `usa` | `uses Entity.method, Entity.other` |
| `emits` | `emite` | exactly the events that the methods in `uses` emit, themselves or through the methods they use |
| `needs` | `precisa` | `needs PortName, Other` |

Inside an operator, each at most once:

| English | Portuguese | Use |
|---|---|---|
| `instructions` | `instruções` | `instructions "How the agent acts."`, required |
| `can` | `pode` | `can use_case, other_case`, required; use cases of this file |
| `approval` | `aprovação` | `approval use_case`: the ones in `can` that need a person's approval |

### Types and fields

Types: `text` (also `string`), `number`, `boolean`, `timestamp` (also `Date`); in Portuguese `texto`, `número`, `booleano`, `data-hora`; or the name of a value or entity. A list is `list of T` (`lista de T`) or `T[]`. `field?: type` is optional, and so is a parameter with `?`.

A field of a value, an event, the `data` of an entity, an `input` or an `output` may have constraints after its type, in this order. Parameters may not.

| English | Portuguese | Use |
|---|---|---|
| `integer` | `inteiro` | only on `number` |
| `min` | `mín` | `min 1`, a whole number from 0: the smallest number, or the shortest text or list. Not on `boolean`, `timestamp` or together with `values` |
| `values` | `valores` | `values "a" \| "b"`, only on `text`: the accepted values |
| a description | same | `"What it is."`, last |

A field whose type is a value or an entity takes none of these; a list of them does (`min` and a description).

### The data of an entity

Declare in `data` what the entity must remember, so that everyone who writes a body uses the same shape. `generate` writes it as one type, `<Entity>Data`, and the class holds it: `this.#data` inside, `data` to read it from outside, and a constructor that takes the id and the data.

- Do not declare `id`: every entity has one. Do not declare `state` in an entity with `states`: the type already has `state`, the current one, with the declared names. An entity with states and nothing else to remember declares `data { }`.
- A field may hold a value or a child entity only when it belongs to the same aggregate: a value has to be in the `contains` of this entity. For the root of another aggregate, or something inside one, keep the id (`memberId: text`). The check refuses the rest, by the same rule as gate T.
- A body changes the data as a whole: `this.#data = { ...this.#data, state: 'returned' }`. The framework does not make the transition: the body does. Lists are read-only: `[...this.#data.titles, title]` instead of `push`, and a copy where an event or a value wants a list of its own.
- **The constructor checks no rule.** It is public so that an adapter can rebuild an entity that already exists. A new one is created by a `static` method, which is where its rules are.
- `min`, `integer`, `values` and the description are read by people and agents; **nothing checks them when the code runs**. What must hold is a `rule`, with its examples.
- A field changed, added or removed reaches the type with `generate`; the bodies stay as they are, and the typecheck shows the ones to fix. It does not change the `specHash`: items that were done are not reopened.
- Added to an entity whose class exists, `data` also brings the members that hold it, and bodies, `#private` helpers and comments stay; one of the three deleted by hand comes back. The exception is a class with a constructor, a property or a member `data` written by hand, or on another base class: it gets only the type, and `generate` and `compile` warn `code is missing in entity <Name>`, with the members to write. Write them before you dispatch its items.
- If the section leaves the text, the code stays and a warning names the type to remove by hand.

## Example: a whole module file

This file uses every construct and passes `generate` and `compile`:

```
// The loans of a library.
module library

entity Loan "Books lent to a member." {
  states open | overdue | returned
  data {
    titles: list of text min 1 "Titles lent"
    period: LoanPeriod
    memberId: text
    returnedAt?: timestamp
  }
  contains LoanPeriod
  references Member

  rule at-least-one-title "A loan has at least one title."
    example given "no titles" when "the loan is opened" then "it is refused"
    example given "one title" when "the loan is opened" then "it is open"

  static open(memberId: string, titles: list of text, period: LoanPeriod): Loan "Lends books to a member." {
    emits LoanOpened
  }
  giveBack(at: timestamp, note?: text) "Takes the books back." {
    open | overdue -> returned
    emits LoanReturned
    uses Loan.isLate
    rule not-before-start "Books come back after the loan starts."
      example given "a loan that starts tomorrow" when "it is given back today" then "it is refused"
  }
  isLate(at: timestamp): boolean "Whether the loan is past its length at that time."
}

entity Member "A person who borrows books." {
  states active | blocked
}

value LoanPeriod "When a loan starts and how long it lasts." {
  startsAt: timestamp
  days: number integer min 1 "Length in days"
}

event LoanOpened of Loan "Books were lent." {
  loan_id: string
  titles: text[]
}

event LoanReturned of Loan "The books came back." {
  loan_id: string
}

port LoanRepository of Loan "Stores loans." {
  save(loan: Loan) "Stores a loan."
  findById(id: string): Loan "Finds a loan by its id."
}

usecase open_loan "Lends books to a member." {
  when "When a member asks to borrow books."
  unless "To extend a loan that is already open."
  input {
    member_id: string min 1 "Id of the member"
    titles: text[] min 1 "Titles to lend"
    period: LoanPeriod
  }
  output {
    loan_id: string
    status: text values "open" "State of the loan"
  }
  uses Loan.open
  emits LoanOpened
  needs LoanRepository
}

usecase return_loan "Takes the books of a loan back." {
  when "When a member brings the books."
  input {
    loan_id: string min 1
  }
  output {
    status: text values "returned" | "overdue"
    late: boolean
  }
  uses Loan.giveBack
  emits LoanReturned
  needs LoanRepository
}

operator loan-operator "Lends books and takes them back." {
  instructions "Find the loan by its id before you act."
  can open_loan, return_loan
  approval open_loan
}
```

## What the text does not declare

There is no word for these. Do not invent one, and do not add a decorator for it in the generated code:

- how a body works and the error it throws: whoever implements the item writes them inside the generated class;
- a rule on a use case or on a value: put it in the entity or method that guarantees it. By hand in the code, `compile` fails with `lang.drift` and `generate` with `lang.not-expressible`;
- `limits` and `model` of an operator: the defaults apply;
- constraints beyond the ones above, such as a maximum, a pattern or a format;
- an adapter (the implementation of a port): the one element still declared in code, with `@AgentAdapter`. See "Adapters" in [authoring](authoring.md).

A module that needs a use-case rule, a value rule, `limits` or `model` cannot be a text module yet.

## What `propose_change` accepts

`propose_change` takes the fragment as `text` (exactly one of `delta` or `text`) and turns it into a Delta.

- `text` is always an additive fragment, never the whole module: the `module` line and only the new items.
- New entities, values, events, ports and use cases. They may cite items that already exist in the project (checked against the committed project, HEAD).
- It cannot change an existing item: reusing the name of an existing class is `delta.name-collision`.
- Refused with `lang.not-proposable`: `operator`, the relations `contains` and `references`, and the `data` of an entity. In a module written in decorators, field constraints and descriptions are refused too.
- In a module that declares `text` in `agentic.config.ts`, the fragment is appended to the end of the module's `.agentic` file, and the bundle carries that file with the generated code. A JSON `delta` is refused there: send the change as `text`.

Example proposal (it cites `Order.pay` and `OrderPaid` from the project; alone it fails with `delta.reference-unknown`, which is expected):

```
module shop

usecase settle_order "Settles a paid order." {
  when "When the payment clears."
  uses Order.pay
  emits OrderPaid
}
```

## Limits

- 256 KiB of input over the MCP; no file path is accepted.
- Lists nest at most 5 levels (`list of list of ...` or `[][]...`).
- In a whole `.agentic` file (the `spec` command), at most 200 operators and 200 names per `can`, `approval`, `contains` or `references` list; a proposal refuses these constructs anyway.
- Delta limits: 200 entities, 200 values, 100 ports, 400 events, 200 use cases, 100 methods per class, 20 params, 100 fields, 100 rules, 50 states, 100 `uses` and 100 references (`emits`, `needs`, transition sources) per item, 20 examples per rule, 1,000 characters per given/when/then.
- The MCP returns the first 10 errors; fix them and send again. Errors come in the language of the text.
