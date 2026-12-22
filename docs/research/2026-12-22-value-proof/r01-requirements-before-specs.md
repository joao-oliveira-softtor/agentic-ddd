# R01: how to check requirements before writing the specs? (#375)

Part of #359. Revision read: `cb765da`. Sources read on 2026-12-22. Each important statement is marked **evidence** (executed here or quoted), **hypothesis** or **preference**. The references FV-01, FV-02 and FV-04 of the issue point to a backlog that is not in this repository, so this note does not use them. It uses the answer of [R02](https://github.com/joao-oliveira-softtor/agentic-ddd/issues/376), which is in another PR: list every case when the values are few, and use Z3 by hand when they are not.

## Question and short answer

What is the smallest formal description that finds contradictions and impossible situations, without asking the client to write code?

The smallest we found is **a table of requirements that can say only four things**, each line with the client's own words next to it. The client approves sentences and cases, never code. We invented an order with 11 requirements and planted mistakes in it. Before any code existed, the table showed the contradiction between two requirements and the situation nobody could reach. With code, it refused an order that says no to everything.

It cannot tell whether the sentence was understood. A person decides that, and the tool only makes the decision easier.

## Premises

1. A proof always starts from some formal sentence. Whoever turns the client's words into it can be wrong, and no tool sees that mistake.
2. The invented order has two fields (`status` with three values, `paid` with two) and three commands. That is 18 pairs of situation and command, so listing all of them is a complete proof **for this contract**.
3. Whatever no requirement mentions stays as it was.
4. The client is one person who answers for the rules. If there are two, the contradiction between them is a result, not a failure.

## Alternatives

| | Executable examples | **Minimal typed contract** | Full specification |
| --- | --- | --- | --- |
| What is written | "given, when, then" cases | what a command needs, promises and changes; what must be reachable | everything the program does, in a proof language |
| Who can read it (hypothesis) | anyone | anyone, read back as sentences | who knows the language |
| Finds a contradiction | only if someone wrote two cases of the same situation, and something compares them | yes, with the situation and the two requirements | yes |
| Finds a situation nobody reaches | no | yes | yes, if someone asks |
| Notices an order that refuses everything | only if a case expects a yes | yes, by the promises | yes, by the promises |
| Work (hypothesis, not measured) | low | low, plus one approval | high |
| Executed here | yes, in the language of this framework | yes | **no** |

