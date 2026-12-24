# Measuring the value of the framework: the same work with and without it (#359)

Status: DESIGN, not signed. Part of #359 (under #307). Every number marked **(proposed)** waits for the owner. Nothing here has run.

## Summary for a reader who does not program

Is the framework worth using? Four teams of AI models build the same two small systems from the same written requirements, and then receive the same request to change some rules. A judge that no team sees counts how many of the rules each finished system obeys.

| Team | Who plans | Who writes the code | Uses the framework |
| --- | --- | --- | --- |
| **F** Framework | Sonnet, the more expensive model | Haiku, the cheap model | yes |
| **P** Plan | Sonnet | Haiku | no: a plan in ordinary text |
| **S** Sonnet alone | Sonnet | Sonnet | no |
| **H** Haiku alone | Haiku | Haiku | no |

The score is **the share of the rules in force that a system obeys at the end, after the change**. Each team builds each system five times, because the same model does better on one day than on another. The result is always published as two sentences, by rules fixed before we start:

1. **Does the framework help? (F against P.)** Same models, steps and limits; the difference is the framework, with the reading and the checks it brings. The answer is **helps**, **does not help** or **inconclusive**.
2. **Is it worth it? (F against S.)** Can the pair with the cheap model match the expensive one, for clearly less money?

H is there to show what the cheap model does with no help. Two warnings: if the framework gains only 10 points in 100, there is about an even chance of ending with no answer (section 4); and the authors of the framework run this test (section 3 says how we limit that).

**What the owner decides, and when**

| When | Decision |
| --- | --- |
| Now | Whether this is the right measurement: P as the opponent, two projects, five runs. Building the tools calls no measured model |
| Before the pilot (task 9) | The pilot, up to US$ 60, a new access token, and the two security limits of section 6. **Answered on 2026-12-23:** authorized up to US$ 60, with the limits accepted, Sonnet alone in the pilot, and Sonnet 5.6 in the pilot and in the campaign. It has the same prices as the Sonnet 5.5 of cycle 24, but its use of tokens was never measured here, so section 7 is still an estimate made with 5.5 |
| After the pilot (task 10) | Every number marked "(proposed)", and the campaign, up to US$ 200 (proposed) |
| At the end | Revoking the token, and whether 0.9.0 is published as it is, changed or held |

## 1. What already exists and why it does not answer

A "cycle" is one of the measurement campaigns this repository has already run or prepared.

- **Cycle 22** (built, never run) gives both sides the same skeleton, whose decorators already contain the rules (`@Invariant`), and starts each item with its neighbours ready. It hides the skill, the packet and the brief from the control, not the specification. It measures "brief and checks in the loop", with Sonnet only. Its items are close in size to those of cycle 24, where both models had all the counted items right, so it would probably end at the maximum too.
- **Cycle 24** had the framework on both sides, and hand-written declarations whose cost nobody measured.
- **Reused from cycle 22:** the control with an "inconclusive" zone and the offline rehearsal with a scripted model. Its prompt mode and `controlMetrics` need a fixed list of items, which a project built from zero does not have.

## 2. The four arms

The starting idea was F against "Haiku alone" and "Sonnet alone". That is not enough: if F beat Haiku alone, the reason could be that Sonnet read the requirements first, with or without a framework. **P separates the framework from the planning.**

Each run has two stages, *build* and *change*. No arm hears of the change before the build is over. Both stages have the same steps:

