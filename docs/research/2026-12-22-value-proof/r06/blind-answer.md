> The answer of the blind reviewer of R06, as written. The reviewer saw only the design, `value-reading.ts` with the format of its input, and the inputs and accepted results of the cases of #382 to #386. The scripts named below were not copied; [`cases.ts`](cases.ts) runs the main examples again.

# Blind review of the reading rule (section 4, `readValue`)

Basis: only the files of the folder. **[ran]** = the real `readValue` printed it. **[sim]** / **[exact]** = my fast copy of the decision
(0 differences from the real `readValue` in 4,000 random campaigns), 20,000 campaigns per cell, fixed seed, error at most 0.35 points.
**[read]** = only read. Notation: `[a,b,c,d,e]` = five runs, repeated in both projects unless said; costs relative to S = 1.
Scripts and full output: `cases`, `examples`, `extra`, `search`, `rates`, `myrule` (`.ts` and `.txt`), helper `lib.ts`.

**Verdict: do not sign as it is.** The duels ignore how much a run loses, and the cost ignores whether anything was delivered. Together they
print "worth it" for a team that averages 20 points less, and the words "by less than 10 points" are false on inputs already in cases.md.

## 1. What it lets through that a buyer would call false or misleading

| # | Input | Exact sentence after the preamble [ran] | Why it misleads |
|---|---|---|---|
| a | F [0,70,70,70,70], S 70, cost 0.7 (T01) | "worth it. F averages 56.00% and S 70.00%; F won 20 of 50 duels." | 14 points worse; 2 dead systems in 10 |
| b | F [0,64,64,64,64], S 70, 0.7 (T06) | "not worth it, but cheaper, and less than 10 points worse. F averages 51.20% and S 70.00%; F won 0 of 50 duels." | it is 18.8 worse, in the same line |
| c | F 0, S 0, 0.7 (T03) | "worth it. F averages 0.00% and S 0.00%; F won 25 of 50 duels." | equal total failure is sold; F "won 25" with no win |
| d | F 91, S [90,90,90,100,100], 0.7 | "worth it. F averages 91.00% and S 94.00%; F won 30 of 50 duels." | F finishes 0 systems of 10, S finishes 4: no finite cost per finished system |
| e | F [92,92,100,100,100], S 100, 0.7 (T02) | "worth it. F averages 96.80% and S 100.00%; F won 15 of 50 duels." | US$ 7/6 against 10/10: each finished system is 16.67% dearer |
| f | F [0,48,48,48,48], P 40 (T04) | "does not help: it helps, but by less than 10 points. F averages 38.40% and P 40.00%; F won 40 of 50 duels." | "helps" with a lower average |
| g | F [40,40,40,40,100], P 40 (T05) | "does not help: no gain of 10 points or more. F averages 52.00% and P 40.00%; F won 30 of 50 duels." | the line itself shows +12 |
| h | F 80 and 60 by project, P 60 and 60 | "helps. F averages 70.00% and P 60.00%; F won 37.5 of 50 duels." | zero gain in one project; ties supply the missing 12.5 duels; no per-project number is printed |
| i | F 80, S 70, cost 9 | "better than Sonnet alone, at 900% of its cost. F averages 80.00% and S 70.00%; F won 50 of 50 duels." | the question was "is it worth it?" |
| j | F 20, P 10 | "helps. F averages 20.00% and P 10.00%; F won 50 of 50 duels." | no usable product on either side |
| k | F = S = 100; F costs 0.30 in alpha, 1.25 in beta | "worth it. F averages 100.00% and S 100.00%; F won 25 of 50 duels." | one project hides a 25% dearer one |

- Extremes found by hill climbing (found, not proved maximal) [ran]: "worth it" with a mean loss of 23.6 (68.80% against 92.40%); "worth it" with
  one project 45.6 points worse; "no gain of 10 points or more" with 28.10% against 4.00%; "it helps, but by less than 10" with 4.50% against 23.20%.
- What the sentence hides: "worth it" and "not worth it" never print the cost. "Inconclusive" never says which of its reasons applied (the code knows,
  in `detail`). The first sentence never says what F cost against P: "helps" is identical at 10 times P's cost [ran].
- "Won" counts half of each tie. Two identical teams "won 25 of 50".

## 2. Conditions never true, or always true

