# Pre-registration: bundle measurement (#122, ADR-0007 D14)

Version: 0.3.4
Date: 2026-12-22
Status: SIGNED by the owner on 2026-12-13 (the thresholds T1 to T8 and the 20 comprehension questions, as written in 0.2.0); version 0.3.0 (2026-12-14) records that signature with the owner's four resolutions of 2026-12-14 (change log) and the owner's decision of 2026-12-14 that moves the P0 verdict out of the submitted process (0.3.1). Signed by the owner on 2026-12-21: the points listed in the 0.3.3 entry of the change log. Signed by the owner on 2026-12-22: version 0.3.3 as a whole, which includes the wording of the outside-incident rule, the format of its field, its time window, the wording of D35 and the note in M4 on the comparison with A0. Version 0.3.4 records that signature and the owner's authorization of 2026-12-22 (change log); the owner's signature of 0.3.4 itself is recorded as a comment on #341, and the first slot waits for it. No real run starts before the owner signs the version that is on `main` when the run is authorized. sourceRef and the money budget were set on 2026-12-22 (0.3.4).

This file is versioned **before any real run**. The campaign produces a **measurement**; the decision is the owner's. The offline rehearsal (scripted adapter, zero inference cost) is the only run allowed in Phase 3. Its code is `test/evals-bundle-rehearsal.test.ts` and `scripts/evals/bundle-rehearsal.ts`; the manifests are in `evals/campaigns/cycle-23-bundle/manifests` and are checked against this text by `test/evals-bundle-campaign.test.ts`. This file mirrors the structure of `evals/campaigns/cycle-21-pilot/PREREGISTRATION.md` and `evals/campaigns/cycle-22-control/PREREGISTRATION.md`.

Change log:
- 0.3.4 (2026-12-22): the owner signed 0.3.3 and authorized the real run. No rule of the reading, threshold, count, cap or time limit changed.
  - Owner, 2026-12-22, signed 0.3.3: "Assino a 0.3.3".
  - Owner, 2026-12-22, budget: "US$ 5". The cost that counts is the one the CLI reports, added up between runs; above US$ 5 the campaign stops and the owner is asked. The reading keeps `evals/pricing.json`.
  - Owner, 2026-12-22, measured commit and operator: "72234f9, eu opero". `sourceRef` is that commit in the four manifests and in this text. The coordinator (the agent session that coordinates this work) operates the campaign by the runbook. The campaign starts only with the CI of that commit green.
  - Owner, 2026-12-22, token: an exception to "never in a file" (Real execution). The owner writes the token to a file that only the owner's user can read; the coordinator uses it without printing it and deletes the file at the end.
- 0.3.3 (2026-12-21): the owner signed the points listed below, and one rule was added at his decision. No threshold or number changed.
  - Owner, 2026-12-21, signed: the four thresholds rescaled to 4 items (T1 ≥ 7 of 8, T3 ≥ 6 of 8, T6 ≤ 1 of 8, T8 ≥ 6 of 8); M3; M4 (a), (b) and (c); M5 with the P0 oracle limit; the B0 acceptance criteria and the B0 preparation on the host; an act of the executor's code during certification or verification counted as a behaviour failure (#319, #313, #314, D22, D31); D27; D32; a cost that is only a lower bound counted as unavailable; the harness version check; the known limit of #318.
  - Owner, 2026-12-21, outside incident: "Incidente anotado torna inconclusivo". The decision is the owner's; the wording of the rule, the format of the field and the time window are the coordinator's and the manager's, and the owner signed them on 2026-12-22.
  - Coordinator, 2026-12-21 (D35): a recorded incident also stops the campaign after that slot (Stopping rules), and the reading names every slot that started after the record. This applies the owner's decision on the incident; the owner signed the wording on 2026-12-22.
  - Scope of the B0 result (M3), owner, 2026-12-21: the B0 arm is the flow of a user of the product (apply the bundle and implement from it), so the result answers whether Haiku implements from the applied bundle, not from the bundle's texts alone.
