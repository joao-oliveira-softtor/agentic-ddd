# R06: where the five notes fail, and one rule made of them (#380)

Part of #359. Read on 2026-12-22 at `main` `9868e08`. No model was called for the measurement and no sealed project was opened. Statements are marked **evidence** (run here), **hypothesis** or **preference**. The decision is in [ADR-0017](../../adr/ADR-0017.md). The items `FV-08` and `FV-15` that #380 asks to link are in a backlog that is not in this repository; the ADR treats the distance between a model and a real run in its own words.

## Short answer

1. The five notes do not fit together as they are. Two of them prove or keep things about a count that a third replaces, and two false sentences of today's first answer survive all five.
2. One rule made of them closes the cases of #385 and is short. Its first sentence keeps the promised 5%. Its money sentence promises no error rate, and has to say so.
3. **The money sentence will probably have nothing to say in this campaign.** It needs finished systems, and the difficulty we aim at almost never gives one. The pilot, as designed, cannot warn us: it does not run Sonnet alone.

## Sources and premises

The notes [R01](r01-requirements-before-specs.md), [R02](r02-proof-mechanisms.md), [R03](r03-regression-when-a-rule-changes.md), [R04](r04-inference-for-ten-blocks.md) and [R05](r05-what-the-client-buys-per-delivery.md); the [design](../../superpowers/specs/2026-12-22-value-measurement-design.md); `scripts/evals/value-reading.ts`; issues #380 to #389, all read on 2026-12-22. No outside source was added: those of the notes were not opened again.

