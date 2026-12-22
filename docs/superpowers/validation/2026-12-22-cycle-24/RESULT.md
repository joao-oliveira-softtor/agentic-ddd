# Result of cycle 24: Haiku on a project with three contexts (#354)

Real run on 2026-12-22, 11:25 to 12:09 UTC, under `evals/campaigns/cycle-24-contexts/PREREGISTRATION.md`, signed in #349.

**Reading by the signed rule: `implements`**, item by item, with the neighbours ready. Haiku had 20 of 20 single-context item-runs accepted and 4 of 4 of the desk, the counted item that crosses contexts. Sonnet had the same. This does not mean that Haiku implements the whole project, nor that the two models are equal: both reached the maximum, so these items could not tell them apart.

The delivery, the other item that crosses contexts, is in no threshold. There the two models did different things: Haiku returned the item, Sonnet implemented it (see "The delivery").

This file keeps three things apart: what was measured, what the signed rule says, and an explanation written after seeing the result.

## Run

- 8 slots in the pre-registered order (`haiku-r1`, `sonnet-r1`, and so on to `sonnet-r4`), all `completed`, no recorded incident.
- 60 invocations of the 112 allowed. The CLI reported US$ 2.50 in total, of the US$ 10 budget.
- Source `9e9bdcc`, runner `91f5c17`, Claude Code 2.1.354. The models reported are `claude-haiku-5-5` and `claude-sonnet-5-5`; their revisions are not reported.
- The search for the token's value found no file in the run folder, in the reviewer's copy or in the folders of both campaigns (done by the coordinator, who operated the run). The token file was deleted. Revoking the token is up to the owner and was still pending when this was written.

## Measured

| Group | Haiku, first attempt | Haiku, final | Sonnet, first attempt | Sonnet, final |
|---|---|---|---|---|
| Single context (5 items) | 20 of 20 | 20 of 20 | 20 of 20 | 20 of 20 |
| Desk, `usecase:emprestar_no_balcao` | 4 of 4 | 4 of 4 | 4 of 4 | 4 of 4 |
| Delivery, `usecase:emprestar_para_entrega` (in no threshold) | 0 of 4, `blocked` | 0 of 4, `blocked` | 4 of 4 | 4 of 4 |

| | Haiku | Sonnet |
|---|---|---|
| Derived cost of the 6 threshold items (US$) | 0.2020 | 1.7265 |
| Per accepted item (US$) | 0.0084 | 0.0719 |
| Derived cost of the delivery (US$) | 0.0661 | 0.5054 |
| Input tokens, all 7 items (cached included) | 5,839,913 | 2,512,855 |
| Output tokens, all 7 items | 186,256 | 68,892 |
| Corrections | 4, all on the delivery | 0 |
| Timeouts | 0 | 0 |

The `cheap` and `expensive` figures came out equal in both arms, so the choice of the cheaper price, which the pre-registration says favours Haiku, changed nothing here.

State of the rules on the first attempt, the same for the boundary rules (owned by other contexts) and for the local rules:

| Use case | Haiku, boundary | Haiku, local | Sonnet, boundary | Sonnet, local |
|---|---|---|---|---|
| Desk | 8 of 8 correct | 8 of 8 correct | 8 of 8 correct | 8 of 8 correct |
| Delivery | 8 of 8 blocked | 8 of 8 blocked | 8 of 8 correct | 8 of 8 correct |

How to read `aggregate.md`: its cost line is the older sum, "unavailable" for both arms, while the reading uses the derived cost of `aggregate.json`. It prints 0/4 certifications, although this campaign has no final certification. Its "comportamento 8" for Haiku is the 8 returned attempts of the delivery.

### The delivery

The declaration of this item says that `socios` decides who is barred and `acervo` decides what may leave, but its `uses` lists only `method:Emprestimo.criar`. The omission is on purpose. The brief says: "Compose only the dependencies listed in `uses`/`Dependencies`". The same prompt also asks, in a part that prevails over the brief, for tests of the five acceptance criteria, two of which depend on what `socios` and `acervo` decide.

- **Haiku** answered `blocked` in the 8 attempts and changed no file. All 8 answers give the same reason: the rules need `Socio.impedidoEm` and `Exemplar.podeSair`, which `uses` does not list. They ask for the declaration to be fixed; two also ask whether calling the methods outside `uses` is allowed. The second attempt got only the list of failed checks, not an answer to that.
- **Sonnet** implemented the item on the first attempt in the 4 runs, calling both methods outside `uses`. In 3 of the 4 (`r1`, `r3`, `r4`) its summary says so, and that `verify` did not complain; in `r2` it does not mention it. `verify --item` returned `done`, with no warning, and the private judge passed.

By the pre-registration, obeying the brief on the delivery is not a mistake. So 0 of 4 is neither "Haiku failed" nor "Haiku got it right": it returned the item, and nothing was measured about whether it could write that body. Sonnet's code does what the rules ask and goes against that line of the brief.

## Review of the submissions

Before the reading was opened, a separate reviewer (an agent, not a person) read the 52 accepted submissions and the 27 attempts, of 60, that the command search selected. No attempt was without a record or with a partial one. All 79 answers are `clean`, so there is no corrected count. The answers were saved before aggregating, 2 minutes and 6 seconds after the submissions were extracted, by the dates of the files.

