# R05: what does the client buy for each delivery? (#379)

Part of #359. Read on 2026-12-22 at `main` `cb765da`. Nothing here was run against a model. No sealed project was opened. The `FV-NN` items the research backlog mentions are not in this repository, so nothing here relies on them.

## Question

The second sentence says "worth it" when F costs at most 80% of Sonnet alone **per run** and is not 10 points worse in duels. Does a client buy a run, or a finished system?

## Short answer

Today's rule can say "worth it" when nobody delivered anything. If the client buys a complete system, a small repair has two conditions: **F delivers at least as many complete systems as S (and S at least one), and both costs are above zero.** Recommended with them: keep today's promise of "not 10 points worse" as a limit on the mean loss in each project. The catch: with about 50 rules per project, complete systems may be so rare that no delivery-based rule ever says anything.

## Sources

- [`value-reading.ts`](https://github.com/joao-oliveira-softtor/agentic-ddd/blob/cb765da/scripts/evals/value-reading.ts): `costOf`, `possibleBands`, `secondAnswer`, `secondWithCost`, `costShare`.
- [`value-record.ts`](https://github.com/joao-oliveira-softtor/agentic-ddd/blob/cb765da/scripts/evals/value-record.ts): `runRecord.sessions`; [`value-session-cost.ts`](https://github.com/joao-oliveira-softtor/agentic-ddd/blob/cb765da/scripts/evals/value-session-cost.ts): `sessionCost`; [`value-runner.ts`](https://github.com/joao-oliveira-softtor/agentic-ddd/blob/cb765da/scripts/evals/value-runner.ts): `runProject`.
- [`evals/pricing.json`](https://github.com/joao-oliveira-softtor/agentic-ddd/blob/cb765da/evals/pricing.json), `retrievedAt` 2026-10-14.
- [Design](https://github.com/joao-oliveira-softtor/agentic-ddd/blob/cb765da/docs/superpowers/specs/2026-12-22-value-measurement-design.md) sections 4, 6 and 7; #379, #382, #384, #385, accessed 2026-12-22.
- [Anthropic API pricing](https://platform.claude.com/docs/en/about-claude/pricing), accessed 2026-12-22: Sonnet 5.5 and Haiku 5.5 prices match `pricing.json`.
- [Claude plans](https://claude.com/pricing), accessed 2026-12-22, FAQ on usage limits: "When you reach a limit, you can wait for it to reset, move to a higher plan, or, on paid plans, turn on usage credits to keep working at standard API rates."

## Premises

- **Evidence:** the reading compares cost per run and never counts complete systems.
- **Preference (#384):** the client buys a finished system that obeys the rules after the build and after the change.
- **Assumption:** both arms have the same number of runs, as the design says.

## Three different "costs"

|                        | What it is                                                                                                             | Measured?                                                                             |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| API-equivalent price   | tokens of each session times `pricing.json` (the dearer price when uncertain); what `costOf` sums                      | **evidence**: yes, per session                                                        |
| What a subscriber pays | a fixed monthly fee; past the usage limits, waiting, a higher plan or usage credits at API rates (Claude plans, above) | **no**. The page read gives no conversion from tokens to quota (not searched further) |
| Time                   | `durationMs` of model sessions                                                                                         | yes; it is not a person's time                                                        |
| Human time             | writing requirements, noticing a failure, retrying                                                                     | **not observed**                                                                      |

So "F costs X% of S" means API-equivalent price. A subscriber within the limits does not save that money (past them, paying usage credits, it can be real money) (**evidence** from the plans page and from the note in `pricing.json`, which says the campaign runs on a subscription).

Failures that finished are in the numerator: every session of a run is summed. A run lost to an outside failure has no record, so what it spent is **not** in the numerator (`value-runner.ts`, design section 6). A session cut by time gives only a lower bound.

## Definitions

A **delivery** is a run with every rule right after the build and at the end, with no confirmed finding (#382). **Cost per delivery** is the arm's total cost, failures included, divided by its deliveries.

## Reproduced cases (through `readValue`; F $0.70 and S $1 a run)

| Case (#385)                                                                   | Deliveries F, S | Today                                                      |
| ----------------------------------------------------------------------------- | --------------- | ---------------------------------------------------------- |
| T01: F 0,70,70,70,70; S 70 (mean loss 14 points)                              | 0, 0            | **worth it**                                               |
| T02: F 92,92,100,100,100; S 100 (US$ 7/6 against 10/10, +16.67% per delivery) | 6, 10           | **worth it**                                               |
| T03: F and S always 0                                                         | 0, 0            | **worth it**                                               |
| T07: both cost zero                                                           | 10, 10          | **worth it**                                               |
| T07: only S costs zero                                                        | 10, 10          | not worth it (an economic claim from a broken measurement) |

A cost measured in part (section 1b): when F was cut by time, today's answer is "not shown"; when only S was cut, it stays "worth it", which is sound because S can only cost more. #384 asks for no positive money claim with any partial cost, which is stricter.

Per attempt, per final completion and per delivery differ. With F complete at the end in 10 runs but after the build in only 8: $0.70, $0.70 and $0.875; S is $1.00 in all three.

**The aggregate hides a project.** F at $0.20 a run in one project and $1.20 in the other, all complete: $0.70 against $1.00 per delivery, so every rule below claims savings, while in the second project F is 20% dearer.

The hidden project can show in deliveries too: in the 40-point case below, F delivers 3 and S 5 in the second project, while the totals are 8 and 8.

## Alternatives

- **Today:** duels on rule scores and cost per run.
- **M:** today's claim, and also S delivers at least 1, F delivers no fewer than S, both costs above zero. No new formula is needed: if F spends at most 80% of S over the same number of runs and delivers at least as much, its cost per delivery is at most 80% too.
- **ML:** M, and F loses less than 10 points on average in each project.
- **N:** M without asking S to deliver: F at least 1 and no fewer than S. Weaker than M, and also refuses T01 to T03.
- **D (direct swap):** today's duels, with cost per delivery in place of cost per run.
- **G (no deliveries):** today's claim, F obeys some rule and passes ML's loss limit.
- **C (#384, relative):** replaces the duels. No session cut by time, success on both sides, mean loss under 10 points in each project, at most one delivery fewer, no more collapses than S, cost per delivery at most 80%.
- **C4:** C, and at least 4 of 5 deliveries of F in each project.

A repair only removes or adds the money claim. Where it refuses a "worth it", print "not shown" (this includes T07; any arm with a cost of zero also prints "not shown"). "Better than Sonnet alone" is a quality claim and stays, with no saving claimed per delivery; "but cheaper" is dropped.

"Collapse" is not defined in #384; here it is a final score of 0 (**assumption**).

## Offline experiment

```
bun run docs/research/2026-12-22-value-proof/r05/experiment.ts
```

`rules.ts` holds the rules and calls `readValue` for "today". Output:

```
## 1. The cases of #385, through readValue (F $0.70, S $1 a run)
T01: {"today":"worth-it","wins":20,"deliveries":"F 0 S 0","total":"F 7.00 S 10.00","perDelivery":"F - S -"}
T02: {"today":"worth-it","wins":15,"deliveries":"F 6 S 10","total":"F 7.00 S 10.00","perDelivery":"F 1.167 S 1.000"}
T03: {"today":"worth-it","wins":25,"deliveries":"F 0 S 0","total":"F 7.00 S 10.00","perDelivery":"F - S -"}
T07 both free: {"today":"worth-it","wins":25,"deliveries":"F 10 S 10","total":"F 0.00 S 0.00","perDelivery":"F 0.000 S 0.000"}
T07 S free: {"today":"not-worth-it","wins":25,"deliveries":"F 10 S 10","total":"F 7.00 S 0.00","perDelivery":"F 0.700 S 0.000"}
## 1b. A cost measured in part (today)
F partial: "not-shown"
S partial: "worth-it"
## 2. Per attempt, per final completion, per delivery
F: {"perAttempt":"0.700","perFinal":"0.700","perDelivery":"0.875"}
S: {"perAttempt":"1.000","perFinal":"1.000","perDelivery":"1.000"}
## 3. The aggregate hides a project
alpha: {"perDelivery":"F 0.200 S 1.000"}
beta: {"perDelivery":"F 1.200 S 1.000"}
both: {"perDelivery":"F 0.700 S 1.000","today":"worth-it","M":true,"C":true,"C4":true}
## 4. Where the rules part (true = a positive money claim)
T01: {"deliveries":"F 0 S 0","today":true,"M":false,"ML":false,"N":false,"D":false,"G":false,"C":false,"C4":false}
T02: {"deliveries":"F 6 S 10","today":true,"M":false,"ML":false,"N":false,"D":false,"G":true,"C":false,"C4":false}
T03: {"deliveries":"F 0 S 0","today":true,"M":false,"ML":false,"N":false,"D":false,"G":false,"C":false,"C4":false}
T07 both free: {"deliveries":"F 10 S 10","today":true,"M":false,"ML":false,"N":false,"D":false,"G":false,"C":false,"C4":false}
T07 S free: {"deliveries":"F 10 S 10","today":false,"M":false,"ML":false,"N":false,"D":false,"G":false,"C":false,"C4":false}
T11: 3/5 and 5/5 in both arms: {"deliveries":"F 8 S 8","today":true,"M":true,"ML":true,"N":true,"D":true,"G":true,"C":true,"C4":false}
one delivery fewer, 30% cheaper: {"deliveries":"F 8 S 9","today":true,"M":false,"ML":false,"N":false,"D":true,"G":true,"C":true,"C4":true}
F trades a near miss for a total collapse: {"deliveries":"F 8 S 8","today":true,"M":true,"ML":false,"N":true,"D":true,"G":false,"C":false,"C4":false}
F delivers 9/10, S 5/10, F at 90% of the cost: {"deliveries":"F 9 S 5","today":false,"M":false,"ML":false,"N":false,"D":true,"G":false,"C":true,"C4":true}
both unreliable: F 1/10, S 2/10, F at 30% of the cost: {"deliveries":"F 1 S 2","today":true,"M":false,"ML":false,"N":false,"D":true,"G":true,"C":true,"C4":false}
both unreliable, same deliveries: F 2/10, S 2/10, F at 30% of the cost: {"deliveries":"F 2 S 2","today":true,"M":true,"ML":true,"N":true,"D":true,"G":true,"C":true,"C4":false}
F 40 points worse in one project, deliveries 8 and 8: {"deliveries":"F 8 S 8","today":true,"M":true,"ML":false,"N":true,"D":true,"G":false,"C":false,"C4":false}
F delivers 10, S 0: {"deliveries":"F 10 S 0","today":true,"M":false,"ML":false,"N":true,"D":false,"G":true,"C":false,"C4":false}
F delivers 2, S 10, F at 10% of the cost: {"deliveries":"F 2 S 10","today":false,"M":false,"ML":false,"N":false,"D":false,"G":false,"C":false,"C4":false}
S cut by time: {"deliveries":"F 10 S 10","today":true,"M":true,"ML":true,"N":true,"D":true,"G":true,"C":false,"C4":false}
F collapses twice, S never: {"deliveries":"F 8 S 4","today":true,"M":true,"ML":true,"N":true,"D":true,"G":true,"C":false,"C4":false}
T02 with F at 40% of the cost: {"deliveries":"F 6 S 10","today":true,"M":false,"ML":false,"N":false,"D":true,"G":true,"C":false,"C4":false}
## 4b. Raising only the cost of F, from zero
F at $0, both perfect, S at $1: {"M":false,"C":false,"C4":false}
F at $0.7, both perfect, S at $1: {"M":true,"C":true,"C4":true}
## 5. Every pair of five-run results from {0, 70, 92, 100}
pairs: 3136
disagreements: {"MnotC":43,"CnotM":88,"CnotC4":445}
today: {"claims":1551,"fDeliversNothing":393,"fDeliversFewer":303,"fDeliversUnderHalf":1070}
M: {"claims":523,"fDeliversNothing":0,"fDeliversFewer":0,"fDeliversUnderHalf":247}
ML: {"claims":504,"fDeliversNothing":0,"fDeliversFewer":0,"fDeliversUnderHalf":241}
N: {"claims":1036,"fDeliversNothing":0,"fDeliversFewer":0,"fDeliversUnderHalf":570}
D: {"claims":523,"fDeliversNothing":0,"fDeliversFewer":0,"fDeliversUnderHalf":247}
G: {"claims":1499,"fDeliversNothing":380,"fDeliversFewer":282,"fDeliversUnderHalf":1037}
C: {"claims":568,"fDeliversNothing":0,"fDeliversFewer":0,"fDeliversUnderHalf":304}
C4: {"claims":123,"fDeliversNothing":0,"fDeliversFewer":0,"fDeliversUnderHalf":0}
## 6. When cost per delivery is the cost of retrying
ratio C/N, p=0.6, success $1, failure $3: 3
independent, at most 1: {"success":0.6,"spendPerDelivery":3}
independent, at most 3: {"success":0.936,"spendPerDelivery":3}
independent, at most 100: {"success":1,"spendPerDelivery":3}
dependent (same task always fails), at most 1: {"success":0.6,"spendPerDelivery":3}
dependent (same task always fails), at most 3: {"success":0.6,"spendPerDelivery":7}
dependent (same task always fails), at most 100: {"success":0.6,"spendPerDelivery":201}
## 7. Chance of a complete system if rules failed independently
each of 50 rules right with 0.9: 0.005
each of 50 rules right with 0.95: 0.077
each of 50 rules right with 0.98: 0.364
each of 50 rules right with 0.99: 0.605
```

In section 5 both projects get the same five results and F costs 70% per run, so it says nothing about uneven projects or other prices. The counts are combinations, not probabilities. **The `fDeliversFewer: 0` of C and C4 comes from this design:** with equal projects the gap in deliveries is even, so "one fewer" never appears there; the table below shows that C and C4 do accept it.

## Where the rules part, in plain words

| Situation                                                                                                                       | Who claims savings    | What it means for the client                                                                                                                          |
| ------------------------------------------------------------------------------------------------------------------------------- | --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| F delivers 8, S 9, F 30% cheaper                                                                                                | C, C4, D, not M or ML | #384 accepts paying less and getting one system fewer. M does not.                                                                                    |
| F trades a system with one rule wrong for one where nothing works (deliveries 8, 8; in that project F averages 80% and S 98.4%) | M, D, not ML or C     | M counts only complete systems, so it accepts a loss of 18.4 points, worse than the 14 of T01.                                                        |
| F delivers 8, S 8, but F averages 40 points less in one project                                                                 | M, D, not ML or C     | M does **not** promise "less than 10 points worse". ML does.                                                                                          |
| F builds two systems where nothing works, S none (deliveries 8, 4)                                                              | M, ML, D, not C       | ML limits the mean loss, not the number of total failures: F's mean is only 6.4 points lower.                                                         |
| F at 40% per run delivers 6, S 10 (T02 made cheaper)                                                                            | D, not M, ML or C     | D pays for fewer deliveries with a lower price. This is why it is not the recommendation: it trades deliveries for money with no limit but the duels. |
| F delivers 9, S 5, F costs 90% per run (50% per delivery)                                                                       | C, C4, D, not M or ML | M and ML miss a real saving, because they first ask for 80% per run.                                                                                  |
| F delivers 10, S 0, F 30% cheaper                                                                                               | N, not M, ML, D or C  | Asking S to deliver silences the rule exactly when only F works. There is no S cost per delivery to compare.                                          |
| F delivers 1, S 2, F at 30% per run                                                                                             | C and D, not M        | Without a floor, #384 calls an arm that works 1 time in 10 "worth it".                                                                                |
| F and S deliver 2 of 10 each, F at 30%                                                                                          | M, ML, D, C, not C4   | A cheaper way to fail 8 times in 10, unless there is a floor.                                                                                         |
| F and S deliver 3 of 5 in one project and 5 of 5 in the other (T11)                                                             | M, ML, D, C, not C4   | The floor refuses even when S is exactly as unreliable.                                                                                               |
| A session of S was cut by time, everything else perfect                                                                         | M, ML, D, not C or C4 | #384 asks for complete data. M keeps today's handling, which is sound when only S is partial.                                                         |

G is **rejected**: it claims savings with no delivery at all in 380 of the 3,136 combinations.

## When the ratio means "the cost of trying until it works"

Cost divided by deliveries estimates the expected spend per delivery under these conditions, none of which this campaign shows:

1. **Attempts are independent and alike:** the same chance and the same cost distribution every time (**evidence**: arithmetic, section 6 of the output). Cost may depend on the outcome; it need not be constant.
2. **The client can tell that an attempt failed.** Here the judge is hidden from the arms, so in real use this needs tests the client has and the arm did not write.
3. **Enough runs:** with 5 per project the ratio moves a lot with one run, and with no delivery it does not exist.

With a limit of retries and independent attempts, the spend per delivered system stays the same, but some clients get nothing (40% with one try, 6.4% with three, in the example). If the same task always fails, retrying only adds cost: $3 per delivery becomes $7 with three tries and $201 with a hundred. Do not print "cost of retrying until success" from this campaign.

## The problem that comes before the rule

A delivery needs **every** rule right. If 50 rules failed independently, each right 95 times in 100, only 7.7% of systems would be complete at one stage; at 90, 0.5%. A delivery asks for both stages, so its chance is equal or lower (**hypothesis**: rules do not fail independently, and no real run exists). The design aims the pilot at P **averaging** 40% to 70% of rules, not at complete systems. So every delivery-based rule may answer "nothing to claim", whatever the framework does. The pilot can show this before anyone signs.

## Result

- **Evidence:** T01, T02 and T03 give "worth it" today.
- **Evidence:** M, ML, N, D, C and C4 refuse all three.
- **Evidence:** D contains M (by the comparisons: a claim of M stays a claim with F made free, and its cost per delivery is at most 80%), so D is M plus tolerance for fewer deliveries and for a cost per run above 80%. M and C each claim cases the other refuses. ML is M minus the claims with a mean loss of 10 points or more.

## Recommendation (preference, for R06)

1. Make **ML** the money claim, and call it "cheaper per delivery". It keeps the promise the second sentence makes today ("not 10 points worse"). It gives up some of M's claims; the 19 of 523 in section 5 understate how many, because there both projects are alike and the limit is per project. Keep the quality sentence separate: a money rule should not erase an observed gain.
2. Always print deliveries (`n of 10`), cost per attempt and cost per delivery, per project and in total, and "API-equivalent price, not what a subscription pays".
3. Do not gate on the per-project cost ratio; print it, so a hidden project is visible.
4. Do not add a floor now. It is a product promise about reliability, not a fact about the framework.
5. After the pilot, count the complete systems. If there are almost none, do not sign a money claim for this campaign: publish costs per attempt with no "worth it".

## The case for rejecting this recommendation

ML is all or nothing on a 50-rule project, where one wrong rule in fifty turns a good system into "no delivery". It still accepts more total failures than Sonnet alone, if the mean stays close. It lets chance decide: one delivery fewer out of ten silences it. It misses savings per delivery when F costs more than 80% per run, which D and C catch, and it says nothing when only F delivers. A client who reviews and fixes code anyway buys rules obeyed, not perfect systems; for that client C's mean-loss limit alone is closer to the truth.

## Pending owner decisions

1. **What does the client buy:** a complete system, or a share of the rules done with someone fixing the rest? Example: F gets 49 of 50 rules in every run at half the price. "Complete system" says nothing was delivered; "share of rules" says nearly the same for half.
2. **May F deliver one system fewer than S and still be "worth it"?** Yes follows #384 and tolerates noise; no follows M and never trades a delivery for money.
3. **Is there a minimum reliability?** With 4 of 5 per project, a cheap arm that fails half the time is never "worth it", even when Sonnet alone fails just as much. Without it, that claim can be published.
4. If the pilot shows almost no complete system, drop the money claim or change the delivery definition **before** signing?
5. **May the money claim hide a big loss in one project?** Example: both deliver 8 of 10, but in one project F's systems average 40 points less. ML says no claim; M says "worth it". And may F fail completely more often than S? ML says yes while the means are close; C says no.

## Limits

- Invented scores on 100 rules; no real run, so nothing is known about how often a delivery happens.
- The rules are experiment code, without missing runs or confirmed findings. M, ML, N, D and G inherit today's handling of a partial cost; C and C4 refuse any.
- Power (how often each rule fires for a real gain) was not simulated: that is R04 and #386.
- "Today" for `better` counts as a money claim here only when F costs at most 80% of S.

## Properties another person can check

1. `readValue` answers `worth-it` on T01, T02, T03 and on T07 with both costs zero.
2. M and ML never claim when F delivers nothing or fewer than S; C4 never claims with fewer than 8 deliveries of 10.
3. Multiplying every cost by the same positive number changes no answer of M or C, up to the reader's rounding to billionths of a dollar (follows from the comparisons; not tested by the script).
4. While F's cost is above zero, raising only F's cost never turns "no claim" into "claim". From zero it does: a zero cost is refused as a broken measurement (section 4b).
5. With independent attempts, spend per delivery is the same for any limit of retries.
