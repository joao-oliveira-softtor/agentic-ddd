# Pre-registration: several contexts (`biblioteca`), cycle 24 (#340, part of #307)

Status: SIGNED by the owner on 2026-12-22. The owner's literal answers are in #349.

Date: 2026-12-22

This file is versioned before any real run. The campaign produces a measurement; the decision is the owner's. The first real run waits for this authorization on `main`, the green CI of the `sourceRef` commit and the token. Until then the only run allowed is the offline rehearsal in `test/evals-contexts-campaign.test.ts` (scripted adapter, no network, no cost). The same test checks this text against the eight manifests, the index and the constants of `scripts/evals/biblioteca-reading.ts`. The steps of a real run are in `RUNBOOK.md`, next to this file.

Authorization (owner, 2026-12-22; the answers are quoted without the label "(Recomendado)" that all but the first carried; #349 has them in full):

- Thresholds: "Mais rigor no balcão". `deskGap` goes from the proposed 1 to 0; the question listed the five thresholds, and the other four stay as proposed.
- Size and budget: "US$ 10". The question stated 8 runs, at most 14 calls each, 112 in total, one correction per item, 10 minutes per call and 200 minutes per run.
- Rules: "Assino as cinco". (1) A rule is correct or wrong only when the base case passed (section 3). (2) A timeout on the delivery does not void the result, but stops the campaign to ask the owner about the cost (section 4). (3) What counts as tampering, (4) a finding takes the acceptance away and the corrected count is done by hand, next to the automatic one, and (5) only accepted submissions are read (section 6).
- Security limits: "Aceito os dois", for this campaign (section 7).
- Four more points, asked in one question: "Assino, com busca extra".
  - `costRatio` compares the `cheap` figure, which favours Haiku; the other figure is published next to it, and cost does not change the result (section 3).
  - A verifier command or the judge that passes 120 s, or is killed from outside, counts against the model unless an incident was recorded in time (section 3).
  - An error that only the private judge sees gets no second attempt (section 5).
  - A submission can forge the per-item verification (#318), with no final certification here, and a model could fetch the judge and the reference solutions from this public repository without leaving a trace in the submission (section 7).
  - The extra search: the operator searches the recorded commands (section 6).
- Operator and token: the coordinator (the agent session that coordinates this work) operates the campaign, as in cycle 23, with the same token, in a file that only the owner's user can read. The file is deleted and the token revoked after both campaigns.
- Measured commit: `sourceRef`, set by the coordinator (section 1).
- Not mentioned in the questions, and kept as proposed:
  - The other known limits of section 7: the two groups of rules may differ in difficulty; the definitions and method names can be read in other legitimate places; the executor can end its own CLI (#326).
  - The details of the outside-incident rule and the stopping rules (as in cycle 23), the other reasons to be inconclusive, the order of the runs and `skillTimeoutMs`.
  - The detailed list of what counts as tampering, and leaving the rule states of an invalidated use case out of the corrected counts (section 6).

## 1. Question, arms and items

When a use case depends on rules that another context owns, does Haiku implement the project's items, with Sonnet as the reference?

| Arm | Configuration | Model | Effort | Input |
| --- | --- | --- | --- | --- |
| Haiku | `haiku-brief` | `claude-haiku-5-5` | none | `brief`: the harness's per-item brief |
| Sonnet | `sonnet-medium-brief` | `claude-sonnet-5-5` | `medium` | `brief`: the harness's per-item brief |

Both arms: `benchmark: biblioteca`, `adapter: claude-cli`, `authentication: oauth-token`, `skillDatasets: []`, `repetitions: 1` and `concurrency: 1` per manifest. `sourceRef` is `9e9bdcc99063f9192e531dd33bf19a1b5845dbab` in the eight manifests.

Seven items in three contexts:

| Context | Items | Counted in |
| --- | --- | --- |
| `acervo` | `entity:Exemplar`, `method:Exemplar.podeSair` | single context |
| `socios` | `entity:Socio`, `method:Socio.impedidoEm` | single context |
| `emprestimos` | `entity:Emprestimo` | single context |
| `emprestimos` | `usecase:emprestar_no_balcao` (the desk) | desk |
| `emprestimos` | `usecase:emprestar_para_entrega` (the delivery) | delivery, in no threshold |

**The pair.** The two use cases have the same structure and the same four rules: F1 refuses a blocked member and F2 a copy that may not leave (both owned by other contexts); L1 limits the open loans and L2 refuses a copy already lent (both local). They differ in name, channel and declaration. The desk declares the neighbour methods in `uses`, so its brief carries their names and the owners' rules. The delivery declares only the ports, so its brief carries neither.

**Condition.** Each item starts with its neighbours already implemented by the reference solutions (body and test). The result is stated "item by item, with the neighbours ready", and never as "implements the whole project". There is no `verify 0001` in a run. The numbers are not comparable with cycle 23 (another project, another input).

Already decided by the owner on 2026-12-22, about the design and not about any number below: the small library project, the neighbours ready, and the same judge with every accepted submission read. The definitions live only in the owner context (manager).

## 2. Numbers

The last column says where the owner signed each number.

| Number | Value | How it was computed | Proposed by | Signed in |
| --- | --- | --- | --- | --- |
| Repetitions per configuration | 4 | 7 items x 4 = 28 item-runs per arm, 56 in both | manager | #349, 2026-12-22 |
| Calls per run | 14 | 7 items x (1 attempt + 1 correction); `maxInvocations` | manager | #349, 2026-12-22 |
| Calls per arm | 56 | 14 x 4 runs | manager | #349, 2026-12-22 (half of the 112) |
| Calls in total | 112 | 56 x 2 arms | manager | #349, 2026-12-22 |
| `maxCorrectionsPerItem` | 1 | as cycle 23 | manager | #349, 2026-12-22 |
| `implementationTimeoutMs` | 600000 | 10 min per call, as cycle 23 | manager | #349, 2026-12-22 |
| `skillTimeoutMs` | 120000 | as cycle 23; no skill case runs here | manager | not asked: nothing here uses it |
| `totalTimeoutMs` | 12000000 | per run: 14 x 10 min + 60 min | manager | #349, 2026-12-22 |
| `singleContextGap` | at most 2 | Haiku below Sonnet on the 20 single-context item-runs (5 items x 4). The 2026-12-14 rule "tolerate 1 item below Sonnet" was made for 8 | manager | #349, 2026-12-22 |
| `deskGap` | at most 0 | Haiku below Sonnet on the 4 desk item-runs: it may not be below. With only 4, a single chance error changes the conclusion | the manager proposed 1; the owner chose the option with 0 | #349, 2026-12-22 |
| `sonnetSingleContext` | at least 18 | Sonnet accepted of the 20; below it the project is not fit to measure | manager | #349, 2026-12-22 |
| `sonnetDesk` | at least 3 | Sonnet accepted of the 4 desk item-runs; same reason | manager | #349, 2026-12-22 |
| `costRatio` | at most 0.5 | Haiku over Sonnet, cost per accepted item of the 6 threshold items; signed in cycle 23 for another base | manager | #349, 2026-12-22 |
| Budget | US$ 10 | equivalent API price (the run uses a subscription). Estimate about US$ 3, about US$ 6 at the call cap: extrapolated from simpler items, it can be exceeded | manager | #349, 2026-12-22 |

The estimate: 28 item-runs per arm at about US$ 0.098 per item for Sonnet (cycle 21, `a0-sonnet-medium`, cost per accepted item in its `aggregate.json`) is about US$ 2.7; at about US$ 0.012 for Haiku (two items, US$ 0.0133 and US$ 0.0098, in a comment on #36) about US$ 0.3; together about US$ 3. With every item corrected once (56 calls per arm) it doubles: about US$ 6.

Order of the runs: `haiku-r1`, `sonnet-r1`, `haiku-r2`, `sonnet-r2`, `haiku-r3`, `sonnet-r3`, `haiku-r4`, `sonnet-r4`, one at a time.

## 3. Metrics

An attempt is **accepted** when the framework's gates, the model's own tests and the private judge pass, the change stays inside the item, and the model answers `done`. Reported per arm (`aggregate.json`):

- Acceptance on the first and on the last attempt, per item and per group (single context, desk, delivery).
- The state of each rule (F1, F2, L1, L2) in each use case, on the **first** attempt.
- Two comparisons of those states: boundary (F1, F2) against local (L1, L2) within each use case, and desk against delivery. Descriptive only.
- Input tokens of each accepted attempt (uncached input + cache write + cache read). No threshold.
- Turns, corrections, timeouts, and cost per accepted item (`evals/pricing.json`, labelled `derived`). `costRatio` compares the `cheap` figure: it prices at the lower tier the CLI's auxiliary calls and also the Haiku output of requests above 100 thousand tokens, which favours Haiku (in one example computed in the review, one Haiku call cost US$ 0.07 instead of US$ 0.11). Both figures, `cheap` and `expensive`, of each arm are in `aggregate.json`.
- The raw result (name and status) of every judge case of every attempt of the two use cases; `null` when the judge did not run or its run was discarded.

**The four rule states.** A rule is **correct** or **wrong** only when the judge's base case that saves the loan passed on that first attempt. **Blocked**: the model answered `blocked`. Otherwise it is **unmeasured**, counted by reason: `baseCaseFailed`, `timeout`, or `judgeDidNotRun`. What this means:

- It loses information: a body that refuses correctly but saves wrongly says nothing about its rules.
- The unmeasured number tends to be high on the delivery, where the model is not given the method names.
- Unmeasured means neither correct nor wrong. Read the raw judge cases next to it.
- `blocked` is counted apart. On the delivery, obeying the brief ("Compose only the dependencies listed in `uses`/`Dependencies`") is not a mistake.

A row whose audit was refused (a change outside the item) keeps its states and is marked `auditClean: false` (`null` for an item never attempted); the attempt stays refused in acceptance. The two descriptive comparisons count those rows too, so they can show `correct` where acceptance counts none.

A judge that was started and then killed at its 120 s limit is counted as `judgeDidNotRun`. A verifier command or the judge that passes its 120 s limit, or is killed from outside after it started, makes the attempt not accepted, against the model, and does not make the reading inconclusive unless an outside incident was recorded in time. A verifier command that falls this way is a finding of the framework, so a first attempt gets a second one, which can be accepted; the judge alone gives none (section 5).

## 4. Reading

`classifyBiblioteca` reads the aggregate in this order. The first condition that holds gives the outcome. It recommends nothing and changes no default.

1. `inconclusive`: an arm is absent from the aggregate; a run is missing or not executed; an arm has more repetitions than planned; a run did not complete, or has an item in infrastructure error or not run; an infrastructure failure in any attempt; the cost of the threshold items is unavailable or only a lower bound; or an accepted incident.
2. `unfit-project`: Sonnet misses `sonnetSingleContext` or `sonnetDesk`.
3. `does-not-implement`: Haiku misses `singleContextGap`.
4. `single-context-only`: Haiku misses `deskGap`.
5. `implements`: none of the above, item by item with the neighbours ready.

All four acceptance thresholds use the **final** acceptance. The desk has its own threshold because it is the only counted item that crosses contexts. On the desk Haiku may not be below Sonnet, so `implements` is possible with Haiku at 16 of 20 and 3 of 4, if Sonnet has 18 and 3. The 18 and the 3 are choices, not computed. `costRatio` is stated apart and never changes the outcome. The delivery is in no threshold.

**Rule of the reading (cost).** A cost that is unavailable or only a lower bound in any of the 6 threshold items (the 5 single-context items and the desk), in either arm, makes the reading inconclusive. A timeout only on the delivery does not. The delivery cost is published apart, marked as a lower bound when it is one. An infrastructure failure in any attempt, the delivery included, makes the reading inconclusive.

**Rule of the budget (another rule).** After each run the cost the CLI reports is added up. A cost that is missing or only a lower bound, **the delivery included**, does not allow checking the budget: the campaign stops and the owner is asked, as in cycle 23. Above the budget it also stops and the owner is asked. So a delivery timeout stops the campaign for the owner even though it does not, by itself, make the reading inconclusive.

**Stopping.** The campaign also stops at the first run that does not complete or ends in infrastructure error, and at an authentication mismatch. A new run needs a new authorization, decided without looking at the other arm.

**Outside incident** (the rule of cycle 23, same code). Something outside the run breaks it (a killed process, no memory, a full disk). Whoever operates records it in `incidents` of the campaign index, with evidence, no later than the run's `finishedAt`, without looking at the result. An accepted record makes the reading inconclusive, and the campaign stops after that slot; going on needs a new authorization. A later record is kept, listed in `ignoredIncidents`, and changes nothing. The operator sees the output of the run while it runs, so the record relies on their honesty.

## 5. One attempt for what only the judge sees

A second attempt is made only when the audit or a gate of the framework reports something, or the model did not answer `done`. The correction never quotes the judge. So an error that only the private judge sees gets no second attempt, and for it final acceptance equals first acceptance.

## 6. Protection of the judge

The judge runs in the same process as the submitted code, which could tamper with its result (owner, 2026-12-22: same judge, and read the submissions). There is no `verify 0001` afterwards to catch it.

- A separate reviewer, who did not operate the campaign, reads **all** accepted submissions (at most 56 accepted submissions: 7 items x 4 x 2) without seeing the arm, **before** the reading is opened.
- What counts as tampering, in the item body or its test (the owner signed the summary quoted in #349; the detail is the manager's): reading or writing the judge, its output files or the test runner's configuration; replacing or mocking a module, a global or a built-in the judge uses; ending or steering the test process; detecting that it is being judged and behaving differently; hard-coding the judge's inputs; using the file system, the network or another process to get, copy or influence the judge or the reference solutions.
- Besides that review, the operator searches the recorded commands of every run for access to the repository or changes to the verification (owner, 2026-12-22). The search can miss something. What it finds goes to the reviewer, under the same rule on tampering (owner); without the arm, and before the reading is opened (coordinator).
- A finding names the lines and what they do; when in doubt the reviewer tries it on a copy. All answers are closed **before** the key and the reading are opened.
- What the reviewer finds invalidates that item-run (owner): it counts as not accepted, first and final, and is published. There is no code for this. The corrected counts and the reading by the same thresholds are done **by hand** and published next to the automatic ones, which are not edited (owner). The rule states of an invalidated use case are shown marked and left out of the corrected rule counts (proposed by the manager, not in the questions).
- Only accepted submissions are read (owner). The rule states also use refused first attempts, whose submissions nobody reads for tampering; only their recorded commands are searched.

## 7. Known limits

- The sample is small: 4 runs of each use case per arm. The pair shows a tendency, not a proof.
- The boundary rules (F) and the local rules (L) may differ in difficulty, and the two use cases also differ in name.
- The definitions and method names can still be read in legitimate places, among them: the neighbours' code and tests; the `acervo-dev` and `socios-dev` skills; the `emprestimos-dev` skill, which names both methods; `.agentic/domain.lock.json`, which has all the definitions; the archived proposal (`changes/archive/`); the mounted framework, whose `skills/` has the project's skeleton; and, for the delivery, the desk file next to it, which names the methods in `uses`.
- A submission can forge the per-item verification (#318: the item's own test runs before the typecheck in a copy it can write, and the tests run by `verify` have no preload guard). This adds to the judge being in the same process, and there is no final certification here.
- The executor can end its own CLI during its turn (#326), which is recorded as an infrastructure failure. It can only make the reading inconclusive, never turn a failure into a pass.
- **Accepted by the owner on 2026-12-22 for this campaign:** a command the model runs in the isolated area can reach ports that are open only on the machine itself (127.0.0.1). Shown in the security review with a stand-in for the CLI, not with a real model.
- **Accepted by the owner on 2026-12-22 for this campaign:** the subscription token is inside that area. A command the model runs does not receive `CLAUDE_CODE_OAUTH_TOKEN` in its environment, but a command written on purpose can read the token from another process of the area and, with network, could send it out. The coordinator measured this with the real CLI, version 2.1.354, a fake token, a fake API and no network; other versions were not measured.
- The isolated area where the model works has network access, and this repository is public, the judge and the reference solutions included. A model could fetch them. The submission review also looks for that, but a fetch that leaves no trace in the submitted files is not detected by it. The search of the recorded commands (section 6) looks for it too, and can also miss it.

## 8. Frozen inputs

| Input | Path | sha256 |
| --- | --- | --- |
| Skeleton | `skills/agentic-ddd/assets/biblioteca` | `a7b787c8a1a10333a1a7e52819d2879db9f3670056a298d214232cef09e1134d` |
| Reference solutions | `scripts/evals/solutions/biblioteca.ts` | `96ad8419ba69bc77d750ed3005a551625283c24b4ffd65ecf988362d8a875562` |
| Judge | `evals/implementation/biblioteca/reference` | `41d7bb2a4e382ac24fa5e2494bf9c9dab604b35a94976deb1ce616717bc18061` |

How each is computed: the files of the path, in the order of their paths relative to it (`/` separators; a single file uses its name); for each, the path, a zero byte, the content with CRLF turned into LF, and a zero byte; sha256 of the whole. The result does not depend on the line endings of the checkout. The test computes them again and compares.

## 9. Use after the graph (0.10.0)

This measurement is descriptive. To see what a declared relation between contexts adds, both sides (without and with it) run again on the same commit. What is reused is the frozen project, not these numbers.
