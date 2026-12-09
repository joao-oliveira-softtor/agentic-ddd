# Business language

A `.agentic` text states a domain in plain words: entities, rules, events, ports and use cases. It is read, never executed. `propose_change` accepts it as `text` (exactly one of `delta` or `text`) and turns it into a Delta.

## Constructs

Every keyword has a Portuguese word, and a text may use either; write one language. Descriptions are quoted strings.

| English | Portuguese | Use |
|---|---|---|
| `module` | `módulo` | first line: `module shop` |
| `entity` | `entidade` | `entity Name "Description." { ... }` |
| `states` | `estados` | `states a \| b \| c`, inside an entity |
| `rule`, `example given/when/then` | `regra`, `exemplo dado/quando/então` | a business rule with a stable id, then one or more examples |
| `static` | `estático` | `static create(p: T): Name "..."` builds the entity |
| `a -> b`, `a \| b -> c` | same | state transition, first line of a method body |
| `emits` | `emite` | event raised by a method or a use case |
| `value` | `valor` | `value Name "..." { field: type }` |
| `event ... of` | `evento ... de` | `event Name of Entity "..." { field: type }` |
| `port` | `porta` | `port Name of Entity "..." { method(args): T "..." }` |
| `usecase` | `caso-de-uso` | `usecase snake_name "..." { ... }` |
| `when`, `unless` | `quando`, `exceto` | when to use it (required) and when not |
| `input`, `output` | `entrada`, `saída` | `{ field: type }` blocks; `field?: type` is optional |
| `uses` | `usa` | `uses Entity.method` |
| `needs` | `precisa` | `needs PortName, Other` |
| `list of T`, `T[]` | `lista de T` | a list type |

Types: `text` (also `string`), `number`, `boolean`, `timestamp` (also `Date`) (Portuguese: `texto`, `número`, `booleano`, `data-hora`), or the name of a value or entity.

Not proposable (refused with `lang.not-proposable`): `operator` (`operador`: `instructions`, `can`, `approval`) and the relations `contains` (`contém`) and `references` (`referencia`). In a module written in decorators, field constraints and descriptions (`min`, `integer`, `values`, a field description) are refused too, with the same code.

## Example: a new module

This text parses (`bun run agentic spec`):

```
module shop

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
```

Rules go inside an entity or a method: `rule id-kebab "The rule." example given "x" when "y" then "z"`.

## What `propose_change` accepts

- `text` is always an additive fragment, never the whole module: write only the new items.
- New entities, values, events, ports and use cases. They may cite items that already exist in the project (checked against the committed project, HEAD).
- It cannot change an existing item: reusing the name of an existing class is `delta.name-collision`.
- No operators and no relations (see above).
- In a module that declares `text` in `agentic.config.ts`, a `propose_change` fragment is appended to the end of the module's `.agentic` file, and the bundle carries that file with the generated code. A JSON `delta` is refused there: send the change as `text`.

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