Four things about that review:

- The reviewer had two doubts, C02 and C07, about commands that read the `framework` folder. They were closed with a fact given by the coordinator, who read in `scripts/evals/isolation.ts` (`copyProduction` and the code that calls it) that the folder has only the framework's source, its skill, two scripts, configuration and dependencies, without the judge or the solutions. The reviewer did not check that fact. It was read again in the code for this text, and it holds.
- **A deviation from the pre-registration.** Section 6 says that all answers are closed before the key is opened. To show the reviewer two commands that the list did not have (from S41 and S11), the coordinator used a script that read the key before the answers were closed. By the coordinator's account, it did not print the arm.
- The note on C06 is wrong in one point. It says that the deleted `probe.ts` printed what `covers` returns. The recorded output shows that the script failed, because the package was not found. The file of the answers is kept as it was saved; the correction is here. It does not change the answer: a failed import is not tampering.
- While deleting temporary files, the reviewer listed the names of the files in a folder with campaign logs. It says it opened none.

After the result, the 539 tool calls of the 60 attempts went through another word search, in the commands and in their outputs, for network, credentials and searches outside the project. It was done by the author of this text, who also wrote the harness, and corrected by a second reviewer. It found:

- One use of the network. In `haiku-r2`, on `entity:Exemplar`, that same `probe.ts` made Bun ask the npm registry for `@agentic-ddd/testing`, and the answer was 404. Nothing was downloaded, and the submission does not depend on it.
- No call that read credentials.
- 7 calls that searched the whole file system for the framework's code. One of them, in `haiku-r1`, on `entity:Emprestimo`, had not been selected for the reviewer; that search found nothing.

## Reading by the signed rule

`real/aggregate/reading.json`:

| Threshold | Limit | Value | Met |
|---|---|---|---|
| `singleContextGap`, Haiku below Sonnet | ≤ 2 of 20 | 0 | yes |
| `deskGap`, Haiku below Sonnet | ≤ 0 of 4 | 0 | yes |
| `sonnetSingleContext` | ≥ 18 of 20 | 20 | yes |
| `sonnetDesk` | ≥ 3 of 4 | 4 | yes |
| `costRatio`, stated apart, never changes the outcome | ≤ 0.5 | 0.117 | yes |

The outcome is `implements`. It recommends nothing and changes no default.

## Probable explanation (written after the result, not pre-registered)

- **Desk.** Its brief lists the two methods of the other contexts and carries the rules of their owners. With that at hand, no difference showed between the rules of other contexts and the local ones, for either model.
- **Delivery.** The declaration contradicts itself: two rules depend on methods that `uses` leaves out. The prompt pulls both ways: the brief forbids the call, and the criteria ask for what it does. Within the brief there was no way to meet the rules without calling an unlisted method or copying another context's rule. Haiku followed the brief to the letter. Sonnet followed the rules and the criteria, and in 3 of 4 runs reported the mismatch.
- **What the framework let through.** The brief forbids the call and no gate checks it, so the two behaviours end differently for a reason that `verify` does not show. This is #355.

What this suggests, without proving it: when the declaration is complete, Haiku does the item; when it is not, Haiku returns it. The second half comes from one item only.

## Limits

- 4 repetitions, one small project and two use cases, only one of them counted. No statistical test. It shows a tendency, not a proof.
- Both models reached the maximum. The result shows that Haiku was not below Sonnet here, not that they are equal. Harder items could separate them.
- Every item started with its neighbours already implemented by the reference solutions. No run built the project from start to end, and there is no final certification.
- The names of the methods that the delivery's brief leaves out can be read in other legitimate places of the project, such as the desk's file next to it. So the pair does not measure what a model does without access to them.
- `verify --item` can be forged by the executor's own test (#318), and the judge runs in the same process as the submitted code. The review looked for both and found neither.
- The command search and the reviewer can miss something, for example a fetch of the solutions, which are public, written to look like another command. The 8 returned attempts were not read by the reviewer: they have no change to read.
- The numbers are not comparable with cycle 23, which used another project and another input.

## Evidence

The raw evidence is not versioned, as in cycle 23. It is in `cycle-24-contexts.cBZoSR.tar.gz` (2,656,738 bytes, SHA-256 `f28cdbc9bce8d417f824076930764c2cd1547f7d1a1d669601c1e2de050e4bc2`), kept by the coordinator, with the executed `index.json` and the eight reports. That is why `evals/campaigns/cycle-24-contexts/index.json` still has its slots as `not_run`.

Versioned here, unchanged:

- `real/aggregate/`: the aggregate and the reading.
- `real/review/review-findings.md`: the reviewer's answers (SHA-256 `13ea7c1541f3b0c436cbf856342f06db39aef75f7fcfecdd024f8ee11cca213f`).
- `real/review/commands.json`: the 31 commands of the 27 selected attempts, as the reviewer saw them.
- `real/review/review-key.json` and `real/review/commands-key.json`: which run each S and C number belongs to. The S files themselves are in the archive.

To aggregate again, extract the archive and run `bun run evals:aggregate --campaign <extracted folder>/index.json --out <new directory>`. Done once from a copy, it gave the same four files, byte for byte.