| Step | F | P | S and H |
| --- | --- | --- | --- |
| 1. Prepare | Sonnet writes the domain in the business language, one `.agentic` file; the harness makes the code and the proposal from it | Sonnet writes the shared code it wants and one file per task | one session does all the work, tests included |
| 2. Work | Haiku, one session per item: its tests, its body and, for now, `src/app.ts` (#419 gives the tests and the wiring sessions of their own) | Haiku, one session per task | (in step 1) |
| 3. Own check | `verify --item` | typecheck and the task's own test command | (in step 1) |
| 4. Second look | Sonnet, new session: reads requirements, code and test results, corrects the text, lists what to redo; the harness makes the code again | the same, on the plan, and it may correct code and tests | the same model, new session: compares the work with the requirements and fixes it |
| 5. Redo | Haiku: what is unfinished or listed | the same | (in step 4) |

**The same rules for F and P in steps 2, 3 and 5:** the check runs whatever the model answers, except "blocked"; a failed check gives one correction, with its output; "blocked" gives none and waits for step 4; work that depends on something unfinished also waits; a finished task or item whose check no longer passes, because later work broke it, runs again without being listed; what is unfinished after step 5 stays so, and the judge scores the system as it is.

**From the text to the code, only in F (#418).** The owner decided on 2026-12-23 that what is measured is the business language: Sonnet writes only `src/system/domain.agentic` and `work/redo.txt`, and reviews. The rest that it writes in the project is undone, and the number of files is in the record; the code that exists is read-only for it, so an attempt to alter it fails and is not counted. After each of its long sessions the harness runs, in the closed area, `generate --allow-remove`, `compile --draft-change`, a fixed text in `## Motivo`, and `compile`; only the files that these commands write come back, and only if all of them end well.
- An error goes back to Sonnet, in at most 2 short sessions **(proposed)** after each long one. So does a warning that asks for code by hand (`code is missing`, `not compared with the text`), because nobody writes it. When the sessions or the time end, the run goes on with the last code that was made, and the second look is told why.
- The bodies that went away because the text no longer has their method or class are counted in the record.
- A field or a parameter that changes reopens no item, and neither does a rule or a `uses` that is taken out, though a test may still name it. So the harness then runs the typecheck and looks for those tests. An item with an error in its code or in its tests runs again, and Haiku is told the error; what is of no item goes to the second look.
- An item whose code does not load, after its correction, is put back as it was: it would stop all the others, and nobody else may correct it.

**Who writes the rules.** In P, Sonnet declares shapes, types and field validation, and leaves the other rules to Haiku. In F it writes no code: field validation is a rule like the others, and its share of the code is zero. The harness publishes, for F and P, how much of the final code inside function and method bodies (tests and the wiring file apart) came from a Sonnet session. If the two shares differ by more than 15 points **(proposed)**, the first sentence adds: "part of the difference may come from Sonnet writing more of the code in F" (or in P). The outcome does not change.

**Coordination.** In F and P a script passes the work along, with no model call. A person whose Claude session coordinates would pay more than we measure. Everything Sonnet does to declare, compile, review and repair is counted.

**Same for the four:** `docs/requirements.md` (prose) and `src/contract.ts` (section 3), both read-only; a starter with TypeScript, Zod, `bun test` and typecheck; `bun run smoke`, three sample calls, so that nobody loses for wiring; the tools of cycle 24 (read, search, edit, shell); no `CLAUDE.md` or `AGENTS.md` loaded by the CLI, not even the ones the framework writes for F (the owner's decision of 2026-12-23); Sonnet 5.6 (`claude-sonnet-5-6`, chosen by the owner on 2026-12-23) at `medium` effort and Haiku 5.5 with none; and the sentence that hidden tests will call the contract and only behaviour counts.

**Only in F:** the project layout that `skills:example` creates, with `src/` in place of `app/` and without the sample domain, its test-title rule and its `AGENTS.md` text: the framework from the measured commit, its `skills/agentic-ddd` installed, and an `agentic.config.ts` with one module, `system`, whose text has only its first line. The prompt says to read the guide of the language that comes with the skill. We do not use the npm package: the skill inside it names `@agentic-ddd/*` and `bun run agentic`, which an outside project does not have, so we would be measuring that mismatch. The first sentence of the result says "in this repository's layout, not the npm install".

**What Haiku may write:** in F, the item's file, any test and `src/app.ts` (`references/manager.md` is stricter: only the body; other edits in that file are kept and judged); in P, anything under `src/`.

**Limits (proposed), equal for all:** 60 min per long session, 10 min per item, task or correction session, 180 min for the build and 90 for the change. There is no cap on items or tasks, because the framework fixes F's number and P chooses its own.

**Fairness of the arms without the framework.** A separate agent writes the prompts of P, S and H, told to make those arms as strong as it can within the steps above. Another, who does not know what we expect, lists every advantage it sees among the four prompts. The coordinator fixes each one or says why not, and the list is published. No prompt changes after the pilot, except for a defect that stops a session from running.

**Asymmetries that remain:** F reads the guide of the language and the generated files, inside its cost, and can open the skill's three sample skeletons; Sonnet corrects code and tests in P and cannot in F; F has the framework's checks and P only its own, which is what we measure; S and H keep the whole project in one session, while F and P restart per item; and the models have probably seen many plain TypeScript projects and none with this framework, as a new user's model would.

**Known flaws of the framework.** None is fixed first; each can only lower F's score. The text language does not declare adapters or use-case rules yet (#275, #276); the projects have no infrastructure, and a rule can be on a method.
- **#351:** the criteria of a change that was archived are missing from the packet; the script sends them along, as `references/manager.md` tells the manager to.
- **#355:** if Sonnet forgets a `uses`, Haiku tends to return the item (8 of 8 attempts in cycle 24). Step 4 can fix it. We count how often it happens.
- **A changed rule that keeps its ID** leaves an implemented item `done` for `next` (from reading `src/compiler/state.ts`, not executed). So the prompt of the change stage asks Sonnet, in F and P, to list what to redo.

## 3. The projects and the judge

**Two projects (proposed)** from different business areas, so the answer does not hang on one lucky subject. Each has about 50 rules in force at the end (enough for one rule to weigh only 2 points), in three areas that depend on each other, at least 10 crossing areas. The change request alters some existing rules and adds others.

**The contract** is one function, `createApp()`, that returns named operations taking and returning plain data. It lists names, fields and error codes, and does not say when each error applies. Time arrives as a field of each call. There is no HTTP or database, which the framework does not describe. The change request brings its own version.

**Who writes what,** to reduce the bias of our being the authors. The agents start in an empty folder outside this repository:

| Piece | Author | Knows about |
| --- | --- | --- |
| Requirements, contract, three sample calls, change request; about 15 of the 50 rules form a pack that can come out, and another pack of 15 waits outside | agent A | nothing of the framework, the arms or the question; told only the size and the subjects to avoid (those of this repository) |
| Judge: the cases of each rule, marked build, final or both | agent B | only A's documents |
| Reference solution, after the build and after the change | agent C | only A's documents; never sees the judge |
| Broken variants: the final reference with one rule wrong, one per rule | agent D | the documents and the reference |

We only check counts and coverage. Where the judge and the reference disagree, A decides what the text meant and rewrites the sentence. This happens before any arm runs, and every edit is published. **The measured commit of the framework is fixed before A starts;** a later change to `src/` or to the skill needs new projects. The authors and the measured models come from the same company, so a shared blind spot is possible.

**The judge is ready when:** both references obey every rule; each broken variant loses its rule and at most 2 others **(proposed)**, so one mistake does not sink the score; systems that are empty, refuse everything or accept everything score at most 10% **(proposed)**; and two readings of the same system agree. A rule is obeyed only if all its cases pass, and each has a case where it must act and one where it must not.

**The judge runs outside the judged code.** For each rule, a small driver loads the submission in a closed area, with no network, the project read-only and 10 seconds **(proposed)**, so a hang costs one rule. The harness compares the answers in its own process, with identifiers drawn for each run, as cycle 23 did for Python (`p0-oracle.ts`). The judged code never has the expected answers, so the forging of #318 cannot change a score.

**The projects stay sealed.** This repository is public and the models have network access. Requirements, judge and solutions stay outside it until the last run ends; the pre-registration carries only their fingerprints (SHA-256). The rehearsal in CI uses a small public sample that is never measured.

## 4. How the result is read

> **Replaced (2026-12-22, #381).** The rule is now the table in [`rule.md`](../validation/2026-12-22-value-measurement/rule.md), proposed and not signed, for the reasons in [ADR-0017](../../adr/ADR-0017.md). The text below is what the reader did before; where the two differ, the table is right.

**Duels.** In each project we compare every F run with every P run: 5 × 5 × 2 projects = 50 duels. The higher score wins and a tie is half for each.

**First sentence, F against P (proposed), in this order:**

1. **Inconclusive** if any F or P run is missing (section 6).
2. **Helps:** F wins at least **37 of the 50** duels, its average is at least **10 points** above P's, and it is not below P in either project. If P also wins 37 with the head start of rule 3, the two counts disagree: inconclusive.
3. **Does not help**, always with one of three endings. The *head start* means: add 10 points to every P run and count the duels again.
   - **"it harms":** P wins at least 37 of the 50 with no head start, and its average is above F's;
   - **"it helps, but by less than 10 points":** F wins at least 37, but with the head start P does. The gain is probably real, and small;
   - **"no gain of 10 points or more":** with the head start P wins at least 37, and neither of the above holds.
4. **Inconclusive:** anything else.

The last two endings need room to improve: with P averaging above **85%** in either project, a 10-point gain would hardly fit, so the outcome is inconclusive.

**Second sentence, F against S (proposed).** The same duels, now between F and S. **Not shown** if any F or S run is missing. Otherwise, in this order:

1. **Better than Sonnet alone, at X% of its cost:** F wins at least 37 of 50, averages at least 10 points more and is not below S in either project.
2. **Not worth it:** S wins at least 37 of 50. If F costs at most **80%** of S and wins 37 with a 10-point head start, it adds "but cheaper, and less than 10 points worse".
3. **Worth it:** F costs at most 80% of S per run and wins at least 37 of 50 with a 10-point head start, so it is not 10 points worse.
4. **Not worth it:** F costs the same as S or more, and does not win 37 of 50.
5. **Not shown:** anything else.

This sentence always says "with scripted coordination". A session cut by the time limit has only part of its cost measured. The cost is used if the missing part cannot change the answer (it can only make that arm dearer); otherwise the answer is "not shown". X is then printed as "at least", "at most" or "not fully measured". Both sentences are printed with the averages and the number of duels won.

**Where the numbers come from:**

- **37 of 50.** If the framework made no difference, any order of the five F and five P runs of a project would be equally likely. Counting all the orders, 37 wins or more happen by luck in 4.5% of cases, about 1 in 22 (36 or more: 6.1%).
- **10 points and 80%** are choices, not calculations. We think few people would adopt a framework for less than 5 rules in 50, or accept two models in place of one to save less than a fifth.
- **Five runs.** 20,000 simulated campaigns per cell, with P at 60%. The columns say how much the runs of one team swing: about two in three fall within that distance of the average. We do not know the real swing.

| True gain of F | Swing of 6 points | 12 points | 18 points |
| --- | --- | --- | --- |
| 0 | does not help 94%, helps 0% | does not help 48%, helps 2% | does not help 27%, helps 4% |
| 10 points | helps 51%, does not help 4% | helps 42%, does not help 4% | helps 26%, does not help 4% |
| 15 points | helps 97% | helps 76% | helps 48% |
| 20 points | helps 100% | helps 94% | helps 69% |

The rest of each cell is almost all "inconclusive". If 1 run in 10 collapses to zero, "helps" at 15 points and a swing of 12 falls from 76% to 50%. With 6 runs instead of 5 it would be 81%, and with 4, 65%.

**Secondary numbers, with no threshold:** rules obeyed after the build; rules obeyed after the build, still in force, and broken at the end; systems with every rule right; cost and time per run, by model and step; F against H by the same count; and how many rules are wrong in F runs where `verify`, run by the harness after each stage for every change of that stage, said `done` at the end. Cost is the equivalent API price of `evals/pricing.json`; the runs use a subscription.

## 5. Difficulty: a pilot before signing

The pilot runs P four times and H once on each project. F does not run on these projects before the signature, so nobody can adjust them, or F, to each other. F and P also run once on the public sample, only to see that the sessions work.

- **Target (proposed):** P between 40% and 70%, which leaves room for 10 points and avoids the top. Agent A wrote two packs of about 15 rules (section 3): too easy, the one outside goes in; too hard, the one inside comes out. The judge is checked again and the pilot runs once more on that project. Still outside: stop and ask the owner.
- **Swing:** if P swings by more than 12 points, the number of runs goes back to the owner. Eight runs give a rough idea: a real swing of 18 can look like 12.
- The pilot changes only the level, never the wording of a rule. A rule every run misses is listed, not edited.
- No pilot run enters the result. It is published with it.

## 6. Running it

As in cycle 24 unless stated here.

- **Order:** 40 runs in 10 blocks. A block has the four arms on one project; projects alternate and the order inside the block rotates, so a change in the service hits the arms alike.
- **Isolation:** the closed area of cycle 24 (bubblewrap), with the workspace, the CLI, Bun and the system folders. The framework is mounted only in F, from one copy at a fixed path, kept until the judge ends.
- **Fixed versions:** one CLI version for the campaign, its fingerprint checked on each run. The exposure of the token was measured only on 2.1.354; another version needs that measurement again.
- **Token** (the key to the owner's subscription): new, only for the pilot and this campaign, in a file only the operator's user can read, outside the repository and the run folder. The evidence is searched for it before anything is published. At the end the file is deleted and the owner revokes it.
- **Two security limits need the owner's acceptance again.** A model that tried on purpose could read that key and send it out, and could reach other programs open on the machine. The command searches of cycles 23 and 24 found no attempt to read it; such a search can miss one.
- **Outside failure:** only the causes in a closed list that the harness detects by itself (error codes of the service, the subscription limit, the machine stopping). That run starts again, once. Anything else is scored. More than 2 in one arm **(proposed)**: stop and ask.
- **Budget:** above the limit the campaign stops and asks the owner; stopping there means "inconclusive". A session cut by time counts as twice its measured cost **(proposed)** for this check.
- **Scores stay closed.** The operator sees only status and cost; the judge runs after the last run.
- **Submissions are read first.** Before the scores open, a separate reader looks at the 40 systems and the recorded commands. The reader gets no names, but **can recognise F by its decorators**, so the list that changes a score is short: code that detects the driver or contains the judge's answers, and a command that names or reaches this campaign's judge or the sealed files. A finding cites the lines, and a second reader confirms it. That run then counts as 0% in the official result, and the count without this is published next to it. Anything else odd is listed and changes no score.
- Nothing changes after the signature: no rule, case, threshold or prompt.

## 7. Cost and time

Cycle 24 gives US$ 0.080 per Sonnet item (28 items, US$ 2.23) and US$ 0.0084 per Haiku attempt (32 attempts, US$ 0.27). No long session was ever measured here. The rest is an estimate at the same prices, assuming for a Sonnet build 80 turns with 60 thousand tokens in view and 50 thousand written, and less for the other steps:

| Arm | Build | Second look | Change, with its second look | Per run |
| --- | --- | --- | --- | --- |
| S | 1.4 | 0.5 | 1.2 | about US$ 3.1 |
| F | 1.2 + 0.2 of Haiku | 0.5 | 1.2 | about US$ 3.1 |
| P | 1.0 + 0.2 of Haiku | 0.5 | 1.1 | about US$ 2.8 |
| H | | | | about US$ 0.5 (0.3 to 1.1) |

- **Campaign:** 10 blocks × US$ 9.5 = about **US$ 95**; half to double is US$ 48 to 190. Stop at **US$ 200 (proposed)**.
- **Pilot:** about US$ 39 with Sonnet alone, or US$ 75 if both projects are adjusted. Stop at **US$ 60**, authorized on 2026-12-23: adjusting both would stop and ask.
- **Time:** from the speeds of cycle 24, about 80 minutes per block, 14 hours in all; half to double is 7 to 28.
- By this estimate F costs **as much as Sonnet alone**, because the expensive model writes the declarations. "Worth it" is then unlikely unless F beats the estimate. That would be a finding, not a defect of the measurement.
- Not included: the agent sessions that build the tools and write the projects. They use the owner's subscription like any other work here, and we have no estimate of them.

## 8. What is reused and what is built

**Reused:** the Claude adapter, which works outside `evaluateImplementation` when the request says what is writable; the closed area (`sandboxCommand`, with the framework mounted or not); `deriveCost`; the scripted adapter; `orchestrate()`, which takes other executors and gates and can use Haiku only; `renderBrief`; and `parseProposal` for the criteria.

**Built:** the driver and the judge, the starters, the runner of the two stages, F's gates inside the closed area (those of `orchestrate-ports.ts` run outside it), the campaign driver and the reading. The output limit of a session (8 MiB, a constant in `process.ts`) becomes a parameter. **Not touched:** `src/`, the skill, `evaluateImplementation` and the earlier campaigns.

**Left out: item by item, with and without (cycle 22).** The models would cost about US$ 2, but it needs a new signature, a runbook that does not exist and a rehearsal on the current commit. It would probably end "inconclusive", and says nothing about Haiku. The promise "the same tasks for Haiku, with and without the framework" is kept by F, P and H on whole projects.

## 9. What the result will not prove

Even if it is favourable:

- that it holds for other sizes, subjects or languages, for existing code, or for people: these are two invented projects of about 50 rules, in the shape the framework was made for (areas that depend on each other, no HTTP or database);
- that it holds for other models, or for the next version of these;
- that it holds for who installs from npm, where the skill names things the project does not have;
- anything about the operators, the runtime or the MCP servers, nor about declaring a domain with decorators by hand;
- that the code is easier to read or maintain, beyond one change made right after the build;
- which part of the framework helps: declarations, briefs, checks and skill are measured together;
- that `verify` `done` means correct (#274, #318).

## 10. Tasks

Each task is one PR with its own issue, under #359. Tasks 1 to 7 call no measured model.

### Task 1: the judge outside the process

Driver, line protocol, case format, the format of a run's record, and the public sample with its cases. **Depends on:** nothing. **Proves:** the correct sample obeys every rule; each broken one loses its rule; empty, refuse-all and accept-all stay within 10%; a submission that hangs, prints fake answers or exits early loses rules and does not stop the harness.

### Task 2: the starting projects

The common starter and F's. **Depends on:** 1. **Proves:** the trees differ only as section 2 says; the closed area of the other three has no file of the framework; inside it, `smoke` and typecheck run in the four, and `compile` runs in F after a module is declared.

### Task 3: the runner, for S and H

Sessions, limits, the two stages, the second look, a copy of the project after each session, cost and time. **Depends on:** 2. **Proves:** with the scripted model, both arms go from start to end; a session that times out ends as section 2 says; the change request is absent during the build.

### Task 4: the runner, for P

The task files (`work/NN-name.md`, with the lines `depends:` and `check:`), the list to redo (`work/redo.txt`, used by F too), the correction, and the share of lines from Sonnet. **Depends on:** 3. **Proves:** each rule of "the same rules for F and P", one test each.

### Task 5: the runner, for F

`orchestrate()` with Haiku only and gates inside the closed area; the archived criteria sent with the brief; a brief or packet that cannot be made leaves the item unfinished instead of stopping the run (`orchestrate()` throws, so it is called item by item); `verify` for every change after each stage; the #355 count. **Depends on:** 4. **Proves:** the same tests as task 4; an item listed for redoing runs although `next` does not list it; no submitted code runs outside the closed area.

### Task 6: the reading

Scores, duels, the two sentences, the secondary numbers, the count without the readers' findings and the check of the fingerprints. **Depends on:** 1. **Proves:** the 37 comes from counting every order; one example of each outcome and ending of both sentences, at the limits; every possible input gets exactly one outcome; a missing run and a cost measured in part give what section 4 says.

### Task 7: the campaign driver, the prompts and the offline rehearsal

Order, replacement (the causes are read from the raw output, because the adapter gives one message for every service error), budget stop, CLI fingerprint, the export for the readers; the final prompts and the published list of advantages. **Depends on:** 5 and 6. **Proves:** the four arms go from start to reading on the sample with no model call; a test holds the prompts to the published text.

### Task 8: the sealed projects

The work of agents A to D, outside the repository. The PR has the fixed commit, the counts, the fingerprints and the log of the checks. **Depends on:** 1; can run next to 2 to 7. **Proves:** every condition of "the judge is ready", for both projects and with each spare pack.

### Task 9: the pilot

**Depends on:** 7, 8, the token and the owner's decisions listed at the top. **Proves:** that P has room to improve; gives the real cost and a rough swing.

### Task 10: pre-registration and runbook

Every number of this document in its final value, in the format of cycle 24. **Depends on:** 9. **Proves:** a test compares the text with the configuration and the reading code. The owner signs here.

### Task 11: the campaign and its result

**Depends on:** 10 and the token. **Proves:** the answer. The PR publishes the two sentences, the scores, the review of the submissions, the pilot and the projects, now open.