Premises: P decides, two projects, five runs (the owner's decision); the order is drawn as R04 proposes; the judge's scores are right.

## How the review was made

A new reviewer received only the design, `value-reading.ts` and the inputs and accepted results of the cases, and was not told that notes existed. The [answer](r06/blind-answer.md) was saved before any note was opened. Then the main recommendations of each note were attacked with counterexamples, below.

The accepted results of the cases already say that T01, T03 and T06 must be refused, so agreeing on those, and on the floor of T11, is not independent evidence. What the blind reviewer added alone are five points that no note has, or only in part: cheap early deaths buy the verdict, "helps" with zero gain in one project is printed without the numbers by project, one cut session of F forbids "worth it", the pilot's target almost excludes finished systems (R05 has the reason, not the link with S), and "no gain" next to an observed +12.

## What the notes got wrong or left open

| # | Note | Problem | Counterexample that ran |
| --- | --- | --- | --- |
| 1 | R02 and R04 | R02's exact limits ("worth it" is never 25 points worse) are about 37 duels. R04 replaces the 37, and **the limits do not go along** | F `96 90 86 88 0` and `0 0 92 94 94`, S `86 94 84 94 84` and `100 94 100 100 100`: with R04's count F "wins" with the head start (45 of 1,024), S does not win (58), and F is **29.6 points below** |
| 2 | R04 | It keeps "the order of the rules", so the false words of the first sentence stay | T05: F averages **+12**, 12 of 1,024 for P with the head start, and the answer is "no gain of 10 points or more". T04: +10.4 and "by less than 10 points" |
| 3 | R04 | It does not say that its count lets a **better run of F lose "helps"**. The 37 duels never did that | F `74 64 64 72 92` and `66 64 62 78 68`, P `44 52 46 72 68` and `48 66 82 58 56`: 50 of 1,024, "helps". Raise the 74 to 100: 54, "inconclusive". It is rare: 54 of 36,005 raises. The average gain in place of duels does not have this, but loses 11 points of power when runs collapse (R04) |
| 4 | R04 | With equal *averages* it reports a wrong "helps" of 4% to 8%. Other shapes are worse | F 70.6 in 85% of the runs and zero in the rest, P 60, swing 2: **15.3%**. The 5% is about "never better in any place", not about averages |
| 5 | R04 | It takes the count to F × S too. For the money it adds nothing | In the 20 scenarios of `rates.py 2` the money claim is the same with and without the duels; in random campaigns the duels would refuse 7% more (2,494 of 36,271). What it would prove is only "in at least one place F lost less than 10" |
| 6 | R05 | "The pilot can show this before anyone signs." **It cannot:** the pilot runs P and H, and the money sentence is about F and S | Design, section 5. Finished systems of P say little about Sonnet working alone |
| 7 | R05 | "Do not add a floor now." Without one the claim is often false when the teams are unreliable | F finishes 40% and S 50%, at 70% of the cost: a finished system of F really costs 87.5% of S, and the claim comes out in **40%** of campaigns; with a floor of 4 in 5, in 0.7% |
| 8 | R05 | It says that its rule misses "a real saving" when F finishes 9 and S 5 at 90% of the cost. One campaign with 9 against 5 does not show a saving | Row 9: how often luck alone gives one |
| 9 | #384 | Cost **per finished system** at 80% turns luck into a saving. #386 never simulated teams with the same price | Same price, same chance of finishing: the claim comes out in **12%** (chance of 90%), 20% (80%), 34% (50%) and 37% (30%) of campaigns. With R05's cost per run: 0% |
| 10 | #383, #384 | "No more collapses than the other team" as a condition | It costs about 5 points of power (58.3% to 53.1% with 1 dead run in 20) and hardly helps with row 4 (15.3% to 15.3%, 12.4% to 12.1%, 14.6% to 10.1%) |
| 11 | #382 | "Preserved obligations verified" as a condition of a finished system repeats another one | R03: the kept rules are part of the final rules, so every final rule right already means every kept rule right |
| 12 | R03 | "What is missing is a denominator." With it, the number still favours who built less | A team that builds all 50 kept rules and loses 5 has "5 of 50"; one that never built the 10 hard ones has "0 of 40". The first ends with 45 right, the second with 40. Print the kept rules right at the end too |
| 13 | R01 | "At least one `must-accept` or `can-reach` for each command" is too weak, and `can-reach` names no command, so no tool can check it as written | Promise `cancel` only by "some order gets to cancelled": an order that never cancels after payment passes the whole contract. Ask for a `must-accept` for each command |

**Empty proofs.** None of the proofs of R02 rests on an impossible premise: the ones that matter come with a case that satisfies them (`b3`, `c7`, the order of R01). Two are true by construction and prove less than their names suggest. `corrected_is_the_weakest` holds for *any* condition added to *any* rule, so it says nothing in favour of the 10 points. R03's implication is only "a part of the list is right when the whole list is". R02 says the first half of this; read them as descriptions, not as support for a rule.

**Contradictions.** The size of the loss: R02 asks for a limit on the two projects together, R05 for one in each. The second contains the first. The floor: R05 no, #384 yes. Partial cost: #384 and T10 refuse any; R05 accepts one of S, because the real saving can only be larger. The rule below takes R05's limit and partial cost, and the floor of #384.

## The joined rule

[`rule.ts`](r06/rule.ts) is the whole rule, except that it receives complete campaigns (no missing run, no confirmed finding) and does not say which condition of a *no claim* failed. "F wins" means R04's test: at most 51 of the 1,024 swaps give F as many duels; a head start of 10 points goes in before the swaps. A system is **finished** when it has every rule right after the build **and** at the end, and no confirmed finding.

**F against P**, in this order:

1. *Inconclusive*, a run is missing.
2. *Helps*: F wins, averages at least 10 points more and is not below P in either project. If P also wins with the head start: *inconclusive, a few runs carry it*.
3. *Harms*: P wins and averages more.
4. *Inconclusive*, with its reason, if the observed gain is 10 or more: *the projects disagree* if F is below P in one of them, otherwise *gain seen, not enough evidence*.
5. *Inconclusive* if P does not win with the head start, or if P is above 85% in a project (no room).
6. *Small gain, less than 10*, if F wins and averages more; otherwise *no gain of 10*.

**F against S** has two separate answers.

**Quality**, with the same tests: *better* (as "helps"); *better, by less than 10 points* if F wins and averages between 0 and 10 more; *worse* if S wins and averages more; *inconclusive*, with the reason, if F wins and averages 10 or more above but is not *better* (a few runs carry it, or the projects disagree); otherwise *no difference shown*.

**Money**, in this order:

1. *No claim*: a run is missing, or a total cost is zero, which means it was not measured.
2. *No saving*: F costs the same as S or more and finished no more systems. Not used if a session of S was cut by time, because S may have cost more.
3. *Nothing finished to compare*, if neither finished any. *Only F finished systems*, or *only S*, if one of them finished none; the count is printed.
4. *No claim*: a session of F was cut by time, so F may have cost more.
5. ***Cheaper per finished system***, if all of this holds: F costs at most 80% of S; F finished at least as many systems as S, and at least 4 of 5 in each project; F loses less than 10 points on average in each project.
6. *No claim*, with the condition that failed.

There are no duels in the money answer. It is arithmetic about what these ten runs did.

**Always printed:** averages, wins and ties by project; finished systems (n of 5, by project); dead runs, meaning 10% or less, what the design allows an empty system; cost per run and per finished system, by project; kept rules broken, that could break, and right at the end.

### Its rates

20,000 campaigns per line, the noise of R04, P at 60; in percent. The standard error is at most 0.35. **Evidence, simulated.**

| True gain, swing | helps today | helps | harms | less than 10 (small, or no gain) | inconclusive |
| --- | --- | --- | --- | --- | --- |
| 0, 12 | 2.3 | 2.2 | 4.4 | 43.1 | 50.3 |
| 5, 12 | 13.8 | 13.2 | 0.6 | 18.8 | 67.4 |
| 10, 6 | 51.7 | 51.7 | 0.0 | 4.5 | 43.9 |
| 10, 12 | 41.9 | 40.5 | 0.0 | 4.5 | 55.0 |
| 15, 12 | 75.1 | 73.5 | 0.0 | 0.5 | 25.9 |
| 20, 12 | 94.1 | 93.1 | 0.0 | 0.0 | 6.8 |
| +30 in one project, 0 in the other, 12 | 43.4 | 39.5 | 0.0 | 0.1 | 60.4 |
| 15, 12, 1 run in 10 at zero | 49.2 | 48.3 | 0.0 | 1.1 | 50.6 |

**Does putting conditions together keep the promise?** Yes. Each answer that names a winner is R04's test plus more conditions, and more conditions can only make it rarer. On 300 tables of scores, going through all the 1,024 draws, the worst were: "helps" 4.98%, "harms" 4.98%, one or the other 9.96%, and "less than 10" 4.98% when F is 10 points above in every place. The draw of the order is a condition of all of it.

Money claim, F at 70% of the cost of S unless said; a system that fails has 92% of the rules:

| Chance that F and S finish | What is true | today | R05 (ML) | **joined, floor 4 of 5** | #384 with floor |
| --- | --- | --- | --- | --- | --- |
| 100%, 100% | 30% cheaper | 100 | 100 | **100** | 100 |
| 90%, 90% | 30% cheaper | 99.9 | 65.8 | **63.4** | 81.2 |
| 80%, 80% | 30% cheaper | 99.5 | 61.6 | **45.7** | 53.1 |
| 80%, 100% | only 12.5% cheaper | 96.7 | 10.7 | **10.7** | 37.9 |
| 60%, 100% | F dearer | 63.5 | 0.7 | **0.7** | 4.6 |
| 40%, 50% | only 12.5% cheaper | 94.5 | 40.1 | **0.7** | 0.8 |
| 0%, 0% | nothing delivered | 100 | 0 | **0** | 0 |
| 90%, 90%, same price | no saving | 0 | 0 | **0** | 12.2 |

Over all 1,296 ways to finish 0 to 5 systems, at five prices: no claim with a finished system dearer than 80% of S, none with fewer systems than S, none lost by F finishing one more, none won by F getting dearer.

### Every answer can be reached, but not in practice

[`cases.ts`](r06/cases.ts) has a case for each answer, except a missing run. In practice:

- *A few runs carry it* appears in 0.01% of simulated campaigns or less. *No room* is rare if the pilot meets its target: 0.2% at a swing of 12 and 1.7% at 18, with P at 70, the top of the target.
- **"Cheaper per finished system" is close to impossible at the difficulty we aim at.** P is aimed at 40% to 70% of the rules. If S averages 80% with a swing of 6, in 99% of campaigns S finishes nothing in ten runs; at 90%, in half of them. With the floor, the claim needs F to finish 8 of 10: 0.03% even when both average 95%. If rules failed independently, each right 95 times in 100, one stage would give at least one finished system of S in 55% of campaigns, and two stages in 6%. **Hypothesis:** the noise is invented, and the simulation asks only for the final stage.
- The design estimates that F costs as much as S. Then "at most 80%" fails before anything else.
- One cut session of F is enough to lose the claim. With 300 short sessions (**hypothesis**) and 1 in 100 cut, only 5% of campaigns would have none.

**What to publish then.** Not "not shown", which sounds like a missing test. The fixed text would be: "In 10 attempts, F finished 0 systems and S finished 1. There is no cost per finished system to compare. One attempt cost US$ X with F and US$ Y with S, and they obeyed A% and B% of the rules." No verdict about money, and the first sentence is not affected.

### Holes that remain

- *Helps* with no gain in one project: +30 and 0 gives it in 39.5% of campaigns. The numbers by project are printed next to it.
- *Helps* when F is more often good and sometimes dead, with equal averages: up to 15.3% found here. Five runs cannot see it. The dead runs are printed.
- Two dead systems of F and a money claim: F finishes 4 and 4 with the others at 0, S 3 and 3 with the others at 60. F did finish more for less, and it is true of these runs.
- F finishes 80% and S always: a claim of "20% cheaper" that is really 12.5% comes out in 10.7%.
- One project can be dearer than the other (R05). It is printed, not refused.
- *Better* can come with nine times the cost, or with 20% of the rules against 10%. The cost is printed in the same line.
- What a lost and repeated run had already spent is not in the cost (R05). It favours who loses more runs.
- **Dying early can still buy the claim.** Each team finishes 4 and 4, and S fails with 40% of the rules. If F fails with 98% and costs 85% of S: *no claim*. If the same two runs of F die at once, score 0 and bring the cost down to 72%: *cheaper*. A limit on dead runs would stop this case; it costs about 5 points of power if used in the first sentence (row 10), and was not simulated for the money.
- *Harms* and *worse* have no minimum size: a loss of 1.2 points is enough if it is steady. The size is printed.
- *No gain of 10* and *small gain* can hide opposite projects: F 10.4 points below in one and 10 above in the other gives *no gain of 10*.

## Run it again

From the root, with the Python environment of [R04](r04-inference-for-ten-blocks.md):

```sh
D=docs/research/2026-12-22-value-proof/r06
bun $D/cases.ts                           # the cases of #385 and of the blind review
bun $D/notes.ts                           # rows 12 and 13 of the table
for k in 1 2 3 4 5 7 8; do python $D/rates.py $k; done      # about 1 minute in all
python $D/rates.py 6 > campaigns.json && bun $D/cross.ts campaigns.json
```

Outputs in [`r06/output/`](r06/output/). `rates.py` prints the rates of the first sentence (1) and of the money (2, 3), what each condition does (4), row 3 (5), row 4 and the 5% (7) and row 1 (8). The rule is written twice, in TypeScript and in NumPy, and for the first sentence and the money both gave the same answers, floor included, in 3,000 campaigns made to fall near the limits. The quality answer is only in TypeScript here. The final reviewer wrote the first sentence and the money rule again from this text alone, and later the quality; what differed then was corrected in the text or in the code.

## Limits

- Both versions kept here have the same author. The independent one is the job of #385.
- The rates depend on invented noise. Nobody knows yet how systems of 50 rules fail.
- The searches (rows 1 and 3, and 4) give examples, not the worst case. 29.6 can be passed.
- The floor of 4 in 5, the 80% and the 10 points are choices. The rates say what they cost, not that they are right.
- Unequal costs between runs, drift and lost runs were not simulated for the money claim (#386).
- The Lean and Z3 files were read here, not run again.

## The case for rejecting the joined rule

It has more endings than today's and most campaigns will still end in "inconclusive" and "no claim". An owner who only wants to know whether to go on could publish the averages, the finished systems and the costs, with R04's test for F × P, and drop the second verdict altogether. It would lose a sentence that will probably be silent anyway. The rule is worth keeping if somebody may later write "cheaper" from the same numbers: then it is better to have signed what "cheaper" needs.

## Properties another person can check

1. `cases.ts`: T01, T02, T03, T06, T07, T09 and T11 no longer give a money claim; T08 accepts 79.99% and 80%, and refuses 80.01%; T04 and T05 no longer deny the gain.
2. By hand: if `C_F ≤ 0.8 C_S` and F finishes at least as many, then `5·C_F·N_S ≤ 4·C_S·N_F`.
3. In `rule.ts`, remove `allF >= allS`: the last block of `cases.ts` starts to count claims dearer than 80%.
4. Rows 1 and 3: `count` in `rule.ts` gives 45 and 58, and 50 and 54.