For the third column we read [Rattle](https://github.com/anthropics/rattle/tree/3237c1496bb7566637d2bacf51c67d8c984d4e56), and did not run it. Two things from it matter here:

- Its [threat model](https://github.com/anthropics/rattle/blob/3237c1496bb7566637d2bacf51c67d8c984d4e56/rattle/docs/THREAT_MODEL.md) says that proofs need no reading, but "you still need to review the contracts and specifications", and that "a contract can say less than it appears to, without any warning". The human approval does not go away, not even with a full proof.
- Its [workflow](https://github.com/anthropics/rattle/blob/3237c1496bb7566637d2bacf51c67d8c984d4e56/skills/rattle/SKILL.md) orders: "Never get a pass by weakening a contract". Below, a command enforces it against the approved table. It also warns that "a contract can be too weak and still prove". Nothing here detects that by itself; the wrong orders below are a test of it. Rattle also keeps specifications from depending on proofs; our version is that the generator cannot touch the approved table.

## The four things a requirement can say

| Kind | Read back to the client | Without it |
| --- | --- | --- |
| `only-if` | "confirm is refused unless paid is yes" | everything is accepted |
| `must-accept` | "confirm is always accepted when status is pending and paid is yes" | refusing in one situation is correct |
| `changes` | "after confirm: status is confirmed" | saying yes and changing nothing can pass |
| `can-reach` | "some order gets to: status is confirmed" | the goal can become impossible with nobody noticing |

`must-accept` and `can-reach` are the promises. **Without both, refusing everything is correct.** We removed a fifth kind, "never": no requirement used it, and the review showed that it gave a wrong answer at the start of an order.

A condition is a list of accepted values for each field. There is no "or" between fields, no arithmetic and no function: less to express, less to review.

## Offline experiment

From the root of the repository, with `D=docs/research/2026-12-22-value-proof/r01`:

```sh
bun $D/check.ts all                       # 0.2 s: the 15 cases, and whether each ends as it should
bun $D/check.ts map                       # the map below
bun $D/check.ts contract contradiction    # exit 1
bun $D/check.ts contract unreachable      # exit 1
bun $D/check.ts code refuses everything   # exit 1
bun $D/check.ts change weakened           # exit 1
bun $D/framework.ts                       # 2 s: the same order in the language of the framework
python -I $D/amounts.py                   # z3-solver 5.5.0.0, installed outside the repository as in R02
```

### Contradiction

Someone else adds "The client can cancel at any time", and R9 says that a confirmed order is not cancelled:

```
contradiction (R9 and R12): cancel when status confirmed, paid yes (after pay, confirm): accepting breaks one, refusing breaks the other
```

The tool gives the two requirements, the situation and how to get there. The client chooses; the tool does not.

### Situation that cannot be reached

"Orders confirmed without payment are paid on delivery" asks for a confirmed and unpaid order:

```
unreachable (R13): no sequence of commands gets to: status is confirmed and paid is no
```

### An order that refuses everything

```
R5 broken: after [], pay when status pending, paid no: refused
R8 broken: after [], cancel when status pending, paid no: refused
R11 broken: never gets to: status is confirmed
```

**The same code passes the contract without the promises** (`must-accept` and `can-reach`), with no problem found. "Confirming requires payment", alone, is satisfied by a shop that never sells. The other three wrong orders were refused too: accepts everything, confirms without payment, says yes and does nothing.

### Payment first, then confirmation

Payment is required (R1) and a paid order can be confirmed (R2). Witness: `pay`, `confirm`. The right code passed 363 steps, every history of up to 5 commands.

### When the numbers are large

With amounts instead of yes and no, listing is not enough. "Orders above 1,000.00 need approval" contradicts "a paid order can be confirmed" only above 1,000.00. Listing every amount up to 5.00 found nothing. Z3 found `total=100001` cents, not approved, and proved that R1 and R2 alone never contradict each other, for any amount (**evidence**, `amounts.py`).

## The map

Output of `check.ts map`. "ok" has two parts of different strength. **In the contract, it is a complete proof for this model:** each of the 15 pairs of a command and a situation an order can get to has an answer that no requirement forbids. **In the code, it is a check limited** to 363 steps.

| # | Requirement (the words of the client) | Predicate, read back | Assumes | Witness | Proof | Section |
| --- | --- | --- | --- | --- | --- | --- |
| R1 | An order is only confirmed after it is paid. | confirm is refused unless paid is yes | "paid" means the bank answered, not that the client says so | forbids, at the start: confirm when status pending, paid no: accepted, then status confirmed, paid no | ok | Order / confirm |
| R2 | A paid order can be confirmed. | confirm is always accepted when status is pending and paid is yes | stock is checked before this order exists | forbids, after pay: confirm when status pending, paid yes: refused | ok | Order / confirm |
| R3 | Only pending orders are confirmed. | confirm is refused unless status is pending | none | forbids, after pay, confirm: confirm when status confirmed, paid yes: accepted, then status confirmed, paid yes | ok | Order / confirm |
| R4 | Confirming makes the order confirmed. | after confirm: status is confirmed | what no requirement mentions stays as it was | forbids, after pay: confirm when status pending, paid yes: accepted, then status pending, paid yes | ok | Order / confirm |
| R5 | The client can pay a pending order. | pay is always accepted when status is pending and paid is no | none | forbids, at the start: pay when status pending, paid no: refused | ok | Order / pay |
| R6 | Nobody pays twice, nor for an order that is no longer pending. | pay is refused unless status is pending and paid is no | none | forbids, after pay: pay when status pending, paid yes: accepted, then status pending, paid yes | ok | Order / pay |
| R7 | Paying makes the order paid. | after pay: paid is yes | the whole amount is paid at once | forbids, at the start: pay when status pending, paid no: accepted, then status pending, paid no | ok | Order / pay |
| R8 | The client can give up while the order is pending. | cancel is always accepted when status is pending | giving the money back is another process | forbids, at the start: cancel when status pending, paid no: refused | ok | Order / cancel |
| R9 | After it is confirmed or cancelled, an order is not cancelled. | cancel is refused unless status is pending | none | forbids, after cancel: cancel when status cancelled, paid no: accepted, then status cancelled, paid no | ok | Order / cancel |
| R10 | Giving up makes the order cancelled. | after cancel: status is cancelled | none | forbids, at the start: cancel when status pending, paid no: accepted, then status pending, paid no | ok | Order / cancel |
| R11 | We need to be able to reach a confirmed order. | some order gets to: status is confirmed | none | after pay, confirm | ok | Order / life of an order |

The witness of a line is a step that only this requirement forbids, in a situation that happens. A requirement with no witness adds nothing or never applies, and `check.ts contract` reports it.

## Who approves the translation

1. A person or a model writes the predicate. The words of the client stay in the table, unedited.
2. The tool reads it back as a sentence and shows the witness.
3. **The owner of the requirement approves the sentence and the case**, not the predicate and not the tool. Neither who wrote the predicate nor who will write the code can approve it.
4. If there are two honest readings, the tool shows where they differ. Of "an order is only confirmed after it is paid", one reading is that confirming charges the client. `check.ts change other-reading` prints the case that separates them: a pending, unpaid order receives `confirm`; is it refused, or charged and confirmed? A client can answer that.

**What the tool cannot see:** a wrong reading that nobody thought of comparing.

## How the generator is kept from weakening the obligation

The approved table is the reference, and `check.ts change` compares what each version **allows**, not how it is written. If the generator rewrites R1 so that `paid` can be yes or no and keeps the text of the client:

```
now allowed: confirm when status pending, paid no: accepted, then status confirmed, paid no
```

Any newly allowed step is refused until the owner approves it again. So is a requirement that is missing or appears twice, and any change in a goal (`can-reach`), in the words, in the assumptions or in the start. The command also looks for contradictions and unreachable goals in the new version, because a stricter rule can make a goal impossible without weakening anything. If the generator cannot satisfy a requirement, the right output is "R1 is open, because...", never another R1.

For steps this is complete, because all of them are listed. Goals are not steps, so there the command only compares the text of the predicate. The review of this note found that hole: the first version accepted a goal rewritten as "any situation". Two things stay outside. Changing the list of fields and values is another model, to be approved from the beginning. And the approved table has to live where the generator cannot write.

## What the framework already says, and what is missing

`framework.ts` writes the same order in the business language of the framework, with payment as a **state** (`pending -> paid`, `paid -> confirmed`), and runs the real `generate` and the real analysis.

| Part of the map | Decorators and text language today | Missing |
| --- | --- | --- |
| Requirement, with the client's words | `@Invariant({ id, text })`; `rule id "text"` | nothing |
| Predicate `only-if` | `transition.from`, **only about the state**; limits on input fields (`min`, `integer`, `values`) | any other field: an entity does not declare its data (part of #351) |
| Predicate `changes` | `transition.to`, `emits` | other fields |
| Predicate `must-accept` | nothing. "From pending to confirmed" can be read as "may" or as "must" | yes |
| Predicate `can-reach` | only as prose, in the text of a rule | yes |
| Assumption | nothing | yes |
| Witness | `example given, when, then`, in prose; `covers` ties a test to an ID | something that compares two examples |
| Proof | the gates check that a test exists and passes, not what it checks (#274). `verify <NNNN>` also warns when the tests of a rule still pass with its body removed | yes |
| Spec section | the packet of each item, with its hash | nothing |
| Protection against weakening | the hash of the specification changes with the text | whether the change asks for less: a hash only says "different" |

**Evidence:**

- An extra state, `shipped`, to which nothing leads: **0 errors**.
- Two rules with opposite examples, "a confirmed order, when cancelled, is cancelled" and "is refused": **0 errors**. To the framework they are prose.
- The language does not say which state is the first, so it cannot say which states are reachable. A cheap clue exists: only the first state may have no transition leading to it. The script finds `pending` alone in `examples/orders`, and `pending` and `shipped` in the case above. The clue misses two states that lead only to each other.

So the rule "confirming requires payment" already fits in the framework, if payment is a state. "A paid order can be confirmed" does not fit in any form a tool can check.

## Limits

- One invented order, small, written by the same person who wrote the checker. That it works for the two real projects of #359 is a **hypothesis**. Those projects are sealed and were not opened.
- Nobody outside read the sentences. That a client approves them more easily than a formula is a **hypothesis**; it has to be tried with a real person.
- The four kinds do not speak of numbers, of order between rules, of time ("within 24 hours") or of several orders at once ("at most 3 per client"). With two fields there are 6 situations; with ten fields of four values there are more than a million, and listing stops being the right tool.
- The checker is a program, and is not itself proved. Its evidence is the 15 cases, 12 of them made to fail, and a reviewer who tried to defeat it and did, three times. Those holes are closed; others may exist.
- The check of the code sees only what `see()` shows. A hidden state that acts only from the sixth command on would go unnoticed.

## Recommendation (preference)

1. For #381, use the **columns** of this table for the reading rule: the words of the design, the predicate, the assumption, the witness, the proof, the section. Have the owner approve the sentences **before** the detailed specs. The four kinds are not enough there: the rule compares numbers (37 duels, 10 points, 80%) in a fixed order. That needs numeric predicates and Z3 or listing, as in R02, and **was not tried here**.
2. Require at least one `must-accept` or `can-reach` for each command. It is the cheapest line of all, and without it an empty implementation passes.
3. Do not put this in the framework yet. If one thing enters first, let it be the warning for more than one state with no way in. It needs no new syntax, and it does not catch every case.
4. Do not adopt Rattle or a full specification for this.

**The case for rejecting this.** The table is a second specification. If the detailed spec, the tests and the table say the same thing in three places, they can drift apart. A good client with ten well chosen examples may find the same contradictions by reading them, with no tool. If the trial of #381 finds in the table nothing that a careful reading did not find, reject it and keep examples only, asking for one case of "yes" and one of "no" for each rule, as the judge of #359 already does.

## Pending owner decisions

1. Who approves the sentences of the reading rule in #381: only the owner, or also someone who did not write the design?
2. Must every command have a promise (`must-accept` or `can-reach`)?
3. When two requirements contradict each other, does the work stop until the answer, or go on without that command?
4. Should the framework warn about a state nothing leads to? It has no issue yet.

## Properties another person can check

- `bun $D/check.ts all` ends with exit 0 and no line starting with `UNEXPECTED`.
- Delete R2 and R11 from `contract.ts`: an order that never confirms, and accepts the rest, passes.
- By hand: of the 18 pairs, the approved contract accepts four (`pay` and `cancel` when pending and unpaid; `confirm` and `cancel` when pending and paid) and refuses the rest.
- In `amounts.py`, lower `LIMIT` to 300: listing up to 5.00 now finds the contradiction, at 3.01.

## Sources

- Rattle at `3237c14` (Apache-2.0): [README](https://github.com/anthropics/rattle/blob/3237c1496bb7566637d2bacf51c67d8c984d4e56/README.md), SKILL.md and THREAT_MODEL.md, linked above. No code copied.
- [Z3 guide](https://microsoft.github.io/z3guide/); z3-solver 5.5.0.0 (MIT).
- This repository at `cb765da`: `src/contracts/ir.ts` (`IRTransition`, `IRInvariant`, `IRMethod`), `src/compiler/validate.ts`, `src/compiler/lang/`, `src/compiler/verify/gates.ts`, `examples/orders/orders.agentic`, section 3 of the design (the judge: "a case where it must act and one where it must not"); issues #274 and #351.
