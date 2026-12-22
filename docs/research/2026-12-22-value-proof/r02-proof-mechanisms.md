# R02: which mechanism can prove each property? (#376)

Part of #359. Revision read: `cb765da`. Sources read on 2026-12-22. Each important statement is marked **evidence** (executed here or quoted), **hypothesis** or **preference**. The references FV-05, FV-06 and FV-14 of the issue point to a backlog that is not in this repository, so this note does not use them.

## Question and short answer

Which of finite enumeration in TypeScript, Z3 and Lean can prove which kind of property, at what price?

- **Default: enumeration in TypeScript**, because it runs the real code and adds nothing to install. Alone, it showed that the property of the reader is false and exactly when #283 happens. It proves only the cases it lists.
- **Z3, outside the CI, when numbers have no small limit.** It found how wrong the reader can be: "worth it" with F almost 25 points below S. The plain enumeration used here stopped at 21.
- **Lean: not now.** It proved what we asked, for lists and histories of any length, but the two properties of the framework that mattered were settled by enumeration in seconds.

## What each answer means

| Answer | What it says | Example here |
| --- | --- | --- |
| Universal proof in the model | true for every value of the model; says nothing about the code until someone compares both | Lean theorems; Z3 `unsat` over real numbers |
| Limited check | true for the cases listed or up to a depth | 296,460 cost inputs; `b1`, 8 commands |
| `sat` with a witness | a concrete case exists; it can be replayed | every line `REPLAY` |
| `unsat` | no case exists, if the solver is right; Z3 gave no certificate here | `c5` |
| `unknown`, timeout | **nothing**: neither true nor false | `c8` (50 ms); cvc5 on `a1` and `c3` (60 s) |
| Test | true for the cases that ran in the real code | 4,000 cases against `readValue` |
| Reading | a person read the code; nothing ran | row 11 of the table below |

## Premises

1. The model of the reader takes scores as given by the judge. If the judge is wrong, everything here is about wrong scores.
2. `N` is the number of runs of a team and `C` its total cost. The reader refuses to answer if a run is missing, so there `N_F = N_S = 10`.
3. An order has no state that matters besides its status, and a cancellation always comes with a reason. I read that in `examples/orders/domain/order.ts`; no tool checked it.

## Alternatives

| | Enumeration (Bun 1.5.0) | Z3 5.5.0 | Lean 4.37.1, no Mathlib |
| --- | --- | --- | --- |
| Ran? | yes | yes | yes |
| Time of the scripts | about 16 s in 5 scripts | 17 to 22 s, 22 queries | 2.1 s |
| Disk | 0 | 105 MB with cvc5 | 3.4 GB |
| License | this repository's, MIT | MIT (cvc5: its package brings LGPL and GPL texts, which I did not analyse) | Apache-2.0 |
| In CI | a normal test | one Python package, pinned | the 3.4 GB toolchain, cached |
| What another person checks | reruns the script | reruns; or gives the SMT-LIB files to another solver | reruns; the kernel checks each proof again |
| Has to be trusted | Bun, and that the list of cases is complete | Z3, and the translation to formulas | Lean's kernel, three standard axioms, and the translation |
| Runs the real TypeScript? | **yes** | no | no |

The tools are used only outside the package and nothing of them is distributed. My reading, not legal advice, is that no license reaches what we publish. No code of Rattle was copied.

