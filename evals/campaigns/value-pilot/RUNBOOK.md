# Runbook of the pilot (#359, task 9)

For the operator. The pilot runs F and P once on the public sample, then P four times, H once and Sonnet alone twice on each sealed project: 16 runs, about US$ 39 by the estimate of the design. It sees whether the projects are neither too easy nor too hard; it does not compare the framework with anything.

Until the end you see only the status and the cost of each run. Do not open the files of a run or the sealed folder, and do not work on the repository's checkout that runs this.

## 1. What must exist first

1. The owner's decision, in `campaign.json` since 2026-12-23: up to US$ 60, with Sonnet alone in the pilot (`budgetUsd` is 57.90, because a first practice that was thrown away spent US$ 2.02), and the acceptance of two things: the two security limits of section 6 of the design, and that the sessions of F may start with the names and descriptions of the framework's skill and agents, and of the skills it generates for the modules of the project, in view (see the check after the practice).
2. The prompts on `main` with the fingerprint of `promptsSha256`. If they changed, the first command refuses, and the pull request that changed them has to update it. The texts of F changed in #418 and ask for the `data` of an entity and the `uses` of a method, which the framework of `frameworkCommit` does not have: before the pilot opens, move it to a commit of `main` that has both (#415, #416).
3. CLI 2.1.354 in a file of its own, with the fingerprint of `campaign.json`. The one on the machine updates itself and deletes the old versions, so look for a copy that was kept, before anything else.
4. A new token of the subscription.
5. `tmux`. Everything below runs inside it: if the terminal closes or the connection falls without it, the run that is going is lost and paid for.
6. Linux with `bubblewrap`, a clean checkout of `main` with `bun install`, and room for about 10 GB.

Set the paths, in each terminal that you use. `CAMPAIGN` and `WORK` must not exist, and must survive a restart of the machine. `WORK` must have a name that says nothing of this measurement, because a session can see it.

```sh
CAMPAIGN=... WORK=... SEALED=... CLI=... TOKEN=...
```

Then put the token in its file, which only your user can read and which is outside all the other folders. This way it does not stay in the history of the shell:

```sh
(umask 077; read -rs TOKEN_TEXT; printf '%s' "$TOKEN_TEXT" > "$TOKEN")
```

## 2. Open

Nothing is paid for here. It checks every fingerprint and copies the framework and the packages.

```sh
bun run evals:value open --campaign "$CAMPAIGN" --config evals/campaigns/value-pilot/campaign.json \
  --sealed "$SEALED" --work "$WORK" --cli "$CLI" --token "$TOKEN"
```

If it refuses, correct what it says, delete `CAMPAIGN` and `WORK` if it made them, and open again. From here until step 5, do not change the checkout, the CLI or the sealed folder: the next commands refuse. This text is part of the checkout too.

## 3. Run

```sh
bun run evals:value conduct --campaign "$CAMPAIGN"
bun run evals:value status --campaign "$CAMPAIGN"   # from another terminal, at any time
```

`conduct` plays one run after another. It ends with 0 when every run is done, and with 3 when it stopped and says why (`bun run` then prints an error with that code, which is normal):

| It says                                       | What to do                                                                                 |
| --------------------------------------------- | ------------------------------------------------------------------------------------------ |
| The practice is done                          | Do the check below, then `conduct` again.                                                  |
| Run N was lost                                | See that the cause is over (service, network, limit), then `conduct` again.                |
| A limit of the subscription is at 80% or more | `conduct` after the time it says. `--despite-window` goes on now, and the run may be lost. |
| Does not fit in the budget                    | Ask the owner.                                                                             |
| Lost twice, or more than 2 losses in a team   | Ask the owner.                                                                             |

To stop, press Ctrl-C once: it stops after the run that is going. A second time stops now, and that run is lost and paid for. If the machine stops, `conduct` again: it finds the run in the middle by itself.

The budget is checked before each session, not inside it, so the total can pass it by the cost of one session. A run that the budget stops is started again from its beginning if the owner raises it, and what it had spent stays spent.

**After the practice**, before the sealed projects cost anything:

```sh
bun run evals:value practice --campaign "$CAMPAIGN"
```

It shows, from the raw output of the CLI, what each session on the public sample started with, and no score. `conduct` does not go on until you run it. `compile` writes a `CLAUDE.md` and an `AGENTS.md` in the project of F, and the prompts say that no file is loaded by itself: every session starts with `CLAUDE_CODE_DISABLE_CLAUDE_MDS=1`, since the first practice showed that they were loaded. Go on only if:

1. the number of tokens in bold is far from "the two files" of the row of F that prepares the change. If it is near, or higher, they are being loaded. A "?" there is a doubt;
2. the last column has, for F, only `agentic-ddd`, names that begin with `agentic-ddd-`, and, in any session after the first, names that end with `-dev`. They are the skill and the agents that the framework installs or generates, and the owner accepted them. `none` is right too. The `-dev` names add a little to the number of item 1.

If one of them fails, or you are in doubt, stop and tell the owner: F would start with more than what was accepted.

The owner's answer goes in the record. Without the last two options the limits stay as they were:

```sh
bun run evals:value allow --campaign "$CAMPAIGN" --reason "..." --budget-usd 70 --losses-per-arm 3
```

If the answer is to stop, the rest stays missing:

```sh
bun run evals:value end --campaign "$CAMPAIGN" --reason "..."
```

## 4. Judge and read

Only after the last run. The judge shows no score, and goes on from where it was if it stops.

```sh
bun run evals:value judge --campaign "$CAMPAIGN"
bun run evals:value read --campaign "$CAMPAIGN"
```

`read` tells where the report is: the scores of P and H (and of S, if it ran) on each project, how much they swing, how many systems are complete, the cost and time of each run and session, and what the campaign would cost. Look at the table of the time: two long sessions of 60 minutes do not fit in the 90 minutes of the change, so many cuts there, or many runs with no second look, mean that the limit decided, and not the teams. It starts no session and can be repeated. If something in the evidence changed, it says which run and which file, and gives no report.

## 5. Close

```sh
bun run evals:value close --campaign "$CAMPAIGN"
```

It looks for the token in everything the pilot left, and for folders of sessions that died. If it lists something, do not publish: tell who coordinates. Otherwise:

1. Delete the token file, and ask the owner to revoke the token.
2. Delete `WORK`, after checking that nothing else will be judged.
3. Keep `CAMPAIGN` whole. The report goes to the owner. The names of the rules are sealed until the campaign ends: only the numbers are published before.
