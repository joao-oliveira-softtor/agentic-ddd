# The two sealed projects of the value measurement (#359, task 8)

The two projects that the four arms will build, and the judge that will score them, are written and checked. They stay outside this repository until the last run of the campaign ends. This page has only counts, fingerprints and the log of the checks. The subjects, the rules and the names of the operations are left out on purpose.

- **Measured commit of the framework:** `f7d24d1e2d7283091f6a0c614b772d43ef4f0392`, fixed before the first author started. The judge that ran the checks is the one of that commit.
- **Fingerprints:** [`fingerprints.json`](fingerprints.json) has the SHA-256 of the 80 sealed files, by path. `checkFingerprints` (`scripts/evals/value-reading.ts`) reads this format.
- **Records:** the prompts, the sessions of the authors, every earlier version of the documents and the scripts of the checks are kept with the projects. The SHA-256 of the list with the fingerprint of each of them is `e66ba2f13c9785798a950d2d4cfc1c296a582ac1f9d6cfb36065c7a2e198ed31`.

Each project, `p1` and `p2`, has four versions: `core`, `one` (the core and the pack that can come out), `two` (the core and the spare pack) and `both`. The pilot starts with `one`. Each version is a folder laid out as `evals/value-sample`, with its own `cases.json` and `broken.json`.

## Rules in force

| Project | Version | After the build | At the end | At the end, touching two areas or more |
| --- | --- | --- | --- | --- |
| p1 | `core` | 34 | 37 | 19 |
| p1 | `one` | 48 | 53 | 30 |
| p1 | `two` | 48 | 53 | 31 |
| p1 | `both` | 62 | 69 | 42 |
| p2 | `core` | 33 | 36 | 22 |
| p2 | `one` | 46 | 51 | 32 |
| p2 | `two` | 46 | 51 | 30 |
| p2 | `both` | 59 | 66 | 40 |

Each pack has 16 rules at the end in p1 and 15 in p2. In each project 17 of the rules at the end come from the change request, 10 of them in place of an earlier rule. Which areas a rule touches is what its author declared; nobody else counted it.

## Who wrote what

Every author was a separate session of the CLI (`claude-opus-5-6`, which is not a measured model), started in an empty folder, with one session per author and project.

| Author | Received | Wrote |
| --- | --- | --- |
| A | what the next paragraph lists | requirements, contract, change request, sample calls |
| Reviewer | A's documents | the sentences that two careful readers could read in two ways |
| B | A's documents, the case format in words, and the mistakes of steps 5 to 7 below | the judge: 366 cases in p1 and 332 in p2 |
| C | A's documents | the reference, for the eight combinations of version and stage |
| D | A's documents and the reference | one broken system per rule: 79 in p1 and 76 in p2 |

**What A was told.** The design says only the size and the subjects to avoid. A also received: a broad kind of business, different for each project; the form of the contract and of the files; the four versions and the share of rules that change; the advice to leave no sentence with two readings; and a target of difficulty. That target asked for rules that "a competent programmer who reads quickly" would get about half wrong in a first version, because of how they meet and not because the text is vague, and it listed ingredients such as exceptions, values that depend on a date and rules that need two areas. It named no model, arm or framework.

**Isolation.** The first plan, agents of the coordinating session, would have given each author this repository's instructions. The sessions ran with no user settings, no memory, no skill and no connected server. Of the operator's files they could reach only their own folder and the CLI's configuration folder, with its instructions, settings, memories, skills and history hidden. The rest of that folder stayed readable, because the CLI needs it: the login, a file with the paths of the operator's projects, caches and policies. No session opened any of it. Before A started, a session with the same settings was asked to list everything it had received: no instruction, memory, project or repository of ours was there. It did receive the operator's e-mail address and the CLI's own standard text.

After the work, all the tool calls of the sessions were searched. Reads and writes stayed in the author's folder, with one exception: one author looked for its own memory folder, which was empty. No call went to the web. No text returned to an author describes the framework. Half of its name appears in the path of the CLI's configuration folder, which the authors could see. The CLI itself needs the network, so this comes from the records and not from a closed network.

## The judge is ready: each condition

Checked in both projects, in both stages and in the four versions.

| Condition | p1 | p2 |
| --- | --- | --- |
| Both references obey every rule | 8 of 8 combinations | 8 of 8 |
| Each broken system loses its rule | 79 of 79 | 76 of 76 |
| Most other rules lost by one broken system (limit 2) | 2 | 2 |
| Systems that are empty, refuse everything (once per error code) or accept everything (limit 10%) | 0%, 240 readings | 0%, 320 readings |
| Two readings of the same system agree | references and 404 of 404 broken readings | references and 388 of 388 |
| Each rule has a case where it acts and one where it does not | yes | yes |
| The three sample calls pass on both references | 8 of 8 | 8 of 8 |

The starters' own `smoke.ts` and `loadDocuments` accept the eight folders. The first sample call leaves something a later call uses, so a system that shares its state between two `createApp()` fails them.

## Corrections, in order

The authors made every edit. The agent that ran the task made none, and no arm has run yet.

1. **Reviewer to A:** 1 doubtful sentence in p1 and 3 in p2, all accepted by A and rewritten.
2. **C to A:** 1 doubt in each project, sent as two readings without saying which one C had built. A kept the meaning C had read and made both sentences harder to misread.
3. **B started again** in both projects: the subscription's usage limit cut the first two sessions. Their partial files were not used.
4. **Judge against reference:** no disagreement in either project, at the first run.
5. **Broken systems to B, one round:** in p1 the cases missed 2 of the 79 mistakes, and 5 mistakes made more than 2 other rules fail. In p2 none was missed and 2 cost too much. B changed the cases, and then every condition held.
6. **Review of this page to B, p2 only:** a reviewer tried a mistake that D had not chosen, a wrong limit in one rule, and it made up to 7 other rules fail. B changed the cases again, and that mistake now costs only its own rule.
7. **Every limit on the wrong side, to B:** after that review, the comparisons that a script finds in the final reference were turned to the wrong side of their limit, one at a time, in the version `both`: 52 mistakes in p1 and 94 in p2. Limits written in another way are not among them; the reviewer tried 11 of those, and all were noticed. Where such a mistake went against a numbered rule and no case noticed it, B added or changed a case: 2 rules in p1 and 8 in p2. The reviewer found the last 3, which this page had counted as limits of no numbered rule.

Every condition above was checked again on the final files.

In steps 5, 6 and 7 B read the description of those mistakes in words, written by D or by the agent that ran the task. That is more than "only A's documents", which is what the design says. B saw no code.

## What this does not show

- Whether the difficulty is right. Only the pilot can tell.
- That no sentence is ambiguous. B and C read the text alone and agreed in every case, but all the authors are the same model and may share a blind spot.
- That the judge notices every mistake, or that every mistake costs at most 3 rules. Of the 146 wrong limits, 105 cost 1 to 3 rules and 14 cost more: a mistake in something basic, such as what day it is, can cost most of the rules (56 of 66 in the worst case). The other 27 are not noticed: 16 change nothing, 5 belong to rules that the change request replaced and that the judge does check after the build, and 6 are in the text of an operation and in no numbered rule, so no rule counts them.
- That each case marked as one where the rule does not act is really one: B wrote and marked them, and no script tests it.
- The agent that ran this task saw the content while checking it. The one that coordinates the arms, their prompts and the campaign did not receive it.