- **Order-dependent, by arithmetic:** once "P wins 37" holds, "P wins 37 with the head start" is always true, so harms needs no head start test, and its average
  test is the only thing that can send it on to "no gain". In the second sentence, "better" and "S wins 37" exclude each other, so their order does not matter.
- **"does not win 37" in second rule 4** matters only for F winning 37 without a 10-point mean (or with a project below): F 79, S 70, cost 1 → "not shown" [ran].
- **"Its average is above F's" in harms** rarely binds: false in 4,315 of 216,618 random campaigns with 37 wins for P, all needing outliers [sim].
- **"Not below P in either project"** bound in 5,341 of 172,592 campaigns that passed 37 wins and +10. It does not stop a zero gain (row h).
- **"The two counts disagree"** needs one or two very high runs. In ordinary noise (swings 6 to 18, gains −10 to 20) it never occurred in 420,000 campaigns [sim].
- **Ceiling of 85%:** the pilot targets P at 40 to 70, so it is nearly dead for P (at most 0.1%). For S, where the ceiling is likely, there is no such rule:
  with S above 90 in both projects "better" is impossible and only cost decides.
- **"Worth it" with any F session cut by time** is impossible, however cheap: F = S = 90, F at 30%, one F session cut → "not shown" [ran]. F has many sessions with
  10-minute limits, S few with 60 [read], so this condition falls mostly on F.

## 3. Contradictions

**Inside the design, or design and its own words**
- Rule 3 of the second sentence says "wins 37 with a 10-point head start, *so it is not 10 points worse*". False: rows a and b.
- "By less than 10 points" is a statement about size, but the rule tests order only. Observed: −1.6 (row f), and +22.6 in the search.
- The disagreement check exists only against P. The same numbers, F [28,28,28,28,100] against 20, give "inconclusive" against P and
  "better than Sonnet alone, at 120% of its cost. F averages 42.40% and S 20.00%; F won 50 of 50 duels." against S [ran].
- Section 7 expects F to cost about the same as S (3.1 each). Then a cent decides: F = S = 90 at 0.999 → "not shown"; at 1 → "not worth it" [ran].
- "Not worth it" is also the answer to missing evidence. At equal cost and a true gain of 10 it is printed in 52.6% of campaigns (swing 12) [sim].

**Design/code against cases.md** (rows run through `readValue`)

| Row | Result | Row | Result |
|---|---|---|---|
| T01 | fails: "worth it" (the averages do show 14) | T07 | no percentage printed, but both costs zero → "worth it"; only S zero → "not worth it" |
| T02 | verdict "worth it"; 7/6 and +16.67% are not printed | T08 | agrees: 79.99 and 80 "worth it", 80.01 "not shown" |
| T03 | fails: "worth it"; no undefined ratio exists | T09 | fails: "worth it. F averages 95.00% and S 100.00%; F won 22.5 of 50 duels." |
| T04 | the gain shows as averages; no difference between projects | T10 | missing run agrees; partial S cost fails: still "worth it" |
| T05 | fails: denies the gain | T11 | fails: "worth it" at 98.40% each; the code has no floor |
| T06 | fails: writes a loss "less than 10" | T12 | 10 finals exist (`everyRuleRight`); the 8 two-stage successes do not |

- T13 **cannot be expressed**: rules are only ids and booleans. A kept rule and a changed rule with the same id both count in
  `obeyedAfterBuildBrokenAtEnd`, which returned 2 instead of 1 regression + 1 changed requirement [ran].
- T10 "a partial cost blocks the claim" contradicts the design, which uses it "if the missing part cannot change the answer".
- B06 asks for rates against S; the design publishes a table only against P [read].

**Inside cases.md**
- T04 asks for "the difference between projects", but the table's default repeats the same runs in both, so the difference is zero. If it means one input per project:
  "does not help: it helps, but by less than 10 points. F averages 40.40% and P 30.00%; F won 45 of 50 duels." The observed gain is +10.4 [ran].
- cases.md thinks in *finished systems* (T02, T11, T12). The design targets P at 40 to 70% of about 50 rules, where finished systems will be about zero
  for P and probably F. Then the cost per finished system is T03 every time. One of the two must move: the difficulty, or what "finished" means.
