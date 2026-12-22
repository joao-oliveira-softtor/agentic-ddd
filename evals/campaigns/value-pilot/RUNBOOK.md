# Runbook of the pilot (#359, task 9)

For the operator. The pilot runs F and P once on the public sample, then P four times and H once on each sealed project: 12 runs, about US$ 27 by the estimate of the design. With `"sonnetAlone": true`, if the owner wants it, Sonnet alone also runs twice on each project: 16 runs, about US$ 39. It sees whether the projects are neither too easy nor too hard; it does not compare the framework with anything.

Until the end you see only the status and the cost of each run. Do not open the files of a run or the sealed folder, and do not work on the repository's checkout that runs this.

## 1. What must exist first

1. The owner's decision, written in `campaign.json` through a pull request: `"authorization": { "by": "...", "date": "2026-..-..", "budgetUsd": 60 }`, and the acceptance of the two security limits of section 6 of the design.
2. The prompts on `main` with the fingerprint of `promptsSha256`. If they changed, the first command refuses, and the pull request that changed them has to update it.
3. CLI 2.1.354 in a file of its own. The one on the machine updates itself.
4. A new token of the subscription, in a file that only your user can read, outside every folder below. Paste it without leaving it in the history of the shell:

   ```sh
   (umask 077; read -rs TOKEN_TEXT; printf '%s' "$TOKEN_TEXT" > "$TOKEN")
   ```

5. Linux with `bubblewrap`, a clean checkout of `main` with `bun install`, and room for about 10 GB.

Set the paths once. `CAMPAIGN` and `WORK` must not exist, and must survive a restart of the machine. `WORK` must have a name that says nothing of this measurement, because a session can see it.

```sh
CAMPAIGN=... WORK=... SEALED=... CLI=... TOKEN=...
```

## 2. Open

Nothing is paid for here. It checks every fingerprint and copies the framework and the packages.

```sh
bun run evals:value open --campaign "$CAMPAIGN" --config evals/campaigns/value-pilot/campaign.json \
  --sealed "$SEALED" --work "$WORK" --cli "$CLI" --token "$TOKEN"
```

From here until step 5, do not change the checkout, the CLI or the sealed folder: the next commands refuse.

## 3. Run

```sh
bun run evals:value conduct --campaign "$CAMPAIGN"
bun run evals:value status --campaign "$CAMPAIGN"   # from another terminal, at any time
```

`conduct` plays one run after another. It ends with 0 when every run is done, and with 3 when it stopped and says why:

| It says                                       | What to do                                                                                 |
| --------------------------------------------- | ------------------------------------------------------------------------------------------ |
| The practice is done                          | Do the check below, then `conduct` again.                                                  |
| Run N was lost                                | See that the cause is over (service, network, limit), then `conduct` again.                |
| A limit of the subscription is at 80% or more | `conduct` after the time it says. `--despite-window` goes on now, and the run may be lost. |
| Does not fit in the budget                    | Ask the owner.                                                                             |
| Lost twice, or more than 2 losses in a team   | Ask the owner.                                                                             |

To stop, press Ctrl-C once: it stops after the run that is going. A second time stops now, and that run is lost and paid for. If the machine stops, `conduct` again: it finds the run in the middle by itself.

**After the practice**, before the sealed projects cost anything:

```sh
bun run evals:value practice --campaign "$CAMPAIGN"
```

It shows, from the raw output of the CLI, what each session on the public sample started with, and no score. `compile` writes a `CLAUDE.md` and an `AGENTS.md` in the project of F, and the prompts say that no file is loaded by itself. Go on only if:

1. "besides the prompt" is about the same in the "work" sessions of F, which begin with the two files, and in those of P of the same model, which begin without them. Their prompts are nearly the same, so if F is higher by about "the two files" in all of them, the files are being loaded;
2. the last column says `none`. A name there is a skill or an agent of the project that the CLI listed to that session.

If one of them fails, or you are in doubt, stop and tell the owner: F would start with something that the other teams do not have.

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

`read` tells where the report is: the scores of P and H (and of S, if it ran) on each project, how much they swing, how many systems are complete, the cost and time of each run and session, and what the campaign would cost. Look at the sessions cut by time in the change: two long sessions of 60 minutes do not fit in the 90 minutes of that stage, so many cuts there mean that the limit decided, and not the teams. It starts no session and can be repeated. If something in the evidence changed, it says which run and which file, and gives no report.

## 5. Close

```sh
bun run evals:value close --campaign "$CAMPAIGN"
```

It looks for the token in everything the pilot left, and for folders of sessions that died. If it lists something, do not publish: tell who coordinates. Otherwise:

1. Delete the token file, and ask the owner to revoke the token.
2. Delete `WORK`, after checking that nothing else will be judged.
3. Keep `CAMPAIGN` whole. The report goes to the owner. The names of the rules are sealed until the campaign ends: only the numbers are published before.
