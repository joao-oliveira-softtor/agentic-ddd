# The table of the reading rule (#381)

**Status: proposed. Nothing here is signed.** Every number is a proposal, and those marked *(proposed, Qn)* follow the recommendation of [ADR-0017](../../../adr/ADR-0017.md) for a question that the owner has not answered. The owner approves the words and the cases below, not the formulas.

This page is the contract. Whoever writes the rule, or checks it, should need nothing else. The cases are also in [`rule-cases.json`](rule-cases.json), and a test fails if the two differ.

The campaign compares teams that build two projects, five times each: **F** (the framework), **P** (a plain plan), **S** (Sonnet alone) and **H** (Haiku alone). The rule answers three questions:

| Question | Compares | Kind of guarantee |
| --- | --- | --- |
| **first**: does the framework help? | F with P | measured; the chance of a wrong "helps" is limited if the order was drawn |
| **quality**: is F better than Sonnet alone? | F with S | the same test; no error rate is promised for the two questions together |
| **money**: is F cheaper than Sonnet alone? | F with S | arithmetic about what these runs did; no error rate is promised |

H gets no answer: only its numbers are shown.

## What the rule receives

- **Runs.** Each has a project, a team, a number from 1 to 5, and the number of its block. A project has exactly five runs of each team, or fewer if some are missing.
- **Blocks.** Run *k* of a team is in block 2*k* − 1 in the first project and in block 2*k* in the second. The first project is project A of the signed pre-registration, which is also the first in the list of rules. So run *k* of F and run *k* of P in the same project are in the same block. Any other block number is refused.
- **Rules in force**, by project: one list after the build and one at the end. A rule in both lists is **kept**. A rule only in the second is new or altered.
- **Scores.** For each run, whether it obeys each rule in force after the build, and at the end.
- **Sessions** of each run: cost in US$, and whether that cost was measured only in part (in the records, `cutByTime`).
- **Share of Sonnet**: each run of F and P also has the share of the final code inside function and method bodies that came from Sonnet, from 0 to 1.
- **Findings**: runs in which the second reader confirmed what the first one found (section 6 of the design).
- **Lost attempts**: what was spent in runs that were lost and started again.

Everything is read twice. In the **official** reading, a run with a confirmed finding obeys no rule at both stages. In the other, findings change nothing. The answers and the counts come out for both; what does not depend on the scores is the same in both, and so are the confirmed findings and the dead runs, which use the scores of the judge.

## Words with an exact meaning

- **Points of a run**: 100 × rules right at the end ÷ rules in force at the end, in its project. Only the end counts here, never the build.
- **Average** of a team in a project: the average of its five runs. **Average of a team**: the average of its two projects.
- **Gain**: the average of F minus the average of the other team. It exists in each project and in the two together. It can be negative.
- **Duel**: one run of F against one run of the other team, in the same project. More points win. There are 25 in each project and 50 in all. In *half duels*, a win is 2, a tie is 1 and a defeat is 0.
- **Swap**: in some of the ten blocks, the points of the two teams change sides. There are 2¹⁰ = 1,024 ways to choose the blocks, and one of them changes nothing.
- **X wins** (against Y): count the half duels of X in the real result, adding both projects. Count them again in each of the 1,024 swaps. X wins if **at most 51** of the 1,024 counts are equal to the real one or higher *(proposed, Q5)*. The real one is always among them.
- **X wins with the head start**: the same, after adding 10 points to **every real score of X, before the swaps**. A score may pass 100.
- **Finished system**: a run with every rule right after the build **and** every rule right at the end *(Q1, answered by the owner on 2026-12-23)*. In the official reading, a run with a confirmed finding is never finished.
- **Cost of a team**: the sum of all the sessions of its ten runs. Each session is rounded to the nearest billionth of a dollar (a half goes up), so the sums are exact; what is rounded is the number written in the record. The cost of lost attempts is not in it. The cost was **measured only in part** if that is so for at least one session of the team: the time limit cut it, or the record of its use is not whole. It is also so if all the sessions of the team in one of the two projects add up to zero, because that project was not measured. Then the real cost is this or more.

All comparisons are exact, with no rounding before a decision. "At most", "at least" and "or more" include the limit; "less than", "more than" and "below" do not.

## The numbers

Each is in one place in the code (`VALUE_READING` in `scripts/evals/value-rule.ts`), so that the owner can change it. One more choice has no number: to be cheaper, F finishes **no fewer** systems than S *(proposed, Q4)*.