- T11 requires a floor that refuses 3 of 5. T02 is also 3 of 5 (in both projects) but only asks for numbers: state that it is refused too.
- T09 blocks a project loss of *exactly* 10 while 80% of cost and +10 of gain are accepted at the limit. A 4-of-5 floor alone would not block T09.

## 4. Reachability

No outcome is logically unreachable: 1,000,000 random campaigns hit all 7 first and 5 second outcomes that need no missing run or cut session, and I ran those too.

| Verdict | Easiest witness [ran] | Practical chance |
|---|---|---|
| helps | F 80, P 60 | normal |
| harms | F 20, P 60 | normal; also with a loss of only 0.1 (46.90% against 47.00%, 13 duels) |
| no gain | F 84, P 84 | normal |
| helps by less | F 28, P 20 | **needs a swing near 6**: at most 9.7% there (true gain 5), 0.0% at swing 12 and 18 |
| counts disagree | F [28,28,28,28,100], P 20 | 0 in ordinary noise |
| no room | F 86, P 86 | at most 0.1% if the pilot meets its target |
| no rule applies | F [0,64,64,64,64], P 50 | the usual one: 49 to 68% at swing 12 for gains 0 to 10 |
| better | F 80, S 70, any cost | normal; impossible if S averages above 90 |
| worth it | F = S = 90, cost 0.8 | **zero at the design's own cost estimate (F = S)**; needs F 20% cheaper and no cut F session |
| but cheaper | F 91, S 100, cost 0.7 | 9.7% at swing 6 and a true loss of 5; 0.0% at swing 12 and 18 |
| not worth it | F = S = 90, cost 1 | 96% of campaigns when the teams are equal and cost the same |
| not shown | F = S = 90, cost 0.81 | normal |

At equal cost the second sentence is in practice "better" or "not worth it", decided by the price list rather than the product.

## 5. Where failure is rewarded

1. **Dying early is cheap** [ran]. F = S = 100, cost 0.85 → "not shown". Now one F run per project dies at once (score 0, cost 0.2; the mean cost falls to 0.72) →
   "worth it. F averages 80.00% and S 100.00%; F won 20 of 50 duels." Two dead systems *bought* the verdict.
2. **F improves, sentence gets worse** [ran]. F 28, P 20 → "does not help: it helps, but by less than 10 points". Raise one run to 100 →
   "inconclusive. F averages 35.20% and P 20.00%; F won 50 of 50 duels."
3. **P improves, F's sentence softens** [ran]. F [80,80,80,90,90], P 85 → "does not help: no gain of 10 points or more". P's alpha rises to 86 → "inconclusive".
4. **S fails to finish on time, F gains** [ran]. F = S = 90, F at 200% → "not worth it". One S session cut by time → "not shown".
5. **A missing run erases harm** [ran]. F 20, P 60 → "it harms". One F run missing → "inconclusive. Some runs are missing." Replacement causes and the budget stop need care.
6. **Two confirmed cheats cost nothing** [ran]. F = S = 90, 0.7, two F runs zeroed by findings → still "worth it. F averages 72.00% and S 90.00%; F won 20 of 50 duels."

Search over 1,000,000 single-run changes with fixed costs: the first sentence has 5 kinds of violation (F improving: from "helps by less" to either inconclusive;
P improving: from inconclusive to "helps by less", from "no gain" to "no room"). "Helps" is never lost by improving F.
The second sentence had none at fixed cost. Its violations come only through cost, cut sessions and missing runs (1, 4, 5).
This ranks "helps by less" above "inconclusive"; with the opposite ranking the same pairs violate in the other direction.

## Error rates really promised

- **4.5% is right, for one thing** [exact]: 37 wins for one *named* side, any order equally likely in each project, projects independent: 4.47% (36: 6.12%).
  Ties: the worst of all 262,144 tie patterns gives 4.93%, so ties do not break it. Either side reaching 37 by luck: **8.94%**.
- **It is not the rate of the verdicts.** "Helps" between equal teams is lower: 0.0, 2.1 and 3.5% at swings 6, 12, 18. Harms: 3.7 to 4.0%. Either sentence favouring F
  ("helps" or "better") with three equal teams, swing 12: 4.0%. They share F's runs, so they are not two independent confirmations [sim].
