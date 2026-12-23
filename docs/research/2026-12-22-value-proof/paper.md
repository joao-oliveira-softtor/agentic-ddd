# Does our framework help, and what can proofs add? A plan written before the data

**Draft of 2026-12-23. The experiment has not run. The results in section 5 are empty on purpose.** The owner of the repository has not approved this plan yet: numbers marked **(proposed)** may still change.

Part of [#359](https://github.com/joao-oliveira-softtor/agentic-ddd/issues/359). Written at commit `580c150`. There is a [summary in Portuguese](#resumo-em-português) at the end.

This text has the shape of a *registered report*: question, hypotheses and method first, results later. It is not a real one. In a real one, outside reviewers accept the plan before the data exist ([Center for Open Science](https://www.cos.io/initiatives/registered-reports)). Nobody outside this project has reviewed this plan.

## Summary

`agentic-ddd` is a framework for building software with AI models. An expensive model declares the business rules in a fixed format. A cheaper model writes the code, one small task at a time. The framework gives each task a written brief and checks the result.

**First question: does it help?** Is it better than handing the cheaper model a plan in ordinary text? We do not know. No earlier test in this repository answers it. This paper says how we will measure it, and which results would count against us.

**Second question: what can formal proof add?** A formal proof shows that a statement holds for every possible value, not only for the values somebody tried. Our answer so far is narrow:

- "Validated" can mean three different things: the rule that gives the verdict is coherent, the code follows that rule, or the framework has an effect. Keeping them apart is the main point of this paper (section 2).
- Proofs helped with the first one. They gave exact limits to mistakes that had already been seen.
- We list 18 mistakes. For one, the earliest record is the result of a proof tool, and we do not know whether somebody had seen it before. For two more, from the same batch of issues, the record does not say. For the other 15, nothing points to a proof tool.
- **Proofs say nothing about whether the framework helps.** Only the experiment can.

### Words used here

| Word | Meaning |
| --- | --- |
| **Rule** | one business requirement, such as "a paid order can be confirmed" |
| **Change request** | a second document, given after the system is built. It alters some rules and adds others |
| **Run** | one team building one project once, and then doing the change request |
| **Score** | the share of the rules that the system obeys at the end, from 0% to 100% |
| **Point** | one percentage point of score |
| **Swing** | how far a run usually falls from the average of its team, in points (the standard deviation) |
| **Duel** | one run of a team against one run of another, on the same project. The higher score wins |
| **Finished system** | a run with every rule right after the build, **and** every rule right again after the change request (proposed) |
| **Campaign** | the whole experiment: 40 runs |
| **Pilot** | a small trial before it, to see whether the projects are too easy or too hard |
| **Signed** | approved by the owner, in writing, before the campaign. After that nothing changes |
| **Verdict formula** | how scores and costs become a printed sentence, such as "helps" |
| **Current formula** | the one in the repository's code today. It has known mistakes |
| **Proposed formula** | its replacement, described in section 3. At this commit it exists only as two sketches, `r06/rule.ts` and `r06/joined.py`. Open drafts are building it (section 5.5) |
| **"Worth it"** | the sentence that the current formula prints when the framework seems a better deal than Sonnet alone |
| **R01 to R06, ADR-0017** | our research notes, in this folder, and the proposed decision that came from them |
| **Sonnet, Haiku** | two AI models of the same company. Sonnet is the expensive one |

## 1. Question and hypotheses

Four teams build the same two systems from the same requirements.

| Team | Reads the requirements, plans and reviews | Writes the code | Uses the framework |
| --- | --- | --- | --- |
| **F** | Sonnet | Haiku | yes |
| **P** | Sonnet | Haiku | no, a plan in ordinary text |
| **S** | Sonnet | Sonnet | no |
| **H** | Haiku | Haiku | no |

**P is the opponent that decides.** If F only beat Haiku alone, the reason could be that Sonnet read the requirements first, with or without a framework.

### H1, the main one: the rules obeyed

> With the framework, Haiku implementing what Sonnet declared obeys more rules than Haiku implementing a plan in ordinary text: at least 10 points more (proposed).

The 10 points are a choice, not a calculation: 5 rules in 50.

| Result | What it does to H1 |
| --- | --- |
| *Harms*: P did clearly better | contradicts it |
| *No gain of 10*: P clearly beats F once it gets 10 bonus points in every run. That would be rare if F really gained 10 points in every run | contradicts it. A smaller gain stays possible |
| *Small gain*: F did clearly better, by less than 10 points | contradicts the size, not the direction |
| *Inconclusive* | decides nothing. It is not reported as support |
| *Helps*: F did clearly better, and the average we saw is at least 10 points higher | supports it, on these two projects. It does not show that the real gain is 10, and it can be wrong (threat 6) |

Section 3 says how "clearly" is decided. Two weaknesses, from simulated campaigns ([R06](r06-adversarial-review.md#its-rates)) with a swing of 12 points:

- **A useless framework can escape.** With no effect at all, H1 is contradicted in only about 47 campaigns in 100. In nearly all the others the answer is *inconclusive*, and in about 2 it is *helps*.
- **A small gain can look big enough.** With a real gain of 5 points, the answer is *helps* in 13 in 100. With 30 points in one project and none in the other, in about 40.

### H2, secondary: the money

> A finished system costs at most 80% with F of what it costs with Sonnet alone (proposed).

| Result | What it does to H2 |
| --- | --- |
| *Cheaper per finished system* | supports it, for these runs only |
| *No saving*: F costs the same or more in total, and finished no more systems | contradicts it, for these runs. If nobody finished a system, it only says that F was not cheaper per run |
| *Only S finished systems* | contradicts it, for these runs |
| *No claim*, with every cost measured, no run missing and no session of S cut, and a finished system of F cost more than 80% of one of S | contradicts it, for these runs |
| *No claim* for another reason: F finished fewer systems, was unreliable, lost too many points, or a cost is unknown | gives it no support. The reason is printed |
| *Nothing finished to compare*, or *only F finished systems* | H2 was not tested |

**We expect H2 to fail or to stay untested.** Our own estimate is about US$ 3.1 per run for both F and S, because in F the expensive model writes the declarations ([design, section 7](../../superpowers/specs/2026-12-22-value-measurement-design.md)). And finished systems will probably be rare. If S gets 80% of the rules right on average, then in 56 to 99 of every 100 simulated campaigns none of its ten runs gets everything right ([ADR-0017](../../adr/ADR-0017.md), Q2).

### H3, about the method: what proofs find

> Formal proof finds real mistakes, in the verdict formula and in the framework, that the tests did not find.

We already had evidence when we wrote this one down. So today it is a description of the past, not a prediction. The words matter:

- **Proof** here means a program that answers for every value: a solver (Z3) or a proof assistant (Lean). It works on a mathematical copy of the formula, not on the code.
- **Listing** means running every case of a finite set, usually on the real code. It is complete for that set. We count it apart from proof.
- **Examples, simulation, search and breaking the code on purpose** run some cases. They are tests.
- **Reading** means that somebody read the text or the code. Here that was mostly AI agents, so we do not claim that a *person* found these mistakes.

[Appendix A](#appendix-a-the-18-mistakes-of-h3) has the 18 mistakes, with the first record of each. By what found them first:

| First found by | How many |
| --- | --- |
| Reading | 4 |
| Running one example | 4 |
| Breaking the code on purpose | 2 |
| Simulation | 1 |
| **Listing every case** | **1** |
| A review, or an issue that does not say how | 5 |
| **A solver, perhaps** | **1** |
| A proof assistant | 0 |

**What this says about H3 today:**

- **It has almost no support.** For one mistake, the earliest record is a solver's result: "worth it" could be printed for two teams that obeyed no rule. The solver ran outside this repository, on a simplified copy of the formula ([#381](https://github.com/joao-oliveira-softtor/agentic-ddd/issues/381)). The record does not say whether somebody had noticed it before. Mistakes 5 and 6 come from the same batch of issues, and nothing says how they were found.
- **What proof did well was to measure a mistake already seen.** A reader of the formula wrote that "worth it" could be printed for a team 10 or more points worse. The solver said how bad: up to almost 25 points, and never 25.
- **Listing did well with small, finite questions.** It showed that a known failure of the framework happens in exactly 49 of 64 cases, and which ones. Lean then showed, in the model, that the same happens for any length.

**Why the tests missed the false sentences.** The program that prints the verdict had 28 tests. A reviewer also compared it with 36,000 random campaigns, and found no wrong outcome for complete input ([#368](https://github.com/joao-oliveira-softtor/agentic-ddd/pull/368)). All of that asked: "does the code do what the design says?" It did. The design was wrong. A test against a wrong text passes.

**How H3 can fail from now on (proposed).** The verdict formula is being rebuilt in [#381](https://github.com/joao-oliveira-softtor/agentic-ddd/issues/381) to [#385](https://github.com/joao-oliveira-softtor/agentic-ddd/issues/385). Reading and tests go first, then listing, then the solver. That order is hard on H3 on purpose. Each new mistake is written down with what found it, before it is fixed.

- The solver runs on the final formula, with a list of sentences written before. If it does not run, H3 was not tested.
- If it is the first to find a mistake, that supports H3.
- If mistakes are found and it is the first to find none, H3 is contradicted for the verdict formula. What listing finds is reported apart and does not save it.
- If no new mistake is found at all, H3 was not tested.

This says nothing about the part of H3 that speaks of the framework. No new test of that part is planned here.

## 2. Three guarantees that must not be mixed

This is the main point of the paper, and it does not depend on the results. It comes from [ADR-0017](../../adr/ADR-0017.md), a decision record that is still a proposal.

| Guarantee | Comes from | May say | May never say |
| --- | --- | --- | --- |
| **1. The verdict formula is coherent** | a proof, or listing every case | "No input gets two answers. This sentence is never printed next to numbers that deny it" | that the formula is the right one, or that the code follows it |
| **2. The code follows the formula** | tests, a second implementation, breaking the code on purpose | "In these N cases the two agree" | anything about a case that did not run |
| **3. The framework has an effect** | the experiment | "In these runs, on these two projects, we saw this" | that it holds for other projects, models or people |

None replaces another. A perfect proof about the verdict formula says nothing about whether the framework helps.

### One sentence, three questions

Take the sentence "worth it", which the current formula prints when it compares F with S.

1. *Is the formula coherent?* No. It can print "worth it" with F almost 25 points worse. A solver found that limit.
2. *Does the code follow the formula?* In every case tested, yes. The code prints the misleading sentence faithfully.
3. *Is the framework worth it?* Nobody knows. No run exists.

Someone who only hears "the code was tested and the formula was studied with a theorem prover" could believe that the third question has an answer.

### Where proof helped, and where it does not reach

| Helped here | Why |
| --- | --- |
| The sentences of the report | few inputs, exact arithmetic, and a false sentence is a clear failure |
| Small state machines, such as an order that goes from pending to confirmed | few states and commands |
| Code generated from a text, compared with that text | a yes or no answer that a program can check |

| Does not reach | Why | What to use |
| --- | --- | --- |
| Is this what the client wanted? | a proof starts from a formal sentence, and somebody wrote that sentence | a person approves the words, with one example for each ([R01](r01-requirements-before-specs.md)) |
| Does a test really check its rule? ([#274](https://github.com/joao-oliveira-softtor/agentic-ddd/issues/274)) | the question is what the test does with wrong code | break the code and run the test |
| Can the checked code fake its own approval? ([#318](https://github.com/joao-oliveira-softtor/agentic-ddd/issues/318)) | it depends on the machine. A mathematical copy would assume the isolation that is missing | isolate it, and test each path |
| Does the judge test every behaviour? | a missing case is invisible to whoever lists the cases | systems made wrong on purpose |
| Does the framework help a model to write better code? | it is a fact about the world | the experiment |

Two warnings from our own notes:

- **A proof can be true and empty.** We corrected the formula by adding the condition "F is less than 10 points worse". Then we proved that "worth it" is never printed for a team 10 points worse. That only repeats the condition we had just added.
- **A proof belongs to one version of the formula.** The limit of 25 points was proved for the current formula, which asks for 37 duels of 50. The 1,024 exchanges of section 3 replace that number, and then a team 29.6 points worse gets through ([R06](r06-adversarial-review.md)).

So "proved" is never written alone here. We write:

- *proved in the model*: true for every value, in a mathematical copy of the formula. It does not mean that the formula is good;
- *checked up to N*: every case of a finite set was run;
- *tested*: some cases were run;
- *simulated*: run on invented data;
- *measured*: seen in real runs of AI models.

## 3. Method

The full text is the [design](../../superpowers/specs/2026-12-22-value-measurement-design.md). This is a summary, with what is still open.

**Size (decided by the owner).** Two projects, five runs per team on each: 40 runs. P is the opponent.

**Steps.** Each run has a build and then the change request. No team hears of the change before the build is over. In F and P, Sonnet prepares, Haiku works task by task, a check runs, Sonnet looks again, and Haiku redoes what is left. In S and H one model does it all, and a new session of the same model looks again. The [texts that the teams receive](../../superpowers/validation/2026-12-22-value-measurement/PROMPTS.md) are published, with [every advantage](../../superpowers/validation/2026-12-22-value-measurement/ADVANTAGES.md) that a reader found in them.

**Sealed projects.** Both projects are written and closed. They stay outside this public repository until the last run ends. Only counts and [fingerprints](../../../evals/value-sealed/fingerprints.json) are published: codes that will show whether a file was altered. In the version that the pilot starts with, the projects have 53 and 51 rules at the end. Separate AI sessions wrote the requirements, the judge, the correct solution and the wrong ones. They were told nothing about the framework.

**The judge.** For each rule it calls the system that the team built and compares the answers. A rule is obeyed only if all its cases pass. Each rule has a case where it must act and one where it must not. The system runs in a closed area and never receives the expected answers.

**Wrong systems, to test the judge.** Each rule was broken on purpose in a copy of the correct solution. In the first check the judge missed 2 of the 79 broken systems of one project, and none of the 76 of the other. Its cases were then corrected, and in the final check it noticed all of them. So "all of them" partly means "the ones it was corrected for". A second set had 146 copies with one wrong threshold each, such as "more than 5" instead of "5 or more". It led to more corrections. In the end 27 of those are not noticed: 16 change nothing, 5 concern rules that the change request replaces, and 6 are in no numbered rule. The [log](../../../evals/value-sealed/README.md) has the details.

**Order drawn by lot (proposed).** The 40 runs form 10 blocks. A block has one run of each team, on one project. A public random number, published after the owner signs, decides the order inside each block ([R04](r04-inference-for-ten-blocks.md)).

**When has F "clearly" done better than P? (proposed)** F and P have 50 duels: 5 × 5 on each project. We count those that F won. A tie is worth half to each. Then we ask: could luck do this?

1. If the framework did nothing, then inside each block the labels F and P could be exchanged, and nothing would change.
2. There are ten blocks, so there are 2¹⁰ = 1,024 ways to exchange the labels or not.
3. We count the duels again in each of the 1,024.
4. **F "wins" if at most 51 of the 1,024 give F as many duels as it really had.** That is just under 5%.

The other answers use the same count, in this order:

- *Helps*: F wins, its average is at least 10 points higher, and it is not below P in either project. There is one exception. If P would win after receiving 10 bonus points in every run, a few runs carry the result, and the answer is *inconclusive*.
- *Harms*: P wins, and its average is higher.
- *No gain of 10*: we give P 10 bonus points in every run and count again. If P now wins, the data do not fit a gain of 10 points in every run. This is wrong at most about 5% of the time. The average that we saw, without the bonus, must also be less than 10 points higher for F.
- *Small gain*: the same, and F wins when there is no bonus.
- *Inconclusive*: everything else, with the reason. One reason is that P is above 85% in a project, because then a gain of 10 points would hardly fit.

**How is H2 decided? (proposed)** No statistics. It is arithmetic about these ten runs, and it promises no error rate. *Cheaper* needs all of this:

- F costs at most 80% of S.
- F finished at least as many systems as S, and at least 4 of 5 in each project.
- F lost less than 10 points on average in each project.

The price is what the companies' price list would charge for the same use. A person with a subscription pays something else.

**Pilot (authorized on 2026-12-23, not run yet).** P runs four times, S twice and H once on each project. The aim is a score of P between 40% and 70% (proposed). If a project is too easy or too hard, a prepared group of rules goes in or out. F does not run on these projects before the signature. No pilot run enters the result.

**Budget.** Pilot: about US$ 39, stop at US$ 60 (authorized). Campaign: about US$ 95, between 48 and 190, stop at US$ 200 (proposed).

### Proposed, and not signed

| Open point | Where |
| --- | --- |
| The 4 of 5; whether F may finish one system fewer; the draw; whether a sentence about size may contradict the average; who approves the table of the formula | [ADR-0017](../../adr/ADR-0017.md), Q3 to Q7; the owner answered Q1 and Q2 on 2026-12-23 |
| 10 points, 80%, 85%, time limits, budgets | design, "(proposed)" |
| The program that applies the proposed formula. **The one in the repository today applies the current formula, with mistakes 1 to 7 of appendix A** | drafts [#405](https://github.com/joao-oliveira-softtor/agentic-ddd/pull/405), [#407](https://github.com/joao-oliveira-softtor/agentic-ddd/pull/407), [#408](https://github.com/joao-oliveira-softtor/agentic-ddd/pull/408) and [#409](https://github.com/joao-oliveira-softtor/agentic-ddd/pull/409), and [#385](https://github.com/joao-oliveira-softtor/agentic-ddd/issues/385) |
| The programs that conduct the campaign and prepare its reading | drafts [#402](https://github.com/joao-oliveira-softtor/agentic-ddd/pull/402) and [#404](https://github.com/joao-oliveira-softtor/agentic-ddd/pull/404) |

The signed values will be in a separate document, the pre-registration ([#388](https://github.com/joao-oliveira-softtor/agentic-ddd/issues/388)). Where this paper and that text disagree, that text wins.

## 4. What is already known, and how strongly

Section 8 says how to prepare the commands. `$D` is `docs/research/2026-12-22-value-proof`, and `$PY` is Python with the libraries of section 8. "Again" says whether the command was run again for this draft, on one Linux machine.

| # | Statement | Strength | Command | Again |
| --- | --- | --- | --- | --- |
| E1 | The cost limit can be computed without dividing, and means the same as "at most 80%", when no count and no cost is zero | **proved in the model** (Lean, Z3); **checked** on 296,460 inputs | `lean $D/r02/Proofs.lean`; `$PY $D/r02/z3_checks.py <folder>`; `bun $D/r02/cost.ts` | yes |
| E2 | The current formula can say "worth it" with F 24.999 points worse, and never 25. With 50 rules per project, 23.6 is possible and 23.8 is not | **proved in the model** (Z3). The case of 23.6 was replayed on the real code | `z3_checks.py`, then `bun $D/r02/replay.ts` | yes |
| E3 | The same for "less than 10 points worse": 27.999 and never 28. With 50 rules, 26.6 and not 26.8 | the same | the same | yes |
| E4 | The sample order of this repository accepts exactly the changes of state that it declares | **checked** for every sequence of up to 8 commands, 3,586 steps | `bun $D/r02/order.ts` | yes |
| E5 | The framework calls a task done only when every task it depends on is done | **checked** for every way that 4 tasks can depend on each other: 543, and 8,688 projects | `bun $D/r02/framework.ts` | yes |
| E6 | Code generated from a text passes the framework's own check | **false** in 49 of 64 cases | `bun $D/r02/roundtrip.ts` | yes |
| E7 | The current formula calls it a win at 37 duels of 50. By luck that happens in 4.47% of cases, if every order of the runs is equally likely. If the order is drawn inside each block, it can reach 11.72% when no two scores are equal | **checked**, by counting. With equal scores a search found 14.45% | `$PY $D/r04/exact.py` | yes |
| E8 | With the draw and the 1,024 exchanges, "F wins" appears at most 4.98% of the time when the framework helps in no run at all. This needs two more things: no run disturbs the next, and both teams lose runs alike. **It does not hold if the framework helps in some runs and hurts in others, with equal averages:** then *helps* was wrong in 15.3% of campaigns, in the worst shape we tried | **argued** from a published theorem (section 7); **checked** on 300 tables of scores. The 15.3% is **simulated** | `$PY $D/r06/rates.py 7` | yes |
| E9 | The proposed money formula never says "cheaper" when a finished system of F costs more than 80% of one of S, nor when F finished fewer. Whether F may finish one fewer is still open (Q4), and threat 8 shows another way to a misleading "cheaper" | **checked** for all 1,296 counts of finished systems, at five prices | `bun $D/r06/cases.ts` | yes |
| E10 | The current program does what the design says | **tested**: 28 tests; 4,000 generated cases for F against S, which reached 5 of its 7 answers | `bun test test/evals-value-reading.test.ts`; `bun $D/r02/reading.ts` | yes |
| E11 | Two versions of the proposed formula agree, for F against P and for the money | **tested** in 3,000 campaigns. Both have the same author. The quality of F against S has only one version | `$PY $D/r06/rates.py 6 > c.json; bun $D/r06/cross.ts c.json` | yes |
| E12 | The judge works on a small public sample | **tested** | `bun test test/evals-value-judge.test.ts` | yes |
| E13 | The judge notices each broken rule of the sealed projects, after its cases were corrected. Of 146 wrong thresholds, 27 are not noticed, 16 of them because they change nothing (section 3) | **tested**, 79 of 79 and 76 of 76 | none until the projects are opened | no |
| E14 | *Helps* appears in about 41% of campaigns for a real gain of 10 points, 74% for 15 and 93% for 20, at a swing of 12 | **simulated** | `$PY $D/r06/rates.py 1` | yes |
| E15 | Earlier campaigns, below | **measured** | the raw evidence is not public | no |

### What earlier campaigns measured

None compares working with the framework and working without it.

| Campaign | Measured | Did not measure |
| --- | --- | --- |
| [Cycle 21](../../superpowers/validation/2026-10-22-cycle-21/RESULTADO.md) | How to share work among models, all with the framework's brief. Sonnet alone and a mix of models both had 10 of 10 tasks accepted, at US$ 0.0976 and 0.0991 each | anything without the framework |
| [Cycle 22](../../../evals/campaigns/cycle-22-control/PREREGISTRATION.md) | nothing. It was built to compare with and without, and **never ran** | |
| [Cycle 23](../../superpowers/validation/2026-12-22-cycle-23/RESULT.md) | Haiku working from a package that the framework compiled: **0 of 8** tasks accepted. From a Python version, with the tests visible: 8 of 8 | whether Python is better. The two inputs were not alike |
| [Cycle 24](../../superpowers/validation/2026-12-22-cycle-24/RESULT.md) | Haiku and Sonnet, both with the framework: 24 of 24 counted tasks each. On those, Haiku cost about 12% of Sonnet. One more task was not counted, because its declaration was incomplete on purpose: Haiku returned it 4 times in 4, and Sonnet did it 4 times in 4 | a difference between the models on the counted tasks, since both reached the maximum; the cost of writing the declarations; a project built from nothing |

These campaigns also showed faults of the framework, by reading what the models did ([#351](https://github.com/joao-oliveira-softtor/agentic-ddd/issues/351), [#355](https://github.com/joao-oliveira-softtor/agentic-ddd/issues/355)). No proof was involved.

## 5. Results

**EMPTY. No run of the pilot or of the campaign exists.** The tables and texts below were written before any of those runs. Only 5.5 has entries, because it is about the formula and not about the framework.

### 5.1 Pilot

| Project | P, four scores | H, one score | Swing of P | Finished systems | Cost |
| --- | --- | --- | --- | --- | --- |
| p1 | not run | not run | not run | not run | not run |
| p2 | not run | not run | not run | not run | not run |

### 5.2 Scores and costs

A *dead run* is one that obeys 10% of the rules or fewer.

| Team | p1: average (five scores) | p2: average (five scores) | Finished, p1 and p2 | Dead runs | Cost per run | Cost per finished system |
| --- | --- | --- | --- | --- | --- | --- |
| F | not run | not run | not run | not run | not run | not run |
| P | not run | not run | not run | not run | not run | not run |
| S | not run | not run | not run | not run | not run | not run |
| H | not run | not run | not run | not run | not run | not run |

### 5.3 The comparisons

| | Duels won, and ties | Exchanges out of 1,024 | Average difference, p1 and p2 | Answer |
| --- | --- | --- | --- | --- |
| F against P (H1) | not run | not run | not run | not run |
| F against S, quality | not run | not run | not run | not run |
| F against S, money (H2) | does not apply | does not apply | not run | not run |

### 5.4 What can weaken the result

| | F | P | S | H |
| --- | --- | --- | --- | --- |
| Runs lost and repeated, and what they cost | not run | not run | not run | not run |
| Sessions cut by time | not run | not run | not run | not run |
| Old rules that worked after the build and broke with the change, out of those that worked | not run | not run | not run | not run |
| Old rules right at the end, out of all of them | not run | not run | not run | not run |
| Share of the final code written by Sonnet | not run | not run | does not apply | does not apply |
| Runs where a reader of the code found cheating | not run | not run | not run | not run |
| Rules wrong although the framework said "done" | not run | does not apply | does not apply | does not apply |

The count of broken rules is a minimum. If the change request alters part of a rule and the other part breaks, it may not be counted ([R03](r03-regression-when-a-rule-changes.md)).

### 5.5 H3: new mistakes found while rebuilding the formula

The new formula was built in [#405](https://github.com/joao-oliveira-softtor/agentic-ddd/pull/405), [#407](https://github.com/joao-oliveira-softtor/agentic-ddd/pull/407), [#408](https://github.com/joao-oliveira-softtor/agentic-ddd/pull/408) and [#409](https://github.com/joao-oliveira-softtor/agentic-ddd/pull/409). The first five lines are wrong or misleading sentences that they record, all from 22 December 2026 (UTC); the sixth is from the second implementation. The reviews found smaller ones too.

| Mistake in the new formula or its words | Record | First found by |
| --- | --- | --- |
| "Not enough evidence", alone, next to 50 duels won out of 50 | [#405](https://github.com/joao-oliveira-softtor/agentic-ddd/pull/405) | not recorded |
| "No difference shown" next to an average gain of 12 points | [#405](https://github.com/joao-oliveira-softtor/agentic-ddd/pull/405) | not recorded |
| "450 of 900 rules broke" as a fact, where the judge saw 500 of 1,000 | [#407](https://github.com/joao-oliveira-softtor/agentic-ddd/pull/407) | a review; how is not recorded |
| A count of 48 exchanges, without saying that a tie is worth half. Counting only the duels won, it is 112 | [#408](https://github.com/joao-oliveira-softtor/agentic-ddd/pull/408) | a review that counted again (commit `dd9d6a8`) |
| "Cheaper" when a whole project of F has cost zero, that is, not measured | [#409](https://github.com/joao-oliveira-softtor/agentic-ddd/pull/409) | a review; how is not recorded |
| The written table did not say which way a number after "at least" is rounded. The program was right: it rounds down | [#411](https://github.com/joao-oliveira-softtor/agentic-ddd/pull/411) | a second implementation, written from the table alone, on campaigns drawn by lot |

**This does not decide H3 yet.** #405 and #411 say that no solver was used, and the other three mention none. So far, H3 has gained no support.

**The protocol of section 1 has not been followed yet.** The two mistakes of #405 were recorded before it was published. The next three are in drafts opened after it, but they were written down only once corrected, and mostly without how they were found. The sixth was written down when it was found, before the table was corrected.

### 5.6 The texts, one for each ending (proposed)

Letters stand for numbers: A and B are scores, X and Y are prices, N and M are counts, and p is the share of the 1,024 exchanges that do as well as the real result. Good and bad endings are printed in the same place and size.

**These lines go with every ending of H1:** the averages by project, the dead runs of each team, the lost runs of each team, and "in this repository's layout, not the package installed from npm".

| H1, F against P | Text |
| --- | --- |
| Helps | "On these two projects together, F obeyed A% of the rules and P obeyed B%. If the framework helped in no run at all, luck would give a win this clear with a chance of at most p. This assumes that no run changed the conditions of the next, and that both teams lost runs alike. If the framework helps in some runs and hurts in others, the chance can be higher. It does not show that the real gain is 10 points or more." |
| Harms | "The framework did worse than a plan in ordinary text: A% against B%. On these projects, H1 is contradicted." |
| No gain of 10 | "F obeyed A% of the rules and P obeyed B%. We did not find the gain of 10 points that we had set as worth having. H1 is contradicted. A gain in only some of the runs, or a smaller one, is still possible." |
| Small gain | "F did better, but by less than the 10 points that we had set: A% against B%. H1 is contradicted in its size." |
| Inconclusive | "We cannot say whether the framework helps. F obeyed A% and P obeyed B%. Reason: (a run is missing, a few runs carry the result, the projects disagree, not enough evidence, no room to improve)." |
| Stopped | "The campaign stopped before the end, because (reason). There is no answer. These are the runs that exist." |

**These lines go with every ending of H2:** the cost per run and per finished system of each team, by project; the systems that each finished; and "price list, not what a subscription costs".

| H2, F against S, money | Text |
| --- | --- |
| Cheaper | "In these runs, a finished system cost US$ X with F and US$ Y with Sonnet alone. F finished N of 10 and S finished M. This is arithmetic about these runs, not a forecast." |
| No saving | "F cost US$ X per run and Sonnet alone US$ Y. F finished no more systems. There was no saving." |
| Only S finished | "Sonnet alone finished M of 10 systems, and F finished none." |
| No claim | "We do not say that F is cheaper, because (the condition that failed). A finished system cost US$ X with F and US$ Y with Sonnet alone." If X is above 80% of Y, every cost was measured, no run is missing and no session of S was cut: "H2 is contradicted for these runs." |
| Nothing finished | "In 10 attempts each, neither F nor S finished a system. There is no price to compare. One attempt cost US$ X and US$ Y, with A% and B% of the rules obeyed." |
| Only F finished | "F finished N of 10 systems, and Sonnet alone finished none. There is no price of the other to compare." |

**Quality of F against S** has five endings: better, better by less than 10 points, worse, no difference shown, inconclusive. *Worse* is printed as "Sonnet alone obeyed more rules: B% against A%".

If H1 is contradicted in any of the three ways, that is the first sentence of the final paper.

## 6. Threats to validity

### Those that favour us

1. **We test our own framework.** The people and AI agents who built it wrote the design, the verdict formula and this paper. Nobody from outside has reviewed the plan.
2. **One family of models is on every side.** AI models of one company wrote the projects, the judge, the texts for the teams, most of our notes, and this draft. The models we measure are from the same company. We would not see a blind spot that they share.
3. **The projects suit the framework.** They have about 50 rules in areas that depend on each other, with no web pages and no database. Their author was asked for rules that are hard because of how they meet, and some need two areas at once.
4. **The difficulty is adjusted to leave room for a gain.** The pilot changes a project once if P is outside 40% to 70%. If it is still outside, we stop and ask the owner. With easier work the framework might make no difference, and we would not see that.
5. **There are only two projects.** Whatever we find is about these two. A statistical claim about projects in general would need at least five (R04).
6. **An unreliable framework can look like a good one.** If F is often good and sometimes a disaster, with the same average as P, *helps* came out wrongly in 15.3% of simulated campaigns, in the worst shape we tried. It can be higher. Five runs cannot show this.
7. **Lost runs can help F.** A run lost to an outside failure is repeated, and F has more sessions that can fail. In a simulation where that saved bad runs of F more often, *helps* was wrong in 7.5% of campaigns, not 3.8% (R04). The money spent on a lost run is not in the total either.
8. **Failing early can look cheap.** A run of F that dies at once costs little, and lowers the total. R06 has a case where two dead runs turn *no claim* into *cheaper*.
9. **Some steps help only F.** A finished task of F that later work broke runs again by itself. In P the script also repeats the check of each finished task, since [#410](https://github.com/joao-oliveira-softtor/agentic-ddd/pull/410), but that check is a command that the plan of P wrote, and may see less than the tests of F. The [list of what stays different](../../superpowers/validation/2026-12-22-value-measurement/PROMPTS.md#differences-that-stay) has other differences, in both directions.
10. **Whoever wrote part of the texts knew the hypothesis.** The coordinator wrote some sentences that the teams receive, and answered the reader's list of advantages.
11. **Sonnet may write more of the code in F than in P.** Then part of a gain would come from Sonnet. We publish both shares, and a warning if they differ by more than 15 points (proposed).
12. **We do not fix the framework first, but our script helps it.** For example, it sends F the acceptance criteria that the framework leaves out of its own package. It also asks Sonnet, in F and in P, to list what must be redone, and that hides mistake 11. The other known faults stay, and they count against F.
13. **F runs in this repository's own layout,** not in the package that a user installs from npm. That package has instructions with names that an outside project does not have.
14. **The formula may change after the pilot.** The money sentence will probably change before the signature, and by then we will know how P behaves. The proposed changes make "cheaper" harder to reach. Compare the dates anyway.
15. **The code is read by someone who can recognise F** by its format. So only cheating can change a score, and the result without those findings is published too.

### Those that can hide or blur an effect

16. **The test is weak.** With a real gain of 10 points and a swing of 12, we would see *helps* in about 41 campaigns in 100. Registered reports are asked for 90. **"Inconclusive" is likely even if the framework helps.**
17. **The chances are invented.** They come from simulations. Nobody knows yet how much real runs swing.
18. **The money sentence will probably have nothing to compare,** as H2 says.
19. **The service can change during the campaign.** Drawing the order protects from slow changes. It does not fully protect if one run disturbs the next.

### What no result here will show

That the framework helps people, or other models, languages or sizes. That the code is easier to maintain, beyond one change. Which part of the framework helps. That "done" means correct.

## 7. Related work

Few sources, all primary, and opened for this draft. We say what was read. We did not search the literature systematically, so closer work may exist.

- **Fonseca and others, [An Empirical Study on the Correctness of Formally Verified Distributed Systems](https://cs.purdue.edu/homes/pfonseca/papers/eurosys2017-dsbugs.pdf) (2017).** Three systems with machine-checked proofs had 16 bugs, found by code review and testing. None was in the protocols, which were the verified part. The bugs came from wrong assumptions, mostly where verified and unverified parts meet. Two were in the specification. They conclude that verification helps, and "posits assumptions that must be tested". This is the closest to our section 2. *Read: sections 1, 3, 5 and 6, parts of 2, 4 and 8, and the conclusion.*
- **Sun and others, [Clover](https://arxiv.org/abs/2310.17807v4).** Code, description and formal annotations are checked against each other, with a verifier and a language model. On their small programs it accepted up to 87% of the correct ones and none of the wrong ones. It uses proof *while* generating code. We use it only on the measurement and on parts of the framework. *Read: abstract, section 2 and the description of the checks.*
- **Ye and others, [VERINA](https://arxiv.org/abs/2505.23135).** 189 tasks where a model writes code, specification and proof. The best model got 72.6% of the code right, 52.3% of the specifications and 4.9% of the proofs, in one try. For that model, proving was by far the hardest part. *Read: abstract and the first pages.*
- **Becker and others, [Measuring the Impact of Early-2025 AI on Experienced Open-Source Developer Productivity](https://arxiv.org/abs/2507.09089v2).** This is about other AI tools, not ours. 246 real tasks were assigned at random, with or without AI. Developers expected to take 24% less time, and took 19% more. It is why we do not trust our own impression, and why we want the order drawn. *Read: abstract, the design of the experiment and the list of what it does not show.*
- **Jimenez and others, [SWE-bench](https://arxiv.org/abs/2310.06770v3).** Models fix real issues, and tests decide. It keeps apart the tests that must start to pass and those that must keep passing. Our judge does the same with new and old rules. *Read: abstract and the first pages; [R03](r03-regression-when-a-rule-changes.md) read the part about the tests.*
- **Caughey, Dafoe and Miratrix, [Beyond the Sharp Null](https://arxiv.org/abs/1709.07339v1).** A test that exchanges labels stays valid when the claim under test is "the effect is never positive", and not only "there is no effect" (Proposition 1). Statement E8 depends on this. By our reading, counting duels meets its condition. *Read: abstract, the definition and Proposition 1, not its proof.*
- **Center for Open Science, [Registered Reports](https://www.cos.io/initiatives/registered-reports).** The format, and the demand of 90% power for tests of hypotheses. *Read: the definition, the workflow and the answer about power.*

## 8. How to repeat everything

**Without calling any AI model.** From the root of the repository, with Bun and the dependencies installed. Versions used here: Bun 1.5.0, Z3 5.5.0, Lean 4.37.1, Python 3.12.

```sh
D=docs/research/2026-12-22-value-proof
T=/path/to/a/new/folder/outside/the/repository
uv venv $T/z3 && uv pip install --python $T/z3/bin/python z3-solver==5.5.0.0
uv venv $T/np && uv pip install --python $T/np/bin/python numpy==2.3.5 scipy==1.16.3

for s in cost order reading; do bun $D/r02/$s.ts | tee $T/$s.out; done
bun $D/r02/roundtrip.ts; bun $D/r02/framework.ts
mkdir -p $T/smt && $T/z3/bin/python -I $D/r02/z3_checks.py $T/smt | tee $T/z3.out
cat $T/*.out | bun $D/r02/replay.ts            # each case the tools found, on the real code
lean $D/r02/Proofs.lean                        # 3.4 GB to install; see R02

$T/np/bin/python $D/r04/exact.py
bun $D/r06/cases.ts
for k in 1 2 3 4 5 7 8; do $T/np/bin/python $D/r06/rates.py $k; done
$T/np/bin/python $D/r06/rates.py 6 > $T/c.json && bun $D/r06/cross.ts $T/c.json

bun test test/evals-value-reading.test.ts
bun test test/evals-value-judge.test.ts        # Linux with bubblewrap, which isolates the judged code
```

Each command took from under a second to about two and a half minutes here.

**What you cannot repeat today.** The judge on the sealed projects, until they are opened. The earlier campaigns, because their raw evidence is kept outside the repository. A new campaign costs money, and the models may have changed.

**After the campaign.** Compute the order from the public random number. Compute the sentences from the published scores and costs. Compare the opened projects with the fingerprints published before. None of these needs our word.

**How to attack this paper.** Write the verdict formula from the text of [R06](r06-adversarial-review.md#the-joined-rule), without opening `rule.ts`, and look for a campaign where the two disagree. Or find a sentence of section 5.6 that would be false next to its own numbers.

## Appendix A: the 18 mistakes of H3

This is a selection. It has the mistakes in the verdict formula, in its proposed replacements, in the judge and in the framework for which we found a dated record. We chose the rows, and may have missed some. R06 lists more problems, in the notes themselves.

| # | Mistake | First record | First found by | What proof or listing added |
| --- | --- | --- | --- | --- |
| 1 | "Worth it" for a team 10 points or more worse | [#368](https://github.com/joao-oliveira-softtor/agentic-ddd/pull/368), "Wording that can mislead" | reading | the exact limit (E2). Listing only some of the scores had stopped at 21 points |
| 2 | "Less than 10 points worse" when that is false | the same text | reading | the exact limit (E3) |
| 3 | "Helps, but by less than 10 points" next to an average gain above 10 | the same text | reading | nothing |
| 4 | "Worth it" when both teams obeyed nothing | [#381](https://github.com/joao-oliveira-softtor/agentic-ddd/issues/381), first version | **a solver, perhaps**, in a simplified copy outside this repository | listing met it again on the real code |
| 5 | "No gain of 10 points or more" next to an average gain of 12 | case T05 of [#383](https://github.com/joao-oliveira-softtor/agentic-ddd/issues/383) | not recorded | nothing |
| 6 | "Worth it" when each finished system is 16.67% dearer | case T02, in #381, first version | not recorded | nothing |
| 7 | "Worth it" when both costs are zero, that is, not measured | #368, "Left" | a review; how is not recorded | listing and the solver met it again |
| 8 | "Not worth it" for a clear win of F, in an early text of the design. Fixed before it was published | commit `9cfebc1` | a review; how is not recorded | nothing |
| 9 | Code generated from a text fails the framework's own check | [#283](https://github.com/joao-oliveira-softtor/agentic-ddd/issues/283) | running one example | listing: exactly 49 of 64 cases fail (E6), and that led to the cause. Lean: the same for any length |
| 10 | A field renamed in the text never reaches the code, in silence | [R02](r02-proof-mechanisms.md), now [#395](https://github.com/joao-oliveira-softtor/agentic-ddd/issues/395) | running one example | nothing |
| 11 | When a rule is rewritten and keeps its name, its task still counts as done | the [design](../../superpowers/specs/2026-12-22-value-measurement-design.md), section 2; now [#396](https://github.com/joao-oliveira-softtor/agentic-ddd/issues/396) | reading | nothing |
| 12 | A task with nothing to check counts as done with no test | R02, now #396 | running one example | nothing |
| 13 | The same meaning, written in another order, counts as another specification | R02, row 12 of its table | running one example | nothing |
| 14 | If the order is drawn and a win is still "37 duels of 50", luck gives a win in up to 11.72% of cases or more, not about 5% (E7) | [R04](r04-inference-for-ten-blocks.md) | **listing** | found it |
| 15 | The limits of rows 1 and 2 do not hold with the 1,024 exchanges: a team 29.6 points worse gets through | [R06](r06-adversarial-review.md) | a review; the case came from a search | nothing. The proof was right, about another formula |
| 16 | A formula proposed for the money finds "20% cheaper" between equal teams at the same price, in 12% to 37% of campaigns | R06 | simulation | nothing |
| 17 | The judge missed 2 broken systems of one project | [sealed projects](../../../evals/value-sealed/README.md), step 5 | breaking the code on purpose | does not apply |
| 18 | The judge missed wrong thresholds in 10 rules | the same log, step 7 | breaking the code on purpose; a reviewer found the last 3 | does not apply |

For row 13, R02 says that every case was listed. Its script compares one pair, so we count it as an example.

## Resumo em português

**Rascunho de 23/12/2026. O experimento ainda não rodou, e o dono do projeto ainda não aprovou este plano.**

**A pergunta.** O `agentic-ddd` é um framework para construir software com modelos de IA. Um modelo caro (Sonnet) declara as regras do negócio num formato fixo. Um modelo barato (Haiku) escreve o código. O resultado é melhor do que entregar ao modelo barato um plano em texto comum? Ainda não sabemos. Nenhuma medição anterior deste projeto responde.

**Como vamos medir.** Quatro equipes de modelos constroem os mesmos dois sistemas, cinco vezes cada um, e depois recebem um pedido que muda algumas regras. Um programa juiz, que nenhuma equipe vê, conta quantas das cerca de 50 regras cada sistema obedece no final. Cada construção, com a mudança incluída, é uma rodada. São 40. "Ponto" é um ponto percentual dessa nota. "Sistema completo" é o que acerta todas as regras depois da construção e de novo depois da mudança.

**As três hipóteses, e o que derruba cada uma.**

- **H1, a principal:** com o framework, o Haiku obedece a mais regras do que com um plano em texto, com pelo menos 10 pontos de vantagem. Cai se o plano for claramente melhor, ou se os números não combinarem com uma vantagem de 10 pontos. Se os números não decidirem, a resposta é "inconclusivo", e isso não conta a favor.
- **H2, o dinheiro:** um sistema completo feito com o framework custa no máximo 80% de um feito pelo Sonnet sozinho. Cai se custar mais que isso, ou se só o Sonnet completar sistemas. Se o framework completar menos sistemas, também não vamos dizer que é mais barato. Esperamos que ela caia ou fique sem resposta. Pela nossa estimativa os dois custam quase o mesmo, e talvez quase nenhum sistema fique completo.
- **H3, sobre o método:** provas formais (programas que conferem uma afirmação para todos os valores possíveis) acham erros que os testes não acharam. **Hoje ela quase não tem apoio.** Listamos 18 erros já encontrados no framework, no juiz e na fórmula do veredito, que é a conta que transforma notas e custos numa frase como "ajuda". Um deles tem como primeiro registro o resultado de um programa de prova. De outros dois, do mesmo lote, não se sabe. Outro foi achado testando todos os casos possíveis, o que contamos à parte. O que a prova fez bem foi medir um erro já conhecido: a fórmula atual pode dizer "vale a pena" com o framework quase 25 pontos pior que o Sonnet sozinho. Daqui para a frente, H3 cai se aparecerem erros novos na fórmula e nenhum for achado primeiro por prova. Se a prova não rodar, H3 não foi testada.

**O ponto central: "validado" pode querer dizer três coisas.**

1. *A fórmula do veredito é coerente.* Quem mostra isso é a prova, ou a lista de todos os casos. Não diz que a fórmula é a certa.
2. *O código segue a fórmula.* Quem mostra isso é o teste, e só para os casos que rodaram.
3. *O framework tem efeito.* Só o experimento mostra, e só para estes dois projetos.

Uma prova perfeita da fórmula não diz nada sobre o framework ajudar.

**O que mais pesa contra o resultado.** Nós medimos o nosso próprio framework. São só dois projetos, num formato que combina com ele. Modelos de uma só empresa escreveram os projetos, o juiz e este texto, e os modelos medidos são da mesma empresa. Um framework que às vezes falha feio pode parecer bom. E o teste é fraco. Em simulações com ganho real de 10 pontos, em que as notas de uma mesma equipe variam uns 12 pontos, só apareceu "ajuda" em cerca de 41 de cada 100 experimentos. "Inconclusivo" é provável.

**O que falta do dono.** Responder a sete perguntas do [ADR-0017](../../adr/ADR-0017.md), como "o que conta como sistema completo?" e "a ordem das rodadas será sorteada?". Autorizar o piloto, que é um ensaio pequeno para acertar a dificuldade. Depois dele, aprovar os números finais. A fórmula do dinheiro deve mudar antes dessa aprovação. O texto de cada desfecho, inclusive dos ruins, já está escrito na seção 5.6, em inglês.