[Rattle](https://github.com/anthropics/rattle/tree/3237c1496bb7566637d2bacf51c67d8c984d4e56) (Apache-2.0; "Research preview. Not maintained and not accepting contributions.") was read, **not executed**: it proves programs written in its own language, and would mean rewriting ours. Its [skill](https://github.com/anthropics/rattle/blob/3237c1496bb7566637d2bacf51c67d8c984d4e56/skills/rattle/SKILL.md) has two rules worth keeping: never weaken a contract to get a pass, and "a contract can be too weak and still prove. Cover each case of the result and the new state, then break the body on purpose and check that the build refuses it."

## Offline experiment

From the root of the repository, with `D=docs/research/2026-12-22-value-proof/r02` and the tools in a folder `$T` outside it:

```sh
uv venv $T/venv && VIRTUAL_ENV=$T/venv uv pip install z3-solver==5.5.0.0 cvc5==1.5.0
# Lean: elan 4.5.0 with ELAN_HOME=$T/elan, toolchain leanprover/lean4:v4.37.1
for s in cost order reading; do bun $D/$s.ts | tee $T/$s.out; done
mkdir -p $T/smt && $T/venv/bin/python -I $D/z3_checks.py $T/smt | tee $T/z3.out
$T/venv/bin/python -I $D/cvc5_check.py $T/smt          # minutes; or pass names: c5 e4
ELAN_HOME=$T/elan $T/elan/bin/lean $D/Proofs.lean | tee $T/lean.out
cat $T/*.out | bun $D/replay.ts                        # each counterexample, outside the tool that found it
bun $D/roundtrip.ts; bun $D/framework.ts               # the framework itself
```

`replay.ts` receives only the numbers of a counterexample. Z3 may print another case on another run; whatever it prints is replayed. All 14 were reproduced: 6 in `readValue`, 2 in `Order`, and 6 of the cost limit, which has no code of its own to call and is only computed again in whole numbers.

### (a) The cost limit: `5·C_F·N_S ≤ 4·C_S·N_F`

- **Evidence, universal in the model:** with `N_F`, `N_S` and `C_S` above zero, this is the same as "F costs at most 80% of S per run" (Lean `bound_is_ratio`, over fractions; Z3 `a1`, over real numbers; 296,460 whole inputs by enumeration).
- **Drop one condition and it misleads.** With `N_S = 0`, "cost per run of S" has no meaning, and the limit reads `0 ≤ 4·C_S·N_F`: any F is "cheap" next to a team that never ran. The same with `N_F = 0`, or `C_S = 0` and `C_F = 0`. Enumeration and Z3 found all three; Lean proves that the first holds for every cost (`without_nS`). `readValue` is protected against the first two, because it asks for all the runs. It is **not** protected against the third: with both costs zero and equal scores it says "worth it".
- **Cost measured in part.** In the model, the completed cost always falls in a band the reader considered (Lean `partial_cost`, Z3 `a5`). On `readValue`, in 972 cases with three patterns of scores, the missing part never changed the **outcome**. It can change the words after it: the reader prints "not worth it" where the full cost would add "but cheaper". It leaves a remark out.
- **Rounding.** The same limit written with division in TypeScript fails: `(44/9)/(55/9)` gives `0.8000000000000002`, and it is exactly 0.8. Adding dollars fails too: `0.01 + 0.23 <= 0.8 * 0.30` is false, and 24 cents is exactly 80% of 30. `value-reading.ts` avoids both by adding whole billionths and never dividing. That is exact up to US$ 90,071.99 per team; the campaign stops at US$ 200.

### (b) A transition of an order

- **Evidence, limited check on the real class:** in every sequence of up to 8 `confirm` and `cancel` (3,586 steps), `Order` accepts exactly what `orders.agentic` declares (read from the file), records one event when it accepts, and keeps its status when it refuses.
- **Evidence, universal in the model:** confirmed is entered only from pending, and cancelled is final, for a history of any length (Lean `cancelled_is_final`, by induction; Z3 `b2`, one step from any state). Z3 `b1` is only the limited version, 8 commands.
- **Witness:** a pending order can be confirmed. Without this check, an order that refuses everything would pass the two rules above.
- **Drop the guard of `confirm`:** the three tools (Lean as a theorem, `without_the_guard`) reach "cancel, confirm" as the way to confirm a cancelled order. The real `Order` refuses it with `ORDER_INVALID_TRANSITION`.

### (c) A property of the reader

> If the second sentence is `worth-it`, F does not average 10 points or more below S.

**False today.** Each tool found its own counterexample, and `readValue` said "worth it" for all of these, at 70% of the cost:

| Found by | F, two projects | S, two projects | Averages |
| --- | --- | --- | --- |
| Enumeration, 10 rules | all zeros | `0 0 0 0 0` and `0 0 1 10 10` | 0% and 21% |
| Lean, scores in % | all zeros | `0 0 0 0 60` twice | 0% and 12% |
| Z3, 50 rules | `45 45 50 50 50` and `0 0 0 0 46` | `49 49 49 49 50` and `4 4 50 50 50` | **57.2% and 80.8%** |

**The same count prints a false sentence in rule 2.** The review of this note found it. "Not worth it, but cheaper, and less than 10 points worse" also comes from the duels alone. With two of ten runs at zero, F `46 46 46 46 46` and `0 0 45 46 46`, S all 50 (`e1`), `readValue` prints it with averages of **73.4% and 100%**.

Two teams with 0% in everything are also "worth it". That does not break (c); it is a second problem, about a minimum score.

**Why.** Rule 3 counts duels with a head start of 10 points. A lost duel counts the same for 11 points or for 100, and 13 of the 50 can be lost.

**How bad it can be** (evidence, Z3, universal in the model). Points F can be below S on average:

| | 50 rules per project | Any number of rules |
| --- | --- | --- |
| "Worth it" | 23.6, never 23.8 (`c2`, `c3`) | 24.999 is possible, 25 is not (`c4`, `c5`) |
| "Less than 10 points worse" | 26.6, never 26.8 (`e1`, `e2`) | 27.999 is possible, 28 is not (`e3`, `e4`) |

cvc5, a second solver, agrees with all of them except `c3`, where its 60 s ran out. The reviewer of this note got the same four limits by another way: every order of the 25 duels of a project, solved exactly (that script is not here). With 10 rules, Z3 and our enumeration agree on 21. Without any solver, Lean proves by hand a weaker limit for "worth it", 30.7, for whole scores from 0 to 100 (`todays_rule_promises`).

**The corrected version.** Both uses of the count also need F to average less than 10 points below S. "Worth it" then becomes "not shown", and "not worth it" loses the words "but cheaper, and less than 10 points worse".

- It holds by the added condition alone, so the proof is trivial (`corrected_holds` and `c6`, for "worth it"; the other use holds the same way). I say so because "proved" could sound like more.
- For "worth it", it is the smallest correction: any other rule that is stricter than today's and has the property says "worth it" only where this one does (Lean `corrected_is_the_weakest`).
- It does not kill the answer: "worth it" with F below S is still possible (`c7`).
- Over `readValue`, in 4,000 seeded cases, it changes 19 of the 438 "worth it" and 6 of the 309 "but cheaper".

**From model to code.** The enumeration uses the second sentence written again from the English text of the design, not from the code. It gave the same answer as `readValue` in the 4,000 cases, which covered 5 of its 7 answers (the two about missing data did not appear). This is a test, not a proof. Z3 and Lean model only the counts of rules 2 and 3 (Lean, only 3) and were compared with the code only at their counterexamples.

## What of the framework itself can be proved

Real functions of `src/compiler`, by `framework.ts` and `roundtrip.ts`. "True" and "false" are evidence unless the row says otherwise.

| # | Property | Today | Cheapest mechanism | Distance from the model to the code |
| --- | --- | --- | --- | --- |
| 1 | The code `generate` writes from a text passes the `compile --check` that compares both | **False** (#283): 49 of 64 lists of start states fail | enumeration with the real commands | none for this part of the language; other parts not covered |
| 2 | A change in the text reaches the code | **False**: rename and retype a field of a `value`; the gate sees nothing, and `generate` says "nothing to generate" | the same | none |
| 3 | An item is `done` only with everything it depends on `done`; the waves list each pending item once, after its dependencies | **True** in all 543 graphs of 4 entities, with every set of finished items (8,688 projects); for any size, hypothesis | enumeration of small graphs | none: runs `evaluateStatus` and `waves` |
| 4 | `done` means some test passed | **False** for an item with nothing to cover: `done` with 0 tests | enumeration | none |
| 5 | `done` speaks of the current rule | **False** for `status` and `next`: "at most 3" becomes "at most 5", same ID, still `done`. An open proposal that covers the rule takes it back to `implemented`, until a test covers the criterion of the proposal; `verify --item` compares the hash (by reading) | enumeration | none |
| 6 | `verify` `done` means the rule is checked | **False** (#274). Executed here: the decision of the gate. Given "every test still passes with the body removed", it says `done` with a warning. That result was given by hand, not measured | mutation. It is a test and cannot be a proof | does not apply |
| 7 | That check is silent only if a test failed without the rule, or the kind of rule is out of its reach (#317) | **True** for the 13 outcomes; that each outcome is classified right is not covered | enumeration, kept complete by the type checker | small: the decision only, not the run |
| 8 | A body calls only what its `uses` lists | **False** (#355; not executed again) | static analysis of the calls | medium: a call through a variable or `any` escapes |
| 9 | The behaviour follows the declared transitions (#9) | **True** for `Order`, 8 commands; unknown for other entities | enumeration of sequences, generated from the declaration | none, but only what the status shows |
| 10 | The code being verified cannot forge its own approval | **False** (#318; not executed again) | isolation. The property is about the machine, and a model would hide the problem | not useful to model |
| 11 | Another specification gives another hash | unknown: depends on SHA-256 having no collision; parameters and value fields are not in the hash (by reading `src/contracts/ir.ts`) | reading | does not apply |
| 12 | The same meaning gives the same hash | **False**: start states in another order | enumeration | none |

Row 2 needs care: ADR-0012 (D4) already says that parameters and value fields are not gated. It also says that "`generate` rewrites them". For parameters it does; for the fields of a value that changed in nothing else, it does not.

### Proof of concept: row 1, to the end

1. **Statement.** For every list of start states with no repetition, in any order, the gate finds no difference between the text and the code generated from it.
2. **Enumeration, real commands, 3.2 s.** One entity with four states and one method for each of the 64 ordered lists. `compile --check` refuses 49, exactly those not in alphabetical order.
3. **Cause of #283, which the issue had not looked for.** `src/compiler/delta/render.ts:625` writes the start states sorted, `src/compiler/lang/build-ir.ts:70` keeps the order of the text, and `src/compiler/diff.ts` compares them as lists. In `orders`, `pending | confirmed` becomes `['confirmed', 'pending']`.
4. **Any length.** In Lean, the gate passes if and only if the text was already in order (`gate_passes_iff_in_order`), and with both sides in one order it always passes (`in_order_the_gate_passes`). The model has only the sort and the comparison.
5. **The fix, tried in a throwaway copy, not here.** Removing `sorted(...)` from that line: 0 of 64 fail, `orders` generated from its text has no `lang.drift`, and the 1,152 tests of `src/compiler/delta` and `src/compiler/lang` pass. Hashes do not change, as they would if the start states were sorted in the IR.

**What this says about price.** Step 2 found the defect and its exact shape. Lean added "for five states or more too", which nobody doubted. For this property it was not worth 3.4 GB.

## Limits

- Z3's `unsat` has no certificate here. cvc5 confirmed `a5`, `b1`, `b2`, `c1b`, `c5`, `c6`, `e2` and `e4`. It could not decide `a1`, which Lean proves, nor `c3`. In this repository `c3` rests on Z3 alone; the reviewer's enumeration, not included, agrees.
- The proofs are about models written by hand. A wrong copy of rule 3 would prove something else; the replay and the 4,000 cases lower that risk and do not remove it.
- Lean's `grind` and `omega` build proofs that the kernel checks. `#print axioms` shows only `propext`, `Classical.choice` and `Quot.sound`.
- Everything ran on one Linux machine. Bun was 1.5.0, and the CI uses 1.4.4. The scripts are not in the CI.
- The other secondary outcomes of `readValue`, and the first sentence, were not studied.

## Recommendation (preference)

1. Use enumeration on the real code for every finite rule, written as a normal `bun:test`.
2. Use Z3 by hand, with the version pinned and the script kept next to the note, when the numbers are too many to list. Always replay what it finds. Do not add it to the CI or to the package.
3. Do not adopt Lean now. Reconsider if a property about lists or histories of any length decides something and enumeration leaves a real doubt.
4. Never write "proved" alone. Write "proved in the model", "checked up to N" or "tested".

**The case for rejecting this.** Enumeration looks complete and may not be: whoever writes the list also chooses what stays out. On the grid of 10 rules the widest gap was 21 points, and the real limit is 25; a reader of "all 9 million cases checked" could take 21 as the answer. The first version of this note also missed the false sentence of rule 2, because nobody had asked about it: no tool here looks for the right question. If the reading rule is what a paper defends, the strongest option is the opposite: prove in Lean a complete model of the reader and generate the TypeScript tests from it. I reject that because the model would still have to be compared with the code by tests, and the rule is small. Someone who fears a mistake in the rule more than the cost of the tool can fairly choose otherwise.

## Pending owner decisions

1. **The average in the second sentence.** Add "F averages less than 10 points below S" to "worth it" and to "but cheaper, and less than 10 points worse"? Without it, a published "worth it" could stand next to 57% against 81%, and "less than 10 points worse" next to 73% against 100%. And what is said when only this condition fails in "worth it": "not shown" (used here) or "not worth it"?
2. **A minimum score.** Should "worth it" need one? Today two teams at 0% are "worth it".
3. **Zero cost.** Should a team with total cost zero be read as a missing measurement?
4. **#283** has a cause and a one-line fix, not applied here because this research does not change `src/`.
5. **Row 2** has no issue yet: fix `generate`, or correct the sentence of ADR-0012?

## Sources

- [Z3 guide](https://microsoft.github.io/z3guide/) and [z3-solver 5.5.0.0](https://pypi.org/project/z3-solver/5.5.0.0/) (MIT).
- [Lean 4.37.1](https://github.com/leanprover/lean4/releases/tag/v4.37.1) (Apache-2.0), commit `6be762c`; [elan 4.5.0](https://github.com/leanprover/elan/releases/tag/v4.5.0).
- [cvc5 1.5.0](https://pypi.org/project/cvc5/1.5.0/).
- Rattle at `3237c14`: README, SKILL.md and [THREAT_MODEL.md](https://github.com/anthropics/rattle/blob/3237c1496bb7566637d2bacf51c67d8c984d4e56/rattle/docs/THREAT_MODEL.md).
- This repository at `cb765da`: `scripts/evals/value-reading.ts` (`secondAnswer`, `possibleBands`, `duelHalves`), section 4 of the design, `src/compiler/state.ts`, `item-spec.ts`, `verify/`, `lang/`, `delta/render.ts`, ADR-0012, `examples/orders`.

## Properties another person can check

- `bun $D/reading.ts` prints a widest gap of 21 points and 0 differences from `readValue`.
- In `z3_checks.py`, change 25 to 24.999 in `c5`: `unsat` becomes `sat`.
- In `Proofs.lean`, remove `gap ps < 100` from `corrected`: `corrected_holds` stops compiling.
- By hand, for the Z3 row of the table: F wins at least 37 duels with a head start of 5 rules, S wins fewer than 37 without it, and the averages are 57.2% and 80.8%.
- By hand, for rule 2: with the head start of 5 rules, the two runs of F at zero lose 10 duels, the run at 45 ties 5 and the others win 35, so F has 37.5; without it, S wins all 50.
- `bun $D/roundtrip.ts` prints 49 of 64. In the output of `generate` for `orders`, `cancel` has `['confirmed', 'pending']`.