- **It assumes equal distributions, not equal averages** [exact]. F 70 with chance 0.85, else 0; P always 59.5; true means equal: "helps" 19.7%.
  F 100 with chance 0.88, P always 88: 27.9%. F 48 with chance 0.8, else 0; P always 38.4: "it helps, but by less than 10" 67.8%.
- **Head start sentences** have at most about 4.5% error only if F is S shifted by 10 points or more: 3.8% "worth it" at a true −10, swing 12 [sim]. With collapses it fails:
  F 70 with chance 0.8, else 0, against S 70 (**truly 14 worse**) is called "worth it" in **67.8%** of campaigns [exact].
- **Low power is reported as a verdict or silence.** Equal teams at cost 0.7: "worth it" 92.8, 45.3, 23.6% at swings 6, 12, 18 [sim].
- **Order of the runs.** The reading ignores it; permuting F's runs changes nothing [ran]. A shock common to a block, or a drift, makes the count cautious: 37 wins fall from
  3.9% to about 0.5% per side, and power falls too, because blocks are designed but not used. A fault shared by the five runs of one arm in a project (same warm cache,
  same prompt quirk) breaks it: with own swing 8, a shared swing of 4 gives 9.6% per side, and 8 gives 17% [sim].
- **Two projects.** The 4.5% speaks of these two projects only. A true gain of +30 in one and 0 in the other is called "helps" in 49.5% of campaigns (swing 6) [sim].
- The design's table reproduces within about one point, including the fall to about 50% with collapses. I did not check its 81% and 65% for 6 and 4 runs; it does not state their
  thresholds, and no count gives exactly 4.5% there (6 runs: 51 of 72 is 5.06%, 52 is 3.95%) [exact].

## The rule I would sign

1. Always print, per project and in total: both averages and their difference, runs finished of 5, cost, cost per finished system, the reason for the verdict; wins and ties apart.
2. "Finished" = obeys every rule at the end, or the bar the owner signs **before the pilot**. If either team finishes none, there is no economy claim.
3. **Helps:** 37 duels, mean gain ≥ 10, gain ≥ 5 in *each* project, and P with the head start does not win 37 (else "inconclusive: a few runs carry it").
4. **Harms:** P wins 37 and has the higher average.
5. **Small gain seen:** F wins 37, P wins 37 with the head start, observed gain above 0 and below 10 in each project.
6. **No gain of 10 seen:** as 5 without F's 37 duels, and observed gain below 10 in total and in each project. Otherwise inconclusive, with the reason.
7. **Worse product** (against S): S wins 37 and has the higher average. No "but cheaper" words, only the two numbers.
8. **No economy claim** if a run is missing, any cost is partial, or a total cost is zero.
9. **Better:** rule 3 against S; the title says "and no dearer" or "but dearer by X%", per finished system.
10. **Worth it:** cost per finished system ≤ 80% of S, 37 duels with the head start, loss below 5 in each project, F finishes ≥ 4 of 5 and no fewer than S in each project.
11. **No saving:** cost per finished system the same or more. Otherwise not shown.
12. Publish the rates of every verdict, with collapses and unequal swings, not only the 4.5%.

I ran it on the cases (`myrule.txt`): T01, T03, T06, T07, T09, T10 and T11 are no longer "worth it"; T02 is "no saving"; T08 is exact; T04 and T05 no longer deny or invent a gain.
"Helps" loses 2 to 3 points of power at swing 12 for equal gains, and a +30/0 split falls from 49.5% to 9.4% (swing 6).

**What mine still lets through**
- One bad delivery: F with one run at 60 is "worth it" if it finishes 9 of 10 and S fails as often. The floor counts failures, not their depth.
- Noise: if F really finishes 80% and S 100%, "worth it" still appears in 10.7% of campaigns at cost 0.7 (design 97.0%). In exchange, two equal teams at 90% get it only 52.4%.
- The equal-average, unequal-spread false "helps" (19.7% above): five runs cannot see a 15% collapse rate. Only more runs help.
- Item 2 has teeth only if some systems finish. At the pilot's target nobody does, and mine then says "no economy claim" every time.
- An expensive run that dies cheaply can still lower the cost per finished system, one project can still be dearer than the other (printed, not blocked), "helps" ignores cost and
  absolute quality (j), and improving one F run can still turn "small gain" into "inconclusive".
- The 5, the 4 of 5 and the 80% are my choices, not calculations.
