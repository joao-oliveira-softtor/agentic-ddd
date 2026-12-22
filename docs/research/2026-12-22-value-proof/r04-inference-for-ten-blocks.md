# R04: which inference is valid for F against P (#378)

Status: research note, 2026-12-22. It changes no rule: every proposal waits for the owner. Read at commit `cb765da`.
Each claim is marked **[evidence]** (counted, simulated, or read in the source), **[hypothesis]** or **[preference]**.

## Question

F (the framework) and P (a plain plan) each build two projects, five times each. F × P decides whether the framework helps. What can those 20 scores prove, and does the answer depend on the order in which the runs happen?

## Answer

1. **Order.** The rotation of the design draws nothing at random, so no test is exact *by design* under it. A draw costs nothing if it is made before the campaign, and it buys the guarantee.
2. **Reading.** With an independent draw per block, keep the duels, but replace "37 of 50" by "at most 51 of the 1,024 swaps of F and P give F as many duels". Each test is then wrong at most 5% of the time, whatever the service does over time. Two things can still break that: a run that changes the next one, and runs of one team being lost and repeated more often than the other's. The price is about 1.5 points of power if nothing drifts; with drift, power goes up.

## Sources

Accessed 2026-12-22.

- [The design](../../superpowers/specs/2026-12-22-value-measurement-design.md), sections 4 and 6; `VALUE_READING`, `versus`, `firstAnswer` and `duelHalves` in `scripts/evals/value-reading.ts`; the test "37 is the fewest duels of 50" in `test/evals-value-reading.test.ts`; all at `cb765da`. [Owner decision](https://github.com/joao-oliveira-softtor/agentic-ddd/issues/359#issuecomment-7953147998).
- [SciPy 1.18.0 manual, `permutation_test`](https://docs.scipy.org/doc/scipy/reference/generated/scipy.stats.permutation_test.html): in the paired type, observations stay paired and only change sample; the test is exact when all 2ⁿ are counted.
- Berger et al., [A roadmap to using randomization in clinical trials](https://pmc.ncbi.nlm.nih.gov/articles/PMC8366748/) (2021): a randomization test keeps its error rate if its null distribution is "fully specified by the randomization procedure"; in its examples it keeps 5% under a time trend for every design.
- Zhao and Ding, [arXiv 2010.14555v3](https://arxiv.org/abs/2010.14555v3) (abstract): the test is exact under the strong null, "no treatment effect on any units whatsoever".
- Caughey, Dafoe, Li and Miratrix, [arXiv 2101.09195v2](https://arxiv.org/abs/2101.09195v2), Theorem 1(a): the same p is valid when the effects are "all non-positive", not only zero, if a higher score of the treated never lowers the count and a higher score of the others never raises it. The duels do both. The text extends it to blocks.
- Proschan and Dodd, [Re-randomization tests in clinical trials](https://doi.org/10.1002/sim.8093) (2019), abstract only: valid in a wide range of settings, with simple examples of limits.
- Hart, [Mann-Whitney test is not just a test of medians: differences in spread can be important](https://www.bmj.com/content/323/7309/391) (BMJ, 2001). Read in the [PMC copy](https://pmc.ncbi.nlm.nih.gov/articles/PMC1120984/). The duels are the count of that test, which looks at "both location and shape": F can win duels because its scores have another spread, not only because they are higher.
- drand, [specification](https://docs.drand.love/docs/specification/) and the public chain `quicknet` (`52db9ba7…e971`): a public random number every 3 seconds, which nobody can choose.

The `FV-NN` items that the issues mention are in a backlog outside this repository. They were not read.

## Premises

- **Fixed by the owner:** P decides; two projects; five runs per arm. This note only says what that costs.
- **The order in the design [evidence]:** "A block has the four arms on one project; projects alternate and the order inside the block rotates". So each block has one F and one P of the same project, and there are 10 blocks. The text gives neither the first line of the rotation nor its step.
- **Unit:** a *place*, one of the 40 positions in the sequence. The test asks what the same place would have scored with the other team.
- **Scores:** 50 rules, so steps of 2 points. The simulations assume P at 60 and normal noise. The real swing is unknown until the pilot. **[hypothesis]**

### What the 37 rests on

If all orders of the ten runs of a project are equally likely, 2,840 of 63,504 (4.472%) give 37 duels or more **[evidence, counted]**. That is a statement about *interchangeable runs*, not about how this campaign is ordered: inside a block F and P are always one and one, so most of the 63,504 orders could never happen.

**The 50 duels are not 50 samples [evidence].** Each run is in five duels: one excellent F run wins five at once. The count has a standard deviation of 6.77 duels; 50 independent fair duels would have 3.54, and 37 or more would then happen in 0.047% of cases, not 4.5%. There are 20 scores, in 10 pairs.

## Alternatives

**Orders.** *Rotation*: the design; when a first line is needed, F P S H with a step of one. *Independent draw*: each block draws one of the 24 orders of the four teams. *Balanced draw*: F runs before P in exactly 5 of the 10 blocks, 2 or 3 in each project; 200 equally likely possibilities for F and P.

**Readings**, all one-sided (F better than P), at 5%:

| | 37 duels (today) | Swaps in blocks | Orders by project |
| --- | --- | --- | --- |
| Counts | duels, a tie is half | the 2¹⁰ = 1,024 ways to swap F and P inside the blocks (200 if balanced) | the 252² = 63,504 ways to name five of ten runs |
| Statistic | duels | duels, or the average gain | average gain |
| Null | the runs of a project are interchangeable | in every place F scores what P would have scored, or less | as today |
| Smallest p | fixed cut | 1/1,024 = 0.098% (balanced: 1/200 = 0.5%) | 1/63,504 = 0.0016% |
| Largest usable p | 2,840/63,504 | 51/1,024 = 4.98% (balanced: 10/200 = 5%) | 3,175/63,504 = 5.0% |
| Ties | change the null; the cut ignores it | counted exactly; a swap that equals the result counts against F | counted exactly |

**Guarantee of each pair** (largest false positive when the teams are equal in every place, for *any* scores of the places) **[evidence, counted, except where said]**:

| | Rotation | Independent draw | Balanced draw |
| --- | --- | --- | --- |
| 37 duels | none | 11.72% without ties (120 of 1,024); at least 14.45% with ties | 24.00% without ties (48 of 200) |
| 1,024 swaps | none | **4.98%** | at least 11.0%: wrong set |
| 200 swaps | none | does not apply | **5.00%** |
| 63,504 orders | none | not guaranteed | not guaranteed |

The bounds hold given which two places of each block F and P got. The "at least" were found by search. Today's whole rule for "helps", with its margin, still reaches 10.55% (independent) and 24% (balanced) on such scores. These are worst cases, not forecasts.

"None" means: the places are fixed, so a service that happens to be worse in P's places gives a false positive every time. Under the rotation the 1,024 swaps need an extra hypothesis: when the framework does nothing, the pair (F, P) of each block has the same distribution as (P, F), and the blocks are independent. (Differences that are only symmetric around zero are not enough for the duels: one such case gives 7.7% of error, part 9 of `exact.py`.) That may be true. The design cannot show it.

## Counterexample

With the line F P S H, step one and alternating projects, **project A always runs F first** (5 of 5) and project B 2 of 5; P runs right after F in 7 of the 10 blocks **[evidence, counted]**. Of the 24 possible first lines, 16 give one project a fixed order of F and P. This rotation repeats every 16 runs, about 5 h 20 at the design's 80 minutes per block. A service with a cycle of that length (a daily or five-hour rhythm is a **hypothesis**, not measured) moves the errors:

| False "helps", teams equal, swing 12 | rotation, 37 duels | rotation, 1,024 swaps | independent draw, 37 | independent draw, 1,024 swaps |
| --- | --- | --- | --- | --- |
| nothing else going on | 2.4% | 2.3% | 2.5% | 2.4% |
| wave of ±10 points, as long as the rotation, at its worst phase | **10.3%** | **11.8%** | 1.9% | 2.3% |
| 10 points less in the places the rotation gives to P (worst case) | **42.7%** | **41.4%** | 2.8% | 2.5% |

## Offline experiment

Scripts in [`r04/`](r04/); they are not in CI nor in the package. Python 3.12.3, NumPy 2.3.5, SciPy 1.16.3 (only `check.py`), in a private environment outside the repository (about 200 MB).

```
uv venv <dir> --python 3.12 && uv pip install --python <dir>/bin/python numpy==2.3.5 scipy==1.16.3
python exact.py                      # every count of this note, no simulation except where it says search
python simulate.py 1 50000           # the table of #386
python simulate.py <2 to 10> 20000   # the other tables
python check.py campaigns.json && bun check-reader.ts campaigns.json
python draw.py <seed>
```

Seeds: `default_rng([378, part, cell])`. The standard error is at most 0.22 points in part 1 and 0.35 in the others (0.15 near 5%). The outputs are in [`r04/output/`](r04/output/). Checks that passed: the p-values equal SciPy's, or a plain loop's, on 42 campaigns; the Python version of today's rule equals `readValue` on 3,002 campaigns.

## Result

### The numbers of the issues

- **#378:** 2,840 of 63,504: **matches**. The 1,024 swaps: **match**, and only under the independent draw.
- **#386, F × P:** the 27 percentages were simulated again with another generator order: **all match** (largest distance 2.4 standard errors, in 27). One *explanation* does not hold. The issue says that the fall from 49.81% to 37.16% with collapses "quantifies the cost of demanding reliability". Most of the fall comes from the *count*, not from that demand. Counting the average in place of the duels goes from 49.4% to 37.3%; asking F for no more collapses than P then takes only 0.5 points more. With the swaps counted in duels, "helps" is 48.5%, and 44.6% with that demand.
- **The design:** 4.5% and 6.1% match, and so does every "helps" of its table, and "does not help" where it was simulated again (gain 0 with swing 12, and gain 10). The rates for 4 and 6 runs were not simulated again.

### Power and false positives

Percent of campaigns that end in "helps": the evidence of each reading, plus the design's two conditions (observed gain of 10 or more; F not below P in either project). Independent draw, 20,000 campaigns per cell **[evidence, simulated]**.

| True gain, swing | 37 duels (today) | swaps, duels | swaps, average | 63,504, average | conditions alone |
| --- | --- | --- | --- | --- | --- |
| 0, 12 | 2.2 | 2.1 | 2.5 | 2.7 | 3.1 |
| 5, 12 | 14.1 | 13.4 | 14.6 | 16.2 | 17.9 |
| 10, 6 | 51.7 | 51.7 | 51.7 | 51.7 | 51.7 |
| 10, 12 | 42.2 | 40.7 | 44.0 | 47.2 | 49.8 |
| 10, 18 | 26.3 | 26.2 | 28.7 | 30.7 | 46.0 |
| 15, 12 | 75.4 | 73.9 | 77.5 | 80.1 | 82.1 |
| 20, 12 | 93.9 | 93.1 | 94.7 | 95.9 | 96.5 |
| 15, 12, 1 run in 10 falls to zero | 49.8 | 48.9 | 37.4 | 38.1 | 58.2 |
| 10, 12, half of the noise shared in the block | 42.3 | 48.4 | 50.2 | 46.4 | 50.5 |
| +25 and −5, 12 | 18.8 | 16.6 | 20.8 | 22.5 | 23.4 |
| +20 and 0, 12 | 30.2 | 28.2 | 32.8 | 35.8 | 37.8 |

- **The margin costs more than the test.** With a true gain of 10, no reading passes 52%: half of the time the observed gain is below 10. The choice of the test moves "helps" by a few points only.
- **"Helps" does not prove 10 points.** With a swing of 12, a true gain of 5 passes in 13% to 16% of campaigns. The p is about "no gain at all"; the 10 points are an *observed* gain.
- **Duels or average?** The average gains 3 points of power when nobody collapses and loses 11 when 1 run in 10 does. The duels resist one disaster.
- **Ties**, in these simulations, only make the readings stricter: with a swing of 1 point the evidence alone errs in 1.3% to 1.9%.
- **The 5% is not about equal averages.** The null is "F never does better in any place". When only the averages are equal, the p can be small for a good reason: suppose F scores 66.7 in 9 runs of 10 and falls to zero in the other, so both teams average 60. The evidence then comes out in 14% of campaigns with a swing of 12, and in 43% with 6; counting the average it is 10% and 25%. The conditions on the observed gain bring the wrong "helps" down to 8% and 4%. So the p is never published without the averages and the number of collapses. A difference in swing alone (18 against 6) stays compatible with 5%.
- **Opposite gains.** A gain in only one project can give p = 3.1% (32 of 1,024). The condition "not below P in either project" uses the observed averages: with a real loss of 5 in one project, "helps" still comes out in 17% to 23%.

### Order, drift and place

False "helps" with equal teams, and "helps" with a true gain of 15, both with a swing of 12, in percent **[evidence, simulated]**. "Today" is the rotation with 37 duels; "proposed" is the independent draw with the swaps in duels.

| What the service does | today, gain 0 | proposed, gain 0 | today, gain 15 | proposed, gain 15 |
| --- | --- | --- | --- | --- |
| nothing | 2.4 | 2.4 | 75.3 | 73.7 |
| loses 20 points little by little | 1.7 | 2.1 | 68.5 | 72.7 |
| drops 20 points at a random moment | 1.4 | 2.3 | 62.9 | 71.0 |
| first place of a block: +10 | 1.7 | 2.7 | 69.1 | 68.6 |
| each place of a block: −5 | 1.0 | 3.0 | 60.6 | 65.9 |
| wave in step with the rotation | 10.3 | 2.3 | 90.0 | 70.0 |
| the run right after F loses 10 | 21.9 | 6.2 | 96.6 | 83.0 |

With drift the swaps recover power, because they compare each F with the P of its own block. Today's rule mixes blocks from different hours. In fairness to the rotation: against slow or fixed changes it does not err more than the draw.

### Independent or balanced draw

The balanced draw helps in one case only: when the place inside the block matters a lot (−5 each), power goes from 65.9% to 69.8%. With nothing going on it loses 1.5 points (73.7% to 72.2%), because 200 possibilities make a coarser scale. It also needs its own set of swaps, another one for F × S, and gives errors up to 11% or more if somebody uses the 1,024 by mistake. **[preference]** Take the independent draw. Its known defect: F runs first in 8 or more blocks, or in 2 or fewer, in 10.9% of the draws. That costs power, not validity.

## Limits

- **What two projects allow.** The p says that the label "framework" mattered in *these* runs, on *these* two projects, with these models, this version and this week. If the runs behave like independent repetitions, it extends to new runs of the same two projects **[hypothesis]**.
- **What they do not allow.** Nothing statistical about other projects. With the project as the unit there are 2² = 4 equal chances: the smallest p is 25%. At least 5 projects would be needed to reach 5% (1/32). Fifty rules, or 50 duels, do not replace projects.
- **Nor "in both projects".** A claim about each project needs p ≤ 5% twice. With a true gain of 15 and a swing of 12, that happens in 10% of campaigns with the swaps (F must win all ten blocks) and in 28% with the 252 orders of each project. So the text must say "in the two projects together".
- **A rejection means "F did better than P would have in at least one place"**, not in all. With the head start it means "in at least one place the gain was less than 10". It says that the *average* gain is below 10 only if the gain is the same in every run.
- **One run that changes the next breaks every order.** If the run right after F loses 10 points because of F, today's rule says "helps" wrongly in 21.9% of campaigns and the proposed one in 6.2% (its evidence alone: 9.8%). The draw reduces this error and does not remove it. The closed area isolates files, not the limits of the subscription. F and P also last different times, so swapping them moves the clock of the runs after them; the test treats a place as a position, not as an hour.
- **Unequal losses break the 5%.** Only a run that is lost and repeated gets a second chance. In a simulation with equal teams, 3 runs in 10 fall in a bad moment (−25 points), and a run lost there is repeated at a normal one. If that saves 60% of the bad runs of F and 20% of those of P, "helps" is wrong in 7.5% of campaigns, against 3.8% when both save 20%. F has more sessions, so it could meet more outages **[hypothesis]**.
- **The readers' findings.** A finding zeroes a run after the campaign, and the reader can recognise F. The test covers the judge's scores; it covers the findings only if the readers treat both teams alike. The count without findings is already published next to it.
- **The price of five runs.** To say "helps" 8 times in 10, the proposed reading needs a true gain of about 12 points with a swing of 6, 16 with 12, and 24 with 18. These numbers depend on the assumed noise.
- The 5% is for each test alone. F × S and F × H can use the same swaps under the independent draw; they stay secondary, with no error rate promised for the set.
- No model was called. No sealed file was opened.

## Recommendation

**[preference, on the evidence above]** Draw the order, independently in each block, and read the duels with the 1,024 swaps. This is the rule, ready for task 7:

**A. The draw**

1. The signed pre-registration (task 10) carries this section, `draw.py` with its SHA-256, the test vector below, the names of projects A and B, and the number of one future round of drand `quicknet`. The round must come out at least one hour after the signed text is on `main`. If the text arrives later than that, the draw is void before it is used: a new round is signed. Round *r* comes out at `1692803367 + 3 × (r − 1)` seconds of Unix time.
2. Nobody chooses the seed. After that moment the operator reads the field `randomness` of that round: 64 lower-case hexadecimal digits. Anyone can read it again. If drand does not answer, the campaign waits; another round is not used.
3. Block *b*, from 1 to 10, is project A when odd and B when even. Its order is number `SHA-256("<seed>:<b>") mod 24` (from zero) of the 24 orders of `F`, `H`, `P`, `S` in alphabetical order.
4. The ten lines and the seed are committed before the first run. The *k*-th run of a team in project A is the one of block 2*k* − 1, and in project B the one of block 2*k*. The record of each run carries its block, and the reading refuses a record where the two disagree. The driver reads that file and never draws. An order is never drawn again, however uneven it looks.
5. Test vector: with the `randomness` of round 1000, `fe290beca10872ef2fb164d2aa4442de4566183ec51c56ff3cd603d930e54fdd`, the ten blocks are SPHF, PHFS, PSFH, PHSF, FSHP, PFSH, PFSH, PSHF, FPSH, HSFP.

**B. A lost run**

1. Only a cause of the closed list of section 6 makes a run lost. The harness decides, before any score exists.
2. The run starts again once, in the same place: before the next run of the order starts. If the service is out, the campaign waits. No run is skipped, moved to the end or swapped.
3. If the second attempt is lost too, the run is missing. If it is of F or P, F × P is already "inconclusive", as today: the campaign stops and asks the owner whether the rest is worth its cost. If it is of S or H, the campaign goes on, and without a run of S the second sentence is "not shown", as today.
4. "More than 2 in one arm: stop and ask" stays. The question is asked between two runs and answered with the scores still closed. If the campaign goes on, it goes on in the same order.
5. Lost and repeated runs are always published by team. If F and P differ by more than 1, the first sentence says that the 5% may not hold. (The 1 is a **preference**, to be signed.) Without that warning the 5% is still not guaranteed: ten runs per team show only large differences.
6. Every signed campaign is published, finished or not. A new one needs a new signature and a new round, and does not replace the first: with two attempts the chance of a false win rises to about 9.7%.

**C. The reading**

1. For each of the 1,024 ways to swap or not the scores of F and P inside each block, count the duels of F inside each project, in halves (2 for a win, 1 for a tie), and add the two projects.
2. *n* is how many of the 1,024 counts are equal to the real one or higher. The real one is among them. **F wins if n ≤ 51.** p = n / 1,024 is published.
3. In the first sentence, every "wins at least 37 of the 50" becomes this test: F against P; P against F; and P with the head start of 10 points against F. **For the head start, add 10 points to the real scores of P first, and only then swap.** Swapping first and adding later is another test and gives another answer.
4. The second sentence (F × S) uses the same function today (`versus`). The proposal is to change it in the same way, with the swaps of F and S, so that the two sentences do not use different rules. Where the design gives F the 10 points ("worth it"), they are added to the real scores of F before the swap. F × H publishes the count only.
5. The margin of 10 points, the two projects, the 85% ceiling and the order of the rules stay as they are.
6. The sentence adds: "in these two projects together; if the framework never raised a score, a result this good would come up with a chance of at most p". The p is never published without the two averages and the number of runs at zero of each team.

Outcomes of the whole first sentence, today and proposed, swing 12, in percent **[evidence, simulated]**. "Does not help" barely moves:

| True gain | today: helps / does not help / inconclusive | proposed |
| --- | --- | --- |
| −10 | 0.0 / 94.8 / 5.2 | 0.0 / 94.0 / 6.1 |
| 0 | 2.4 / 48.5 / 49.2 | 2.3 / 48.4 / 49.3 |
| 10 | 42.1 / 3.8 / 54.1 | 40.9 / 4.6 / 54.5 |
| 15 | 75.9 / 0.5 / 23.6 | 74.4 / 0.6 / 25.0 |
| 20 | 93.9 / 0.0 / 6.1 | 93.1 / 0.0 / 6.9 |

For the paper, the same test can also give a range: the constant gains that it does not reject (Corollary 1 of Caughey et al.). It was not built nor simulated here.

If the owner keeps the rotation: publish averages, the ten differences and the duels as **description**; keep "37 of 50" only as a convention, and write next to it "this assumes that the runs of a project are interchangeable; the order was not drawn". Do not print a p-value as exact.

## The case for rejecting this recommendation

- The gain is a guarantee, not a better answer. It is about "never better in any place", which is not what a buyer asks. Under every slow or fixed change simulated, today's rule under the rotation errs in 2.4% or less, no more than the new one. The draw matters only against a cycle in step with the rotation or a run that harms the next, and neither was observed here.
- Without drift it costs about 1.5 points of power, and it brings one more idea to explain. "37 of 50" fits in one line and anyone can check it by hand; "51 of 1,024" needs a program.
- The error that worries most is not covered: two projects made by the same authors. A more exact p can give a false air of precision to a result about two examples.
- Middle way: draw the order and keep the 37. It costs no power, but then the worst case is 11.7% or more, not 5%.

## Pending owner decisions

1. Draw the order (A and B) in place of the rotation? It has to be decided before task 7 is built.
2. Replace "37 of 50" by "n ≤ 51 of 1,024" (C), in F × P and also in F × S? It changes `VALUE_READING.duelsNeeded`, still unsigned.
3. Duels (recommended: they resist a collapse) or average gain (3 points more power without collapses)?
4. The warning when F and P differ by more than 1 lost run (B.5), and stopping to ask when an F or P run is missing for good (B.3)?

## Properties another person can check

1. `exact.py` prints 2,840 of 63,504, and the test in `test/evals-value-reading.test.ts` gives the same 4.47%.
2. With any table of 20 scores by place, the share of the 1,024 draws with n ≤ 51 is at most 51/1,024.
3. n does not change if F and P trade places in the listing of a block, or if the projects trade names.
4. n = 1 when every F run beats every P run of its project; n = 1,024 when all scores are equal.
5. P always 60, F 80 in one project and 60 in the other: n = 32 (p = 3.1%).
6. `draw.py` with the seed of round 1000 gives the ten lines above. Any other implementation must too.
7. The committed order equals the one computed from the public round, and the round is later than the signature.
8. The block written in each record is the one that A.4 gives.
9. No run starts before the previous place is finished or declared missing.