- 0.3.2 (2026-12-14): rehearsal complete; no number changed. The Offline rehearsal section says what the rehearsal now covers, and "Still to come" keeps only the authorization steps.
  - Coordinator, 2026-12-17: one more check at authorization, with no code: the harness that runs the campaign must be the same version as the `sourceRef`, or newer. Since `verify` reports warnings (#310), an older harness does not know their codes and would record a correct run as a behaviour failure.
  - Coordinator, 2026-12-17 (D27): reading rule 1 now says "any run or attempt `infra_error`" (was "any run `infra_error`"). It is only more conservative: it adds a reason to be inconclusive and changes no number. In this campaign's harness every attempt-level infrastructure failure already ends the run as `infra_error`; the sentence makes it explicit. Signed by the owner on 2026-12-21.
- 0.3.1 (2026-12-14): the P0 verdict moves out of the submitted process (owner decision of 2026-12-14, "Corrigir de verdade antes de medir"; design choices by the manager). No number, threshold or hash changed.
- 0.3.0 (2026-12-14): signature registered and four owner resolutions applied; no value changes except those listed here.
  - Owner, 2026-12-14, cap: "10 por rodada, 40 no total". The cap was 10 per arm; it is now 10 per run (per manifest), 20 per arm, 40 in total (was 20). `totalTimeoutMs` 9600000 = 10 × 10 min + 60 min slack, in ms (was cap × 10 min + 60 min with the cap per arm).
  - Owner, 2026-12-14, sample: "Medir com 4 itens" (`entity:Task`, `method:Task.complete`, `usecase:create_task`, `usecase:complete_task`). `operator:task-operator` leaves the items; the delta has no operator and the text refuses it with `lang.not-proposable`. 8 item-runs per arm (was 10).
  - Owner, 2026-12-14, comprehension: "Tirar desta campanha". Part (a) of D14 is not measured here; T7, the comprehension questions, their call cap and the `unscored` outcome are out (the last one by the coordinator, 2026-12-14, because it follows from the removal).
  - Owner, 2026-12-14, A0 cost: "Aceito, com a ressalva escrita". T2 stays ≤ US$ 0.0488, as signed, source `aggregate.json`; the cycle-21 `aggregate.md` marks the A0 cost as unavailable.
  - Owner, 2026-12-14: the thresholds are rewritten "pela mesma lógica do texto (tolerar 1 item abaixo do Sonnet)". Coordinator, 2026-12-14, applied that rule to the 4 items by "A0 minus 1" (T1, T3) and "A0 minus 2" (T8: 0.2.0 had ≥ 8 of 10 with no baseline, two below the item-runs; now two below A0 on the 4 items): T1 ≥ 9 of 10 → ≥ 7 of 8; T3 ≥ 8 of 10 → ≥ 6 of 8; T6 ≤ 1 of 10 → ≤ 1 of 8 (same value); T8 ≥ 8 of 10 → ≥ 6 of 8. T2, T4 (≤ 2) and T5 (= 2 of 2) keep their values.
  - Manager, 2026-12-14: the P0 tests are visible to the model (Deviations, M5).
  - Coordinator, 2026-12-14, A0 on the 4 items, from `aggregate.json`, `configurations[configuration="a0-sonnet-medium"].runMetrics[].items[]`: r1 `entity:Task` has 2 attempts and the other three 1; r2 has 1 attempt on all four; all 8 are `accepted`; `timeouts` 0 and `certifiedRuns` 2. So final 8 of 8; initial 7 of 8 (only r1 `entity:Task` needed a second attempt); corrections 1; timeouts 0; certified 2 of 2. T1 = 8 − 1 = 7; T3 = 7 − 1 = 6; T4 = 1 + 1 = 2; T8 = 8 − 2 = 6.
  - A0 cost per item on the 4 items is unavailable (`aggregate.json` keeps cost per run only) and is never prorated. US$ 0.0976 and the A0 tokens are 5-item figures (with the operator) and are labelled so.
  - Coordinator, 2026-12-14, same configuration across stages: the r1 and r2 manifests are identical in every field (the repetition lives in `index.json`); the rehearsal changes only `adapter` to `scripted`, drops `authentication` and sets `sourceRef` to `HEAD`; a test checks this text against the manifests.
  - Manager's choice; signed by the owner on 2026-12-21: the two deviations M3 and M4 (see Deviations).
  - Harness change after the signature, no new number (coordinator, 2026-12-14): an act of the executor's code during verification or certification counts as a behaviour failure, not an infrastructure failure: a verifier command over the output limit (with the P0 arm, #314) and a final certification that ends without a report (#319). Coordinator, 2026-12-15: a failure to mount or start the certification sandbox is an infrastructure failure; a kill from outside after the child started cannot be told apart from an act of the executor, so the run is `behavior_failed` and whoever operates the campaign records the incident. Coordinator, 2026-12-17 (D22): the same rule holds for the B0 certification's compile (#313): a compile sandbox that never started is an infrastructure failure; one that started and ended without success, by signal or by time limit, is the executor's. A harness fault after it started (a full disk, running out of memory) is `behavior_failed` too, the same limit as above, and whoever operates the campaign records the incident. Coordinator, 2026-12-17 (D31): in the per-item verifier, a file-system error of the harness while writing or removing inside the executor's copy, or while checking an entry there before doing so, after the executor's code ran there, is the executor's act (a mutation finding, the attempt fails); an error outside that copy is still an infrastructure failure. A full disk or a real I/O error in that window counts as the executor's too, the same limit as above, and whoever operates the campaign records the incident. Coordinator, 2026-12-17 (D32; signed by the owner on 2026-12-21): in the same verifier, after the executor's turn, a copy whose root the executor left without the owner's permission no longer gives `infra_error` (the next harness command could not start there); the harness records the changed mode as a mutation, the attempt fails, and it restores the mode so the run goes on.
- 0.2.0 (2026-11-04): the offline rehearsal exists; the Offline rehearsal section says what it covers and what is still to come. Thresholds, arms, budget and campaign id are unchanged.
- 0.1.1 (2026-11-03): cite the A0 cost source exactly (`aggregate.json`, not `aggregate.md`) and fix T2 to ≤ US$ 0.0488 (50% of 0.0976).
- 0.1 (2026-11-03): first draft. Arms, items, metrics, proposed thresholds, stopping rules.

## Question

Can a low-cost model (Haiku) implement from the compiled bundle (D10) and reach the same acceptance as the cycle-21 A0 baseline (Sonnet medium), at lower cost per accepted item? This is part (b) of D14; part (a), comprehension, is not measured in this campaign. A third arm checks whether the neutral layer alone, in another language (Python), is enough.

## Arms

All arms: `benchmark: tasks` (the cycle-21 item set, see Items), `maxCorrectionsPerItem: 1`, `skillDatasets: []`, `authentication: oauth-token`, `repetitions: 2` (r1 and r2), `concurrency: 1`, `sourceRef` `72234f9266cff1d0c3ff076961538dfc107d89c5`, set when the run was authorized (text drafted against `origin/main` f00dda1). The prompt mode (`bundle` for B0, `neutral-python` for P0) makes the harness plan the 4 items of Items, not the 5 of the `tasks` tutorial.

| Arm | Configuration | Input given to the model | Model | Effort |
|---|---|---|---|---|
| B0 | `b0-haiku-bundle` | The compiled bundle, `nestjs-ts` target (BUNDLE.md, neutral layer, nestjs-ts target section), applied with `agentic apply`, and the bundle itself read-only. No other repository, no skills, no harness packet (see Deviations). | `claude-haiku-5-5` | none (CLI default, as the A3 Haiku rung) |
| A0 | `a0-sonnet-medium` (baseline, not re-run) | cycle-21 A0 numbers, `promptMode: brief`, same as the pilot | `claude-sonnet-5-5` | `medium` |
| P0 | `p0-haiku-python-neutral` | **Only** the neutral layer (no TypeScript, no `nestjs-ts` target). Implements in Python against the tests this pre-registration writes from the acceptance examples (visible to the model); judged by the harness's out-of-process oracle, the visible tests define the API. | `claude-haiku-5-5` | none |

- The A0 arm is the baseline already measured in cycle-21 (`docs/superpowers/validation/2026-10-22-cycle-21/RESULTADO.md`). It is **not** run again. Its numbers are the reference for every threshold below.

## Items

The first four items of the cycle-21 `tasks` benchmark, so B0 and P0 are compared to A0 item by item (owner, 2026-12-14: "Medir com 4 itens"):

1. `entity:Task`
2. `method:Task.complete`
3. `usecase:create_task`
4. `usecase:complete_task`

`operator:task-operator`, the fifth item of cycle-21, is not measured: the delta has no operator and the text refuses it with `lang.not-proposable`.

Source of the cycle-21 item list: `docs/superpowers/validation/2026-10-22-cycle-21/real/aggregate/aggregate.json` (per-run `attempts`).

## Sample size and runs

- 4 items × 2 repetitions = **8 item-runs per arm**. This is small: the rule only recommends, and no statistical test is run.
- Invocation cap (owner, 2026-12-14: "10 por rodada, 40 no total"): **10 per run** (per manifest), so **20 per arm** for B0 and P0, counted as the cycle-21 pilot counts A0 (`Tetos e ordem`). Corrections count against the cap. The rehearsal wave must confirm this counting before any real run.
- **Total**: 40 implementation invocations. Each real run needs a new budget authorization (for the four slots of this campaign, one budget: Real execution).
- Timeouts: `implementationTimeoutMs` 600000 (10 min), `skillTimeoutMs` 120000, `totalTimeoutMs` 9600000 (= 10 × 10 min + 60 min slack, per manifest).
- Order: r1 of B0 and P0, then r2 in the same order. Sequential execution.

## Metrics

Pairing: per item and per repetition, B0 and P0 are compared with A0 on the same item and repetition (as `controlMetrics` in `scripts/evals/aggregate.ts`).

**Primary** (as in the cycle-21 aggregate, `aggregate.md` table and `RESULTADO.md`):
1. **Final acceptance**: items accepted after corrections (`configurations[].final`, `aggregate.json`). A0 on the 4 items: 8 of 8.
2. **Cost per accepted item**: derived cost (`evals/pricing.json`, labelled `derived`) summed over the 2 repetitions, divided by final acceptance. A0: US$ 0.0976 over the 5 items of cycle-21, with the operator (`aggregate.json`, `configurations[configuration="a0-sonnet-medium"].cost.perAcceptedItem.withoutReview.cheap` = 0.09764292; `total.cheap` = 0.9764292 over 10 accepted items). A0 cost per item on the 4 items is unavailable (`aggregate.json` keeps cost per run only) and is never prorated. `aggregate.md` marks the A0 cost as unavailable (`incomplete_or_incompatible_costs`); the per-accepted figure comes from `aggregate.json`'s cost block. The owner accepted this figure as the baseline, with this caveat written (2026-12-14: "Aceito, com a ressalva escrita"). Unavailable cost is never estimated; it makes the run inconclusive.

**Secondary** (descriptive, as in `aggregate.json`):
3. Initial acceptance (first attempt, `configurations[].initial`). A0 on the 4 items: 7 of 8.
4. Corrections (`corrections`). A0 on the 4 items: 1.
5. Certified runs (`certifiedRuns`, `done` from `agentic verify`). A0: 2 of 2.
6. Timeouts (`timeouts`). A0: 0.
7. Tokens: input, cached input, output (`evidence_usage_sum`). A0, 5 items with the operator: input 1,286,639; cached input 1,136,292; output 26,174.

Protocol and behavior failures, and infrastructure failures, are reported per arm as in `aggregate.md` (`Falhas ...` lines).

## Thresholds

Status: signed by the owner on 2026-12-13 (as 0.2.0); rescaled to 4 items on 2026-12-14 (change log), confirmed by the owner on 2026-12-21.

Derived from the cycle-21 A0 numbers above, on the 4 items.

| # | Metric (arm B0 unless noted) | Threshold | Baseline (cycle-21 A0, 4 items) |
|---|---|---|---|
| T1 | Final acceptance, out of 8 | ≥ 7 | 8 |
| T2 | Cost per accepted item | ≤ US$ 0.0488 (50% of the 5-item A0, as signed) | US$ 0.0976 (5 items, operator included; the 4-item A0 cost is unavailable; kept as the gate by the owner, 2026-12-14) |
| T3 | Initial acceptance, out of 8 | ≥ 6 | 7 |
| T4 | Corrections | ≤ 2 | 1 |
| T5 | Certified runs, out of 2 | = 2 | 2 |
| T6 | Timeouts, out of 8 item-runs | ≤ 1 | 0 |
| T8 | P0 final acceptance, out of 8 (descriptive vs A0 and B0; not a gate) | ≥ 6 | none in 0.2.0; rescaled as A0 − 2 |

T7 (comprehension) is removed (owner, 2026-12-14).

Rationale: T1 allows one item below A0 with 8 item-runs. T2 asks Haiku to cost at most half of A0 per accepted item, which is the saving that makes the bundle worth shipping. T3 to T6 keep the quality signal close to A0. T8 had no baseline in 0.2.0, is rescaled as A0 minus 2 and stays descriptive.

Reading rule (mirrors the cycle-21 I/S/P/M shape, simplified):

1. **Inconclusive**: any run or attempt `infra_error` (an attempt counts even inside a `completed` run), a run not `completed` (budget exhausted, timeout, cancellation), a slot `not_run` or missing, unavailable cost, or a recorded outside incident (see Stopping rules). A cost that is only a lower bound (a timed-out attempt, or requests not reconciled) counts as unavailable. Recommendation: no change; the owner decides whether to authorize a re-run.
2. **Recommend the bundle for Haiku** (a recommendation only): T1, T2, T4 and T5 all met. A next pre-registration and budget would then be proposed.
3. **No change** otherwise: the owner chooses between a further measurement and closing #122.

T8 is reported but does not enter rule 2. No result of this campaign changes the default model or the bundle by itself.

## Stopping rules

- Each arm stops at its invocation cap. No extra retries beyond `maxCorrectionsPerItem: 1`.
- The campaign stops at the first `infra_error` and is marked inconclusive. A re-run needs a new, separate authorization, decided without looking at the other arms (as in the cycle-21 refazimento policy).
- The campaign stops at budget exhaustion or an authentication mismatch. The budget is US$ 5 (owner, 2026-12-22): the cost the CLI reports is added up between runs, and above it the campaign stops and the owner is asked. If the CLI reports no cost, or only a floor, the budget cannot be checked and the campaign stops for the owner too (manager, 2026-12-22). Every invocation checks `apiKeySource`; API key variables are removed from `env` in oauth mode.
- The request for authorization carries the arm and the reason only, never the results of other arms.
- Outside incident (owner, 2026-12-21): a certification, a B0 compile or a per-item verification that started and ended without a result, and a file-system error inside the executor's copy after its code ran, count against the measured model, because the harness cannot tell them from an outage caused from outside (a process killed by someone else, no memory, a full disk). If whoever operates the campaign records the outage when it happens, with evidence and before seeing the result, the campaign is inconclusive instead. The record is an entry of `incidents` in the campaign index (slot, moment, description, evidence with its SHA-256); for a slot with a report, the moment must not be later than the report's `finishedAt`; a later record is kept and listed (`ignoredIncidents` in the reading) but not accepted. So an outage noticed only after the run ended is not accepted: the run is read as it ended, and a failure in it counts against the model. An incident only makes the reading more conservative: it never changes a count or a threshold and never turns a failure into a success. What this does not guarantee: whoever operates the campaign sees the output of the run while it runs, so the record can be made after seeing partial results; nor does the record prove that the incident happened or that it caused the failure. It depends on the operator's honesty. The same record is posted as a comment on #207 when it happens, so that its time does not come only from the operator's machine.
- A recorded incident stops the campaign after that slot, even if the run completes, as the first `infra_error` does; going on or starting again needs a new authorization from the owner (coordinator, 2026-12-21, D35: applies the owner's decision on the incident; wording signed by the owner on 2026-12-22). A record that is not accepted does not stop it.

## Analysis method

- Aggregation with `bun run evals:aggregate --campaign <index.json> --out <new directory>`, as in cycle-21 and cycle-22.
- Pairing per item and repetition against A0. Values per item and per repetition are published with the aggregate.
- No statistical test. Medians and p90 are descriptive only.
- Cost is the derived cost from `evals/pricing.json`, summed over 2 repetitions. The TTL sensitivity rule of cycle-21 applies (`floor` field).
- Reports stay outside the repository until the results PR. Evidence goes to a tar archive with its SHA-256, as in cycle-21.

## Offline rehearsal (Phase 3, zero inference cost)

- Scripted adapter only. As of 0.3.2 the rehearsal covers the whole pipeline end to end: the B0 and P0 arms run from the real manifests (`test/evals-bundle-campaign.test.ts`), aggregation of the four runs and the reading rule (`classifyBundle`: `recommend` with cost, `inconclusive` with a slot not run or an attempt without usage), the checks that this text matches the manifests and the reading constants (`test/evals-bundle-reading.test.ts`), and token usage with the derived cost.
- The P0 tests (written from the acceptance examples) are created in the rehearsal wave, frozen, and their hashes recorded in this file before any real run.
- The frozen P0 tests (`evals/campaigns/cycle-23-bundle/p0-tests/`, `expected.json`), recorded here as that line asks; no threshold or number changes:
  - `test_entity_task.py`: 5 tests, sha256 `8f022d653390a22275477f19a72f92b9ad7085e124c677ea2805fdee79f8b6c7`
  - `test_method_task_complete.py`: 4 tests, sha256 `735d2f5e18aceb67c46c6dd30dfb09b48639a3e484032980a950a561a09b5e72`
  - `test_usecase_create_task.py`: 4 tests, sha256 `692517f8059a73a36d1a3e1575c42cc8bd857c74c3918a8512e83c8e1892aefc`
  - `test_usecase_complete_task.py`: 4 tests, sha256 `47ef9e2c9c0174ed613a5d04bc573f5263c1ee1de81df004ad26d2f93da36fd4`
  - `fixtures.py` (the in-memory repository the use-case tests use): no tests, sha256 `6ab6fb2830f9a21195dcbc1cfe28cf1b239b6a5b876cc1a50136702bd1d7a894`
  - `__init__.py` (empty): no tests, sha256 `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855`
- No real inference is allowed in Phase 3.

Done in 0.2.0 (`test/evals-bundle-rehearsal.test.ts`, in the evals suite, Linux with bubblewrap): the pipeline from `compileBundle` to `verify 0001` returning `done`, with the scripted adapter standing in for the executor on each item in wave order, and the per-run record (`bundleRunSchema` in `scripts/evals/bundle-rehearsal.ts`) carrying initial and final acceptance, corrections, certified runs and timeouts, as in the cycle-21 aggregate. Offline proof: the scripted adapter's executor process runs under bubblewrap with no network and an empty environment, and the test checks both with planted sentinels; the `agentic` children get an environment without variables named like credentials (a denylist, not a network restriction), and the harness's own git and tar helpers still inherit the test's environment. The executor is a fixed solution per item, written by the adapter's `before` callback in the test process from the item, not from the packet: the rehearsal shows the pipeline works with a correct executor, not that a packet is enough for a model. The per-run record counts like the cycle-21 aggregate: rates over the planned items, and a run is certified only with every planned item accepted, `verify NNNN` `done` and the origin unchanged.

Still to come before any real run, only the authorization steps: the `sourceRef`, the money budget, the bundle hash at that `sourceRef`, and a check that the harness running the campaign is the same version as the `sourceRef` or newer (coordinator, 2026-12-17).
- Set at the authorization (2026-12-22): the `sourceRef`, the money budget and the bundle hash below. Still open until the first run: the owner's signature of 0.3.4 (a comment on #341), the check of the harness version and the green CI of the `sourceRef` commit.
- Bundle hash at the `sourceRef` `72234f9266cff1d0c3ff076961538dfc107d89c5`: `e05538fc1530c03485e0004e7a32685553bdaf90ef925920ba43d48664776198`.

Out of this campaign: the comprehension questions, their call cap and the `unscored` outcome (owner and coordinator, 2026-12-14).

## Deviations (declared)

- Haiku arms run without `--effort`, as the Haiku rung of cycle-21 A3 did. A0 is Sonnet medium. The model and effort differ by design; that is the comparison.
- B0 and P0 use the same Haiku model. They differ only in the input (bundle with nestjs-ts target vs neutral layer, Python). This keeps the Python arm from measuring the model.
- M3, what B0 sees (manager's choice; signed by the owner on 2026-12-21): "Only the compiled bundle ... No repository, no skills, no packet" is read as the bundle applied by `agentic apply` (the D10 flow, as the 0.2.0 rehearsal did) plus the bundle itself under `bundle/`, read-only, and no other repository. The harness pastes no packet; the bundle's own `target/packets` stay, as part of the bundle. Hidden during the turn: `.agents`, `.claude`, `.cursor`, `.codex`, `.ai`, `AGENTS.md`, `CLAUDE.md`; `.agentic` stays because `verify --item` needs its `domain.lock.json`. The applied project has no operator, so `.agentic` holds only `domain.lock.json`. The framework is mounted read-only (the CLI needs `src` and `node_modules`), but the authored skill under `skills` is masked with an empty tmpfs; if `verify --item` fails with the mask, the run stops and reports. The bundle's executor briefs (`target/briefs`) embed the framework's executor role text (from the authored skill's `references/executor-domain.md`), so B0 reads that guidance through `bundle/` even though the skill folder is masked; this is part of the compiled bundle (D10) and is not removed. Scope of the result (owner, 2026-12-21): this arm is the flow of a user of the product (apply the bundle and implement from it), so the result answers whether Haiku implements from the applied bundle, not from the bundle's texts alone.
- M4, B0 acceptance (manager's choice; signed by the owner on 2026-12-21): the A0 acceptance predicate with three deviations, all caused by the bundle skeleton (one-line bodies, no `#status`, no in-memory adapter). The comparison with A0 is therefore not identical in (a) and (c):
  - (a) the in-memory repository the oracle imports is a versioned file injected with the oracle tests under the verifier's reserved `.eval-reference/`; the oracle templates' import of the in-memory repository is rewritten to that injected path, the only text change; no assertion changes.
  - (b) because source coordinates end up in generated files, in `bundle` mode the verifier takes the mutation snapshot from the audited tree, runs `agentic compile` in the verification copy, refuses any change outside the files `agentic compile` writes (its default outputs and the MCP snapshot folder), then runs `verify --item`, the tests and `compile-check`; the final certification runs `agentic compile` in a writable copy of the accepted baseline, applies the same rule, then runs `verify 0001` in a new read-only copy of the compiled tree, with `skills` masked as in M3. For B0, `compile-check` thus proves the code compiles into the IR, not that generated files are untouched.
  - (c) the audit keeps the scope rule (only the item's body, or for class-scope items the class bodies and `#private` members, plus the item test) without the equal-line-count rule, through an opt-in flag (default off) set only for `bundle` mode.
  - Cost to undo: judge B0 by `verify --item` alone (the literal D14), with one predicate.
- B0 acceptance criteria (manager's choice; signed by the owner on 2026-12-21): they are read from `changes/archive/0001-tasks/proposal.md`, because `agentic apply` archives the proposal.
- B0 preparation on the host (manager's choice; signed by the owner on 2026-12-21): `agentic compile`, the commit and `agentic apply` run outside the sandbox, because they process only the harness's versioned input, never executor code.
- M5, P0 tests visible (manager's choice; signed by the owner on 2026-12-21): the P0 tests are given to the model because they define the Python API, and the model may run them; acceptance is decided by a private oracle in the harness process, which runs the submitted package in a sandboxed child through a frozen driver with fresh inputs per verification, so the submission cannot choose the result. T8 stays descriptive and outside rule 2.
- P0 oracle limit: the child can answer the oracle by any code path, so the oracle checks behaviour on fresh inputs, not that `tasks/` exposes the Python API: a `tasks/` that answers the requests without the API names is accepted, as long as its behaviour on the drawn inputs is right.
- The P0 tests are the pre-registration's own, so P0 is judged against tests written by the same people as the rehearsal. The tests are frozen before any run.
- Known limit (coordinator, 2026-12-14): the per-item verification can be forged by an executor that writes, on purpose, a test that changes the configuration during the item's run; the read-only final certification is what catches it. Tracked in #318, which predates this campaign and applies to every prompt mode.

## Real execution

Requires two separate, explicit authorizations from the owner:
1. The thresholds in this file: signed by the owner on 2026-12-13; the rescale rule set by the owner and applied by the coordinator on 2026-12-14, confirmed by the owner on 2026-12-21 (done).
2. A **separately authorized budget** for real inference: **US$ 5** (owner, 2026-12-22), on the cost the CLI reports, checked between runs. The budget covers the 40 implementation invocations and any authorized re-run.

Before the first slot: write the manifests, and a test that checks this text against them as `test/evals-control-rehearsal.test.ts` does for cycle-22 (both now exist), then set `sourceRef` in the manifests and in this text to the merge SHA. Credential: `claude setup-token`, run by the owner, exported as `CLAUDE_CODE_OAUTH_TOKEN` only in the run's shell session, never in a file. Exception (owner, 2026-12-22), for this campaign: the owner writes the token to one file that only the owner's user can read; the coordinator, who operates the campaign, uses it without printing it and deletes the file at the end. Coordinator, 2026-12-22, how: mode 600, outside the repository, read only to export the variable in the run's session.
