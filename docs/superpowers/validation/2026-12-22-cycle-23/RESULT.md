# Result of cycle 23: Haiku and the Compiled bundle (#207)

Real run on 2026-12-22, 10:18 to 10:26 UTC, under `evals/campaigns/cycle-23-bundle/PREREGISTRATION.md` 0.3.4.

**Reading by the signed rule: `no-change`.** In arm B0 (the applied bundle) Haiku had 0 of 8 items accepted. In arm P0 (Python from the neutral layer, descriptive) it had 8 of 8.

This file keeps three things apart: what was measured, what the signed rule says, and an explanation written after seeing the result.

## Run

- 4 slots in the pre-registered order (`b0-r1`, `p0-r1`, `b0-r2`, `p0-r2`), all `completed`, no re-run and no recorded incident.
- 12 invocations of the 40 allowed. The CLI reported US$ 0.0733 in total, of the US$ 5 budget.
- Source `72234f9`, runner `947974a`. The model reported is `claude-haiku-5-5`; its revision is not reported.
- Bundle hash `e05538fc1530c03485e0004e7a32685553bdaf90ef925920ba43d48664776198`, as pre-registered.
- The search for the token's value in the run folder found no file (done by the coordinator, who operated the run).
- Deviation: the pre-registration has the token file deleted at the end of the campaign. The coordinator kept it for cycle 24, so it still existed when this was written.

## Measured

| Arm | Accepted at first | Accepted at the end | Corrections | Certified runs | Timeouts | Derived cost (US$) | Per accepted item (US$) |
|---|---|---|---|---|---|---|---|
| B0 `b0-haiku-bundle` | 0 of 8 | 0 of 8 | 2 | 0 of 2 | 0 | 0.0405 | none accepted |
| P0 `p0-haiku-python-neutral` | 8 of 8 | 8 of 8 | 0 | does not apply | 0 | 0.0328 | 0.0041 |

In both B0 runs `entity:Task` failed its two attempts, so the other three items were blocked and never tried: 2 item-runs failed and 6 were blocked.

What failed in the 4 attempts of `entity:Task`:

| Attempt | `title` and `status` are `undefined` (private oracle) | Title error without `code` (private oracle) | Criteria without a test |
|---|---|---|---|
| `b0-r1`, 1 | yes | no | yes |
| `b0-r1`, 2 | yes | no | no |
| `b0-r2`, 1 | yes | yes | yes |
| `b0-r2`, 2 | yes | yes | no |

`verify --item` returned `done` in all 4.

## Reading by the signed rule

`real/aggregate/reading.json`:

| # | Threshold | Value | Met |
|---|---|---|---|
| T1 final acceptance | ≥ 7 of 8 | 0 | no |
| T2 cost per accepted item | ≤ US$ 0.0488 | none, no item accepted | not measured |
| T3 initial acceptance | ≥ 6 of 8 | 0 | no |
| T4 corrections | ≤ 2 | 2 | yes |
| T5 certified runs | 2 of 2 | 0 | no |
| T6 timeouts | ≤ 1 | 0 | yes |
| T8 final acceptance of P0 (descriptive) | ≥ 6 of 8 | 8 | yes |

Recommending the bundle needs T1, T2, T4 and T5. The outcome is `no-change`, and the pre-registration says: "the owner chooses between a further measurement and closing #122". #122 was already closed on 2026-11-08, so what is left to decide is whether to measure again. That decision is the owner's.

## Probable explanation (written after the result, not pre-registered)

The bundle did not say what the oracle checks, and left a narrow way to get it right:

- The skeleton of `Task` has no field, constructor or getter. The texts say that the task becomes `pending` and that the title is trimmed, and name `title` and `status` only in the event and in the use cases' input and output. Nothing says that the task exposes them.
- The brief allows changes only inside the method's body and forbids changing imports. The harness audit also refuses a declared field. What is left is to set both on the object from inside `create`, as the prepared solution of the offline rehearsal does with `Object.assign`. The rehearsal showed that the item was possible, not that the bundle explained it.
- The texts name `TASK_TITLE_REQUIRED` but not that it is the error's `code`. In `b0-r2` the model wrote that it used a plain `Error` because imports could not change.
- The correction prompt named the failing test, not the missing data.

The model has a part in it too. It read that the task becomes `pending`, stored neither the state nor the title, wrote no test that checks them, and answered `done`. The brief tells it to return the item when information is missing.

The gap in the bundle is #351.

## Limits

- 2 repetitions and one small project. No statistical test.
- B0 never reached `method:Task.complete`, `usecase:create_task` and `usecase:complete_task`: nothing is known about them.
- This does not show that Haiku cannot implement from a bundle. All 4 attempts failed at the same point, which the bundle leaves unsaid. It also does not show that Haiku would pass with that point fixed.
- P0 does not show that Python is better. Its tests were given to the model and define the API, with `task.title` and `task.status` by name. B0 had nothing equivalent.
- The comparison with cycle-21 A0 is not like for like. The model, the effort and part of the acceptance differ, as pre-registered. The cycle-21 skeleton also came with `title`, `#status`, a `status` getter and the `DomainError` import.
- `verify --item` can be forged by the executor's own test (#318). It changes nothing here: no B0 item was accepted.

## Evidence

The raw evidence is not versioned, as in cycle 21. It is in `cycle-23-bundle.ranAgT.tar.gz` (584,636 bytes, SHA-256 `842e6f49be4f4fcc843bc7ca2e8c9b862474d0dd5c9018a225e3b7e9b12b5ab2`), kept by the coordinator, with the executed `index.json` and the four reports. That is why `evals/campaigns/cycle-23-bundle/index.json` still has its slots as `not_run`.

To aggregate again, extract the archive and run `bun run evals:aggregate --campaign <extracted folder>/index.json --out <new directory>`. Done once from a copy, it gave the same three files, byte for byte.