| Number | Value | Where it is used | Origin |
| --- | --- | --- | --- |
| swaps that still count as winning | 51 of 1,024 | "wins" | *(proposed, Q5)* 51 ÷ 1,024 is 4.98% |
| margin | 10 points | gain, head start, loss in a project | *(proposed)* design, section 4 |
| ceiling of P | 85% | no room | *(proposed)* design, section 4 |
| cost of F | at most 80% of S | cheaper | *(proposed)* design, section 4 |
| finished systems of F | at least 4 of 5 in each project | cheaper | *(proposed, Q3)* |
| difference of the Sonnet share | more than 15 points | a note | *(proposed)* design, section 4 |
| dead run | 10% of the rules or less at the end | a count | *(proposed)* what the design accepts for an empty system |
| difference of lost attempts | more than 1 | a note | *(proposed)* R04, B.5 |

Three smaller choices of the ADR are here for approval: F must lose less than 10 points in **each** project to be cheaper; a total cost of zero means "not measured"; one session of F with its cost measured only in part stops the money claim.

## The answers

In each question, go from the top and stop at the first line whose condition is true. Exactly one answer comes out. The words are printed exactly as written here, after the question and before the numbers; when a [note](#notes-on-a-size-that-was-seen-but-not-shown) applies, it follows the words.

"Must get" is a case that has to receive the answer; "must not" is a case close to it that has to receive another. "How often" is simulated with invented noise, so it says what is rare, not what will happen: for **first**, the smallest and the largest share of campaigns in the 18 situations of [R06](../../../research/2026-12-22-value-proof/r06/output/rates-1.txt); for **quality** and **money**, in the 8 situations of [`how-often.ts`](how-often.ts).

### first: F against P

In this table the gain is F minus P.

| Order | Answer | Words | Condition | Must get | Must not | How often |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | `inconclusive/missing-run` | inconclusive: some runs are missing | F or P has fewer than ten runs | `fp-missing-f` | `fp-ten` | not simulated |
| 2 | `inconclusive/few-runs` | inconclusive: a few runs carry the gain, and in most duels F is at most 10 points ahead | F wins, the gain is 10 or more, no project has a gain below zero, **and** P wins with the head start | `fp-few` | `fp-spread` | 0 to 0.01% |
| 3 | `helps` | helps | F wins, the gain is 10 or more, and no project has a gain below zero | `fp-ten` | `fp-59` | 0 to 93% |
| 4 | `harms` | harms | P wins and the gain is below zero | `fp-harms-by-1` | `fp-same-average` | 0 to 48% |
| 5 | `inconclusive/projects-disagree` | inconclusive: the projects disagree, because F averages less than P in one of them | the gain is 10 or more, and one project has a gain below zero | `T04` | `fp-level-in-one` | 0 to 44% |
| 6 | `inconclusive/not-enough-for-the-gain` | inconclusive: a gain of 10 points or more was seen, but there is not enough evidence for it | the gain is 10 or more | `T05` | `fp-under-ten` | 0 to 9% |
| 7 | `inconclusive/not-enough-evidence` | inconclusive: not enough evidence that the gain is 10 points or more, or that it is less | P does not win with the head start | `fp-twelve-and-seven` | `fp-eight-twice` | 3 to 62% |
| 8 | `inconclusive/no-room` | inconclusive: P averages more than 85% in a project, which leaves little room for a gain of 10 points | P averages more than 85% in at least one project | `fp-room-86` | `fp-room-85` | 0 to 2% |
| 9 | `small-gain` | a small gain, of less than 10 points on average | F wins and the gain is above zero | `fp-one-more` | `fp-equal` | 0 to 13% |
| 10 | `no-gain` | no gain of 10 points or more on average | anything else | `fp-equal` | `fp-one-more` | 0 to 87% |

The words of line 2 follow from its condition: P can only win with the head start if, counting ties as half, F is less than 10 points ahead in more than half of the duels (a duel with exactly 10 points between them is the tie). So F is at most 10 points ahead in most of them.

**What is supposed:** the judge is right; the order of the runs was drawn *(Q5)*; one run does not change the next; F and P lose runs alike; the readers look for findings in both alike. The reader cannot check these. Then, if F were never better than P in any place of the order, "helps" would come out in at most 5% of campaigns; "helps" or "harms" together, when there is no difference at all, in at most 10%. This is about "never better", not about "equal on average": with equal averages and unequal shapes, R06 found up to 15%. A sentence about a size also needs the average to agree with it *(proposed, Q6)*.

### quality: F against S

In this table the gain is F minus S.

| Order | Answer | Words | Condition | Must get | Must not | How often |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | `inconclusive/missing-run` | inconclusive: some runs are missing | F or S has fewer than ten runs | `fs-missing-s` | `fs-equal` | not simulated |
| 2 | `inconclusive/few-runs` | inconclusive: a few runs carry the gain, and in most duels F is at most 10 points ahead | F wins, the gain is 10 or more, no project has a gain below zero, **and** S wins with the head start | `fs-few` | `fs-ten` | 0%: none in 40,000 |
| 3 | `better` | better, by 10 points or more on average | F wins, the gain is 10 or more, and no project has a gain below zero | `fs-ten` | `fs-59` | 0 to 41% |
| 4 | `inconclusive/projects-disagree` | inconclusive: the projects disagree, because F averages less than S in one of them | F wins and the gain is 10 or more | `fs-disagree` | `fs-few` | 0 to 0.2% |
| 5 | `slightly-better` | better, by less than 10 points on average | F wins and the gain is above zero | `fs-59` | `fs-ten` | 0 to 7% |
| 6 | `worse` | worse | S wins and the gain is below zero | `fs-worse` | `fs-equal` | 0 to 94% |
| 7 | `no-difference-shown` | no difference shown: not enough evidence that F is better or worse | anything else | `fs-equal` | `fs-worse` | 6 to 93% |

**What is supposed:** the same as in the first question. `no-difference-shown` does not say that the teams are equal: in `fs-gain-not-shown` F averages 12 points more, and a note says so.

### Notes on a size that was seen but not shown

An answer about evidence must not be silent about a large difference that the averages show and that was not shown to be more than luck, and least of all when it is a loss of F. So the words get a note. It changes no answer, no condition and no order, and so no "how often".

| Question | Note | Words | Is added when | Must get | Must not |
| --- | --- | --- | --- | --- | --- |
| first | on a loss | ; a loss of 10 points or more was seen, but there is not enough evidence for it | the answer is neither `inconclusive/missing-run` nor `harms`, and the gain is −10 or less | `fp-loss-ten` | `fp-loss-under-ten` |
| quality | on a loss | ; a loss of 10 points or more was seen, but there is not enough evidence for it | the answer is `no-difference-shown`, and the gain is −10 or less | `fs-loss-ten` | `fs-loss-under-ten` |
| quality | on a gain | ; a gain of 10 points or more was seen, but there is not enough evidence for it | the answer is `no-difference-shown`, and the gain is 10 or more | `fs-gain-ten` | `fs-gain-under-ten` |

In **first**, a gain of 10 or more without `helps` has its own answers (lines 2, 5 and 6), so it needs no note. `inconclusive/projects-disagree`, in both questions, gives another reason, and its words do not say that a gain was seen: only the averages do. `no-gain` stays a conclusion against F, and does not become "inconclusive". The note is true wherever it is added: with a gain below zero, `harms` and `worse` come out whenever the other team wins, so it did not win; and with a gain of 10 or more in `no-difference-shown`, F did not win.

### money: F against S

| Order | Answer | Words | Condition | Must get | Must not | How often |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | `no-claim/missing-run` | no claim: some runs are missing | F or S has fewer than ten runs | `fs-missing-s` | `T08-80` | not simulated |
| 2 | `no-claim/cost-not-measured` | no claim: a total cost of zero means that it was not measured | the cost of F is zero, or the cost of S is zero | `T07-s-zero` | `fs-one-cent` | not simulated |
| 3 | `no-saving` | no saving: F costs the same as S or more, and finished no more systems | the cost of S was measured whole, F costs the same as S or more, and F finished no more systems than S | `fs-same-price` | `fs-one-cent-less` | 0 to 61%; 0 when F costs less |
| 4 | `nothing-finished` | nothing finished to compare | F and S finished no system | `T03` | `fs-only-f` | 0 to 100% |
| 5 | `only-F-finished` | only F finished systems | S finished no system | `fs-only-f` | `fs-one-each` | 0 to 25% |
| 6 | `only-S-finished` | only S finished systems | F finished no system | `fs-only-s` | `fs-one-each` | 0 to 25% |
| 7 | `no-claim/cost-in-part` | no claim: the cost of a session of F was measured only in part, so F may have cost more | the cost of F was measured only in part | `T10-f-cut` | `T10-s-cut` | not simulated |
| 8 | `cheaper` | cheaper per finished system | none of the four conditions below is true | `T08-80` | `T08-80.01` | 0%: none in 40,000 |
| 9 | `no-claim:` and the conditions | no claim: and the words of each condition that is true, in this order, with `; ` between them | at least one of the four conditions below is true | see below | see below | 0 to 88% |

The four conditions of the last two lines:

| Condition | Words | Is true when | Must get | Must not |
| --- | --- | --- | --- | --- |
| `cost-above` | the measured cost of F is more than 80% of the measured cost of S | 5 × cost of F > 4 × cost of S | `T08-80.01` | `T08-80` |
| `fewer-finished` | F finished fewer systems than S | counted in the two projects together *(proposed, Q4)* | `T12` | `T08-80` |
| `below-floor` | F finished fewer than 4 of 5 systems in a project | in at least one project *(proposed, Q3)* | `T11` | `fs-floor-met` |
| `far-below` | F averages 10 points or more below S in a project | the gain is −10 or less in at least one project | `fs-far-below` | `fs-nine-below` |

**What is supposed:** the costs were measured. "Cheaper" is about these ten runs of each team and is not a forecast. It implies that a finished system of F cost at most 80% of one of S: F cost at most 80% in all and finished at least as many. A cost of S measured only in part does not stop it, because the real cost of S can only be higher.

**Expect silence.** At the difficulty that the design aims at, almost no run finishes a system. In the 8 situations, 5,000 campaigns each, "cheaper" never came out, though in the easiest one it is possible (about 2 in 10,000), and with both teams at 60% "nothing finished to compare" came out in all of them. R06 found "cheaper" in 63% of campaigns when each team finishes 9 runs in 10 and F costs 70%.

## What is printed with the answers

Without the numbers, an answer says too much. What follows is in the text of the answer or in the data next to it, and the averages are always in the text. The words never say "proved".

- **If a run is missing**, only how many runs each of the two teams has. No average, duel, swap or cost of that comparison is printed, and no note.
- **first and quality:** both averages and the gain, in the two projects together and in each; duels won, tied and lost; the number of the 1,024 swaps for each team, and for P (or S) also with the 10 points of the conditions above, never without the averages: with these three counts the answer can be worked out again, and the text says that a tie is half a duel; the worst run and the spread of each team in each project (standard deviation of its five runs, with n − 1), and its dead runs. In **quality**, the cost of F next to that of S too; if both were measured only in part, or one is zero, the text says that they cannot be compared, and the two costs are in the answer about money.
- **After "helps", "a small gain" and "harms":** "in these two projects together", and the chance that goes with the count *n* of the winner: if the order was drawn, a result this good for it would come up by luck with a chance of at most *n* in 1,024.
- **money:** finished systems of each team (of 5 in each project, of 10 in all); the cost of a run and of a finished system, in each project and in all; the averages; what the lost attempts cost, apart. It says "equivalent API price, not what a subscription charges", and that no error rate is promised. A cost measured only in part is printed as "at least", in the project of that session and in all; the other project keeps its exact cost. A project that adds up to zero is printed as "not measured". The cost of a finished system is everything the ten runs cost (or the five of a project), finished or not, divided by the systems finished in them; if there are none, it is "none".
- **Note on Sonnet:** the average share of a team is the plain mean of its ten runs. If those of F and P differ by more than 15 points (exactly 15 is not more), the first answer says which of the two had more.
- **Note on lost attempts:** if F and P lost a different number of attempts, and the difference is more than 1, the first answer says that the chance of a wrong answer may be more than 5%.
- **Rounding** is only for the eye: two decimals, or more if two would show a number on the wrong side of a limit (9.996 is not printed as 10.00 next to "less than 10 points"). A number printed after "at least" is rounded down and one after "at most" is rounded up, so that the sentence stays true; the others go to the nearest.

**Counts for each run and team, with no limit:** complete after the build; complete at the end; finished (both); confirmed findings; dead runs; missing runs; lost attempts. The last four are shown apart, because they are different things; missing runs and lost attempts are counted by team and by project. These counts are shown even if runs are missing. A team with a missing run has no average, in either project; a team with all its runs keeps its own. And the kept rules: how many could break (right after the build), how many of those broke (wrong at the end), and how many of **all** the kept rules are right at the end. A rule counts once for each run. In the official reading, all rules of a run with a confirmed finding count as wrong at both stages. If none could break, it says that preservation was not tested. The number of breaks is a floor: if an altered rule has a part that did not change, and nobody wrote that part as a rule of its own, its break does not show.

- **A finding:** F and S finish all their ten runs, F at 70% of the cost, and one run of F in the second project has a confirmed finding. Official: that run counts as 0 points and is not finished, so the averages of F are 100 and 80, F finished 9 systems and S 10, and money is `no-claim: fewer-finished, far-below`. Without the findings: `cheaper`.
- **T12:** F has ten runs complete at the end. In one run of each project a rule was wrong after the build. So: 8 complete after the build, 10 at the end, **8 finished**.
- **T13**, one run: rule K is kept, and is right after the build and wrong at the end. Rule A is in force only after the build and A2 only at the end, and A2 is wrong. So: 1 kept rule could break, **1 broke**, 0 are right at the end, and **1 new or altered rule is wrong**.

## What is refused

The reading stops, and gives no answer at all, on: a number of projects other than two; a project whose name has only digits (its place in the list would be lost); an empty list of rules, or the same rule twice in one list; two records, or two scores, for the same run; a run number other than 1 to 5; a run with no session of the build or of the change; a negative cost; a score that leaves out a rule in force at its stage, or has one that is not; a record with no score, or a score with no record; a finding about a run with no record; a lost attempt of a project, team or run that is not in the plan, or with a negative cost; a block that does not match.

## The cases

Points at the end, in percent. `60 / 50` means that all five runs of the first project have 60 and those of the second 50. If nothing else is said: every rule right after the build, no finding, each run of F costs US$ 0.70 and each run of S US$ 1.00. Each project has 100 rules, all of them kept. A team that a case does not name has 50 in every run. Which run is missing, or which session was measured only in part, changes nothing.

T01 to T13 are the cases of #385. T10 is `fp-missing-p`, `fs-missing-s`, `T10-f-cut` and `T10-s-cut`; T13 and the example of a finding are above; the tests of #382 run them.

### F against P

| Case | F | P | Also | first |
| --- | --- | --- | --- | --- |
| `fp-ten` | 60 / 60 | 50 / 50 |  | `helps` |
| `fp-missing-f` | 60 / 60 | 50 / 50 | one run of F is missing | `inconclusive/missing-run` |
| `fp-missing-p` | 60 / 60 | 50 / 50 | one run of P is missing | `inconclusive/missing-run` |
| `fp-missing-loss` | 20 70 70 70 70 / 20 70 70 70 70 | 70 / 70 | one run of F is missing | `inconclusive/missing-run` |
| `fp-51` | 60 74 60 68 60 / 80 78 76 62 82 | 64 60 48 64 62 / 68 60 52 68 52 |  | `helps` |
| `fp-52` | 60 74 60 68 60 / 80 78 76 62 82 | 66 60 48 64 62 / 68 60 52 68 52 |  | `inconclusive/not-enough-for-the-gain` |
| `fp-59` | 59 / 59 | 50 / 50 |  | `small-gain` |
| `fp-one-project` | 80 / 60 | 60 / 60 |  | `helps` |
| `fp-few` | 58 58 58 58 100 / 58 58 58 58 100 | 50 / 50 |  | `inconclusive/few-runs` |
| `fp-spread` | 60 60 60 60 92 / 60 60 60 60 92 | 50 / 50 |  | `helps` |
| `fp-harms-by-1` | 46 46 46 46 50 / 46 46 46 46 50 | 48 / 48 |  | `harms` |
| `fp-same-average` | 46 46 46 46 56 / 46 46 46 46 56 | 48 / 48 |  | `no-gain` |
| `fp-harms-51` | 58 58 58 62 62 / 60 72 50 54 56 | 76 76 66 56 66 / 66 58 58 70 64 |  | `harms` |
| `fp-harms-52` | 58 58 58 62 62 / 60 72 50 56 56 | 76 76 66 56 66 / 66 58 58 70 64 |  | `no-gain` |
| `T04` | 0 48 48 48 48 / 28 28 28 28 100 | 40 / 20 |  | `inconclusive/projects-disagree` |
| `fp-level-in-one` | 8 48 48 48 48 / 28 28 28 28 100 | 40 / 20 |  | `inconclusive/few-runs` |
| `T05` | 40 40 40 40 100 / 40 40 40 40 100 | 40 / 40 |  | `inconclusive/not-enough-for-the-gain` |
| `fp-under-ten` | 40 40 40 40 88 / 40 40 40 40 88 | 40 / 40 |  | `no-gain` |
| `fp-twelve-and-seven` | 62 / 57 | 50 / 50 |  | `inconclusive/not-enough-evidence` |
| `fp-eight-twice` | 58 / 58 | 50 / 50 |  | `small-gain` |
| `fp-room-86` | 86 / 86 | 86 / 86 |  | `inconclusive/no-room` |
| `fp-room-85` | 85 / 85 | 85 / 85 |  | `no-gain` |
| `fp-room-far-below` | 0 0 86 86 86 / 0 0 86 86 86 | 86 / 86 |  | `inconclusive/no-room`, and the note on a loss |
| `fp-large-loss-not-shown` | 82 82 82 0 0 / 82 82 82 0 0 | 70 / 70 |  | `inconclusive/not-enough-evidence`, and the note on a loss |
| `fp-equal` | 50 / 50 | 50 / 50 |  | `no-gain` |
| `fp-one-more` | 51 / 51 | 50 / 50 |  | `small-gain` |
| `fp-opposite` | 56 48 60 52 48 / 68 72 60 62 60 | 64 66 66 58 62 / 52 54 54 54 58 |  | `no-gain` |
| `fp-far-below` | 0 70 70 70 70 / 0 70 70 70 70 | 70 / 70 |  | `no-gain`, and the note on a loss |
| `fp-loss-ten` | 20 70 70 70 70 / 20 70 70 70 70 | 70 / 70 |  | `no-gain`, and the note on a loss |
| `fp-loss-under-ten` | 21 70 70 70 70 / 21 70 70 70 70 | 70 / 70 |  | `no-gain` |

### F against S

| Case | F | S | Also | quality | money |
| --- | --- | --- | --- | --- | --- |
| `fs-ten` | 60 / 60 | 50 / 50 |  | `better` | `nothing-finished` |
| `fs-missing-f` | 100 / 100 | 100 / 100 | one run of F is missing | `inconclusive/missing-run` | `no-claim/missing-run` |
| `fs-missing-s` | 100 / 100 | 100 / 100 | one run of S is missing | `inconclusive/missing-run` | `no-claim/missing-run` |
| `fs-missing-loss` | 20 70 70 70 70 / 20 70 70 70 70 | 70 / 70 | one run of F is missing | `inconclusive/missing-run` | `no-claim/missing-run` |
| `fs-59` | 59 / 59 | 50 / 50 |  | `slightly-better` | `nothing-finished` |
| `fs-few` | 28 28 28 28 100 / 28 28 28 28 100 | 20 / 20 |  | `inconclusive/few-runs` | `only-F-finished` |
| `fs-disagree` | 0 48 48 48 48 / 28 28 28 28 100 | 40 / 20 |  | `inconclusive/projects-disagree` | `only-F-finished` |
| `fs-gain-not-shown` | 40 40 40 40 100 / 40 40 40 40 100 | 40 / 40 |  | `no-difference-shown`, and the note on a gain | `only-F-finished` |
| `fs-gain-ten` | 90 40 40 40 40 / 90 40 40 40 40 | 40 / 40 |  | `no-difference-shown`, and the note on a gain | `nothing-finished` |
| `fs-gain-under-ten` | 89 40 40 40 40 / 89 40 40 40 40 | 40 / 40 |  | `no-difference-shown` | `nothing-finished` |
| `fs-loss-ten` | 20 70 70 70 70 / 20 70 70 70 70 | 70 / 70 |  | `no-difference-shown`, and the note on a loss | `nothing-finished` |
| `fs-loss-under-ten` | 21 70 70 70 70 / 21 70 70 70 70 | 70 / 70 |  | `no-difference-shown` | `nothing-finished` |
| `fs-equal` | 50 / 50 | 50 / 50 |  | `no-difference-shown` | `nothing-finished` |
| `fs-worse` | 49 / 49 | 50 / 50 |  | `worse` | `nothing-finished` |
| `fs-nine-times` | 80 / 80 | 70 / 70 | a run costs US$ 9.00 with F and US$ 1.00 with S | `better` | `no-saving` |
| `T01` | 0 70 70 70 70 / 0 70 70 70 70 | 70 / 70 |  | `no-difference-shown`, and the note on a loss | `nothing-finished` |
| `T02` | 92 92 100 100 100 / 92 92 100 100 100 | 100 / 100 |  | `no-difference-shown` | `no-claim: fewer-finished, below-floor` |
| `T03` | 0 / 0 | 0 / 0 |  | `no-difference-shown` | `nothing-finished` |
| `T06` | 0 64 64 64 64 / 0 64 64 64 64 | 70 / 70 |  | `worse` | `nothing-finished` |
| `T07-both-zero` | 100 / 100 | 100 / 100 | a run costs US$ 0.00 with F and US$ 0.00 with S | `no-difference-shown` | `no-claim/cost-not-measured` |
| `T07-s-zero` | 100 / 100 | 100 / 100 | a run costs US$ 0.70 with F and US$ 0.00 with S | `no-difference-shown` | `no-claim/cost-not-measured` |
| `fs-one-cent` | 100 / 100 | 100 / 100 | a run costs US$ 0.01 with F and US$ 1.00 with S | `no-difference-shown` | `cheaper` |
| `T08-79.99` | 100 / 100 | 100 / 100 | a run costs US$ 0.7999 with F and US$ 1.00 with S | `no-difference-shown` | `cheaper` |
| `T08-80` | 100 / 100 | 100 / 100 | a run costs US$ 0.80 with F and US$ 1.00 with S | `no-difference-shown` | `cheaper` |
| `T08-80.01` | 100 / 100 | 100 / 100 | a run costs US$ 0.8001 with F and US$ 1.00 with S | `no-difference-shown` | `no-claim: cost-above` |
| `fs-same-price` | 100 / 100 | 100 / 100 | a run costs US$ 1.00 with F and US$ 1.00 with S | `no-difference-shown` | `no-saving` |
| `fs-one-cent-less` | 100 / 100 | 100 / 100 | a run costs US$ 0.99 with F and US$ 1.00 with S | `no-difference-shown` | `no-claim: cost-above` |
| `fs-same-price-one-more` | 100 / 100 | 92 100 100 100 100 / 100 | a run costs US$ 1.00 with F and US$ 1.00 with S | `no-difference-shown` | `no-claim: cost-above` |
| `fs-same-price-s-cut` | 100 / 100 | 100 / 100 | a run costs US$ 1.00 with F and US$ 1.00 with S; the cost of a session of S was measured only in part | `no-difference-shown` | `no-claim: cost-above` |
| `fs-dearer-and-cut` | 100 / 100 | 100 / 100 | a run costs US$ 1.00 with F and US$ 1.00 with S; the cost of a session of F was measured only in part | `no-difference-shown` | `no-saving` |
| `fs-only-f` | 100 / 100 | 98 / 98 |  | `slightly-better` | `only-F-finished` |
| `fs-only-s` | 98 / 98 | 100 / 100 |  | `worse` | `only-S-finished` |
| `fs-one-each` | 100 98 98 98 98 / 98 | 100 / 100 |  | `worse` | `no-claim: fewer-finished, below-floor` |
| `T09` | 50 100 100 100 100 / 100 | 100 / 100 |  | `no-difference-shown` | `no-claim: fewer-finished, far-below` |
| `fs-far-below` | 0 100 100 100 100 / 100 | 50 100 100 100 100 / 100 |  | `no-difference-shown` | `no-claim: far-below` |
| `fs-nine-below` | 1 100 100 100 100 / 100 | 50 100 100 100 100 / 100 |  | `no-difference-shown` | `cheaper` |
| `T10-f-cut` | 100 / 100 | 100 / 100 | the cost of a session of F was measured only in part | `no-difference-shown` | `no-claim/cost-in-part` |
| `T10-s-cut` | 100 / 100 | 100 / 100 | the cost of a session of S was measured only in part | `no-difference-shown` | `cheaper` |
| `T11` | 92 92 100 100 100 / 100 | 92 92 100 100 100 / 100 |  | `no-difference-shown` | `no-claim: below-floor` |
| `fs-floor-met` | 92 100 100 100 100 / 100 | 92 100 100 100 100 / 100 |  | `no-difference-shown` | `cheaper` |
| `T12` | 100 / 100 | 100 / 100 | in 1 run of F in each project, one rule wrong after the build | `no-difference-shown` | `no-claim: fewer-finished` |
| `fs-every-reason` | 100 0 0 0 0 / 0 | 100 / 100 | a run costs US$ 0.90 with F and US$ 1.00 with S | `worse` | `no-claim: cost-above, fewer-finished, below-floor, far-below` |

## What the reader answered before

The words of `value-reading.ts` at `2300ec6`, before this table, for the same cases. That code is kept in [`reader-before.ts`](../../../research/2026-12-22-value-proof/reader-before.ts). For T12 it counted 10 systems with every rule right, looking only at the end; for T13, 1 break.

| Case | Before | Now |
| --- | --- | --- |
| `fp-missing-f` | inconclusive | `inconclusive/missing-run` |
| `fp-missing-p` | inconclusive | `inconclusive/missing-run` |
| `T04` | does not help: it helps, but by less than 10 points | `inconclusive/projects-disagree` |
| `T05` | does not help: no gain of 10 points or more | `inconclusive/not-enough-for-the-gain` |
| `fs-missing-f` | not shown | `inconclusive/missing-run`, `no-claim/missing-run` |
| `fs-missing-s` | not shown | `inconclusive/missing-run`, `no-claim/missing-run` |
| `T01` | worth it | `no-difference-shown`, `nothing-finished` |
| `T02` | worth it | `no-difference-shown`, `no-claim: fewer-finished, below-floor` |
| `T03` | worth it | `no-difference-shown`, `nothing-finished` |
| `T06` | not worth it, but cheaper, and less than 10 points worse | `worse`, `nothing-finished` |
| `T07-both-zero` | worth it | `no-difference-shown`, `no-claim/cost-not-measured` |
| `T07-s-zero` | not worth it | `no-difference-shown`, `no-claim/cost-not-measured` |
| `T08-79.99` | worth it | `no-difference-shown`, `cheaper` |
| `T08-80` | worth it | `no-difference-shown`, `cheaper` |
| `T08-80.01` | not shown | `no-difference-shown`, `no-claim: cost-above` |
| `T09` | worth it | `no-difference-shown`, `no-claim: fewer-finished, far-below` |
| `T10-f-cut` | not shown | `no-difference-shown`, `no-claim/cost-in-part` |
| `T10-s-cut` | worth it | `no-difference-shown`, `cheaper` |
| `T11` | worth it | `no-difference-shown`, `no-claim: below-floor` |
| `T12` | worth it | `no-difference-shown`, `no-claim: fewer-finished` |

## How it was checked

A test, `test/evals-value-rule.test.ts`, does this. It runs on the [rule of R06](../../../research/2026-12-22-value-proof/r06/rule.ts) and on the reader.

| What | How | Result |
| --- | --- | --- |
| Every answer has a case that must get it, and a close one that must not | each case runs | 72 cases |
| Each valid input gets one answer | the conditions are written apart, each with no "otherwise" and no order, and exactly one is true | 4,000 drawn campaigns, 1,296 counts of finished systems at 5 prices |
| No words come next to numbers that deny them | what the words say about the numbers is written apart for each answer and each note, and checked; and only `inconclusive/projects-disagree` does not say that there was a gain of 10 or more, and no answer hides that there was such a loss | the same campaigns |
| The table can fail | a contradiction, an answer that never comes out, a missing floor and an outdated table are each noticed | 8 broken versions |
| The page and the data are the same | the tables of numbers, answers and cases are written from the data, whole; a test compares them. It does not understand the conditions in words: that they mean what the test and the code do is what the owner, the reviewers and the next line check | every row |
| It is enough by itself | a new agent wrote the rule reading only this page, and it was compared with the rule of R06 | every case right in its first run, and no difference in 3,000 drawn campaigns. It said where it had to guess, and what matters of that is now written here |

This is "checked in these cases", not a proof for every input. No solver was used here; one that does not answer in time would prove nothing. **If a number or a condition changes, all of this has to run again**, and the owner approves the changed words again.

## What this table cannot do

- It does not say that the rule is the right one, or that the framework helps.
- Improving one run of F can, rarely, take away "helps": 54 times in 36,005 in R06. It comes from counting duels in swaps.
- `harms` and `worse` have no minimum size: a steady loss under 1 point is enough. The size is printed.
- `helps` can come with no gain in one project (`fp-one-project`), `small-gain` and `slightly-better` with F below in one project (F at 0 48 48 48 48 / 28 against 40 / 20: 1.6 points less and 8 more), `no-gain` with a project 10 points above and another 10 below (`fp-opposite`), and `harms` or `worse` with F ahead in one project and far behind in the other. The projects are printed.
- `cheaper` may be true of the two projects together and not of one of them. The cost by project is printed.
- The run that dies early is cheap, and can help its team to look cheaper. Dead runs are printed.
