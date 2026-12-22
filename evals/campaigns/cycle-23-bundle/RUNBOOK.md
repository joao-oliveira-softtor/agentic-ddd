# Runbook: the real run of `cycle-23-bundle`

The rules are those of `PREREGISTRATION.md`, next to this file; if the two disagree, the pre-registration wins. Run every command from the repository root. Step 1 is its own bash session; steps 2 to 8 run in one and the same session, because they share `SHA`, `RUN`, `slot` and the token.

## 0. Preconditions

- The owner has signed the version of the pre-registration that is on `main` ("No real run starts before the owner signs the version that is on `main` when the run is authorized"). For 0.3.4, look for the owner's signature on #341.
- The owner has fixed the money budget: US$ 5 (owner, 2026-12-22).
- The CI of the `sourceRef` commit is green (owner, 2026-12-22).
- Linux with bubblewrap, `claude` on `PATH`, and a clean checkout with its dependencies installed.

## 1. Authorization PR

`SHA` is the merge commit on `main` that the run measures. Start from a new branch at that commit, with a clean tree, and get the bundle hash before editing anything (the command refuses a dirty tree):

```bash
SHA=$(git rev-parse HEAD)
HASH=$(bun scripts/evals/bundle-baseline.ts "$SHA")
test -n "$HASH" && echo "$SHA $HASH" || echo "NO HASH: stop"
```

Replace the placeholder in the four manifests and in the one sentence of the pre-registration that states the current value ("All arms: ... `sourceRef` `set-at-authorization`, a placeholder replaced when the run is authorized"), and record the hash under "Still to come before any real run":

```bash
C=evals/campaigns/cycle-23-bundle
test -n "$HASH" && {
  sed -i "s/\"set-at-authorization\"/\"$SHA\"/" $C/manifests/*.json
  sed -i "s/\`set-at-authorization\`, a placeholder replaced when the run is authorized/\`$SHA\`, set when the run was authorized/" $C/PREREGISTRATION.md
  sed -i "/^Still to come before any real run/a - Bundle hash at the \`sourceRef\` \`$SHA\`: \`$HASH\`." $C/PREREGISTRATION.md
}
```

Write the new manifest hashes into the index:

```bash
bun -e '
const fs = require("fs"), crypto = require("crypto");
const dir = "evals/campaigns/cycle-23-bundle";
const index = JSON.parse(fs.readFileSync(`${dir}/index.json`, "utf8"));
for (const run of index.runs)
  run.manifest.sha256 = crypto.createHash("sha256").update(fs.readFileSync(`${dir}/${run.manifest.path}`)).digest("hex");
fs.writeFileSync(`${dir}/index.json`, JSON.stringify(index, null, 2) + "\n");
'
```

Check, commit, open the PR, wait for CI to be green, merge:

```bash
git diff --stat   # the four manifests, index.json and PREREGISTRATION.md
bun test test/evals-bundle-reading.test.ts
bun test test/evals-bundle-campaign.test.ts -t 'manifests|pre-registration|runbook|r1 and r2|P0 differs'
```

## 2. The checkout that runs

Check out `main` with the authorization merged. All three must hold: an empty status, a harness that is the same version as the `sourceRef` or newer, and the recorded bundle hash.

```bash
git status --porcelain
SHA=$(bun -e 'console.log(require("./evals/campaigns/cycle-23-bundle/manifests/b0-r1.json").sourceRef)')
git merge-base --is-ancestor "$SHA" HEAD && echo harness-ok
HASH=$(bun scripts/evals/bundle-baseline.ts "$SHA")
test -n "$HASH" && grep -F "$HASH" evals/campaigns/cycle-23-bundle/PREREGISTRATION.md || echo "HASH MISSING OR NOT RECORDED: stop"
```

## 3. Run folder, outside the repository

"Reports stay outside the repository until the results PR": the run works on a copy of the index and the manifests, so the versioned files are not touched and the checkout stays clean (`bun run evals` refuses a dirty one). Keep `RUN` somewhere that survives a reboot.

```bash
RUN=$(mktemp -d "$HOME/cycle-23-bundle.XXXXXX") && echo "$RUN"
cp -r evals/campaigns/cycle-23-bundle/index.json evals/campaigns/cycle-23-bundle/manifests "$RUN/"
mkdir "$RUN/runs"
```

## 4. Token

The owner runs `claude setup-token` and, for this campaign (exception of 2026-12-22 in the pre-registration), writes the token to one file with mode 600, outside the repository and outside `RUN`. The owner does this in a terminal of their own:

```bash
TOKEN_FILE="$HOME/.cycle-23-token"
( umask 077; set -C; read -rsp 'token: ' T && printf '%s' "$T" > "$TOKEN_FILE" ); stat -c '%a %s bytes' "$TOKEN_FILE"
```

It must say `600` and more than 0 bytes. The command does not overwrite a file: if it is empty, delete it and repeat.

The operator reads it only to export the variable in the session that runs the slots, and never prints it:

```bash
TOKEN_FILE="$HOME/.cycle-23-token"
if test -s "$TOKEN_FILE" && test "$(stat -c '%a %u' "$TOKEN_FILE")" = "600 $(id -u)"; then
  CLAUDE_CODE_OAUTH_TOKEN=$(cat "$TOKEN_FILE") && export CLAUDE_CODE_OAUTH_TOKEN && echo token-ok
else
  unset CLAUDE_CODE_OAUTH_TOKEN
  echo "TOKEN FILE MISSING OR NOT MODE 600: stop"
fi
```

An operator whose shell does not persist between commands sets `SHA` and `RUN`, defines `slot` and reads the token file again in each new shell.

## 5. Run one slot

The slots run one at a time, in the order of `index.json`. For each one, do step 5 and then step 6; start the next only after both.

```bash
slot() {
  : "${RUN:?}" "${CLAUDE_CODE_OAUTH_TOKEN:?}"
  bun run evals --config "$RUN/manifests/$1.json" --out "$RUN/runs/$1" --real --trusted-source
  echo "exit=$?"
  [ -f "$RUN/runs/$1/report.json" ] && bun -e '
const r = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"));
const attempts = r.benchmarks.flatMap((b) => b.items.flatMap((i) => i.attempts));
const usages = attempts.map((a) => a.execution.usage);
const tokens = {};
for (const u of usages)
  for (const m of Object.values(u.byModel ?? {}))
    for (const k of ["uncachedInputTokens", "cacheWriteInputTokens", "cacheReadInputTokens", "outputTokens"])
      tokens[k] = (tokens[k] ?? 0) + m[k];
const models = usages.flatMap((u) => Object.values(u.byModel ?? {}));
console.log({
  status: r.status,
  invocations: r.invocations,
  sourceCommit: r.provenance.sourceCommit,
  adapters: r.provenance.adapters,
  authSource: [...new Set(attempts.map((a) => a.execution.authSource?.value ?? "unavailable"))],
  tokens,
  reportedUSD:
    models.length && models.every((m) => m.reportedCostUSD !== undefined)
      ? models.reduce((n, m) => n + m.reportedCostUSD, 0)
      : "not reported: tokens only",
  attemptsNotFullyMeasured: usages.filter((u) => !u.byModel || u.requests?.status === "unreconciled").length,
});
' "$RUN/runs/$1/report.json"
}

slot b0-r1
slot p0-r1
slot b0-r2
slot p0-r2
```

Do not paste the four calls at once. After each one check:

- `exit=0` and `status` `completed`. Anything else (exit 1, or 130 when interrupted) stops the campaign: "The campaign stops at the first `infra_error` and is marked inconclusive", and it also stops at budget exhaustion or an authentication mismatch. If the harness failed before it had a report, the folder has `run-failure.json` instead of `report.json`.
- `invocations` is at most 10 (`maxInvocations` of the manifest).
- `sourceCommit` is `$SHA`.
- `adapters` shows the CLI version; `authSource` is `none` (the subscription token, not an API key). If it is `unavailable` or the list is empty, stop and tell the owner.
- `tokens` and `reportedUSD` (the cost the CLI reports, API-equivalent) are what this run used. Add `reportedUSD` up over the runs: above US$ 5 (owner, 2026-12-22), stop and ask the owner before the next slot: "The campaign stops at budget exhaustion or an authentication mismatch". If `reportedUSD` is not a number, or `attemptsNotFullyMeasured` is not 0 (the totals are only a floor), the budget cannot be checked: stop and ask the owner too (manager, 2026-12-22).

A new run needs a new, separate authorization; the request carries the arm and the reason only, never the results of other arms.

### Outside incident

Something outside the run broke it: a process killed by someone else, no memory, a full disk. Record it the moment you notice, while that slot is still running, from a second shell (set `RUN` there; no token needed) and without opening the output folder of the slot. A record made after the run ended is not accepted: the aggregation keeps it, lists it under `ignoredIncidents` in `reading.json`, and the run is read as it ended. Never delete or edit an entry. A record that is not accepted does not stop the campaign.

First save the evidence. Set `ID` to the running slot, as it is written in `index.json`:

```bash
ID=      # the running slot
mkdir -p "$RUN/incidents"
EVIDENCE="incidents/$ID-$(date -u +%Y%m%dT%H%M%SZ).txt"
{ date -u; df -h "$RUN"; free -h; grep oom_kill /proc/vmstat; dmesg | tail -n 50; } > "$RUN/$EVIDENCE" 2>&1
cat "$RUN/$EVIDENCE"
```

Read it. Add any output that shows the outage (a line of the system log, the message you saw), because `dmesg` may be refused to your user, and take out any secret or personal data. The file cannot change once the entry is recorded. Then record the entry, with `WHAT` as one sentence with no path or name:

```bash
WHAT=      # one sentence, in quotes
bun -e '
const fs = require("fs"), crypto = require("crypto");
const [run, id, path, description] = process.argv.slice(-4);
const stop = (why) => { console.error(`Not recorded: ${why}`); process.exit(1); };
const index = JSON.parse(fs.readFileSync(`${run}/index.json`, "utf8"));
const slot = index.runs.find((r) => r.id === id);
if (!slot) stop(`no slot "${id}" in the index (${index.runs.map((r) => r.id).join(", ")})`);
if (slot.result.status !== "not_run") stop(`slot ${id} is already recorded as ${slot.result.status}`);
if (!description.trim()) stop("WHAT is empty");
const evidence = fs.readFileSync(`${run}/${path}`);
if (!evidence.length) stop(`the evidence ${path} is empty`);
const sha256 = crypto.createHash("sha256").update(evidence).digest("hex");
const entry = { run: id, recordedAt: new Date().toISOString(), description, evidence: { path, sha256 } };
(index.incidents ??= []).push(entry);
fs.writeFileSync(`${run}/index.json.tmp`, JSON.stringify(index, null, 2) + "\n");
fs.renameSync(`${run}/index.json.tmp`, `${run}/index.json`);
console.log(JSON.stringify({ ...entry, evidence: { sha256 } }));
' "$RUN" "$ID" "$EVIDENCE" "$WHAT"
```

`Not recorded` means the index was not touched: fix what it says and run the command again. Do not run step 6 until this command has returned. Then post the printed line (it carries no machine path) right away, so the time does not come only from this machine: run `gh issue comment 207 --body-file -`, paste the line and press Ctrl-D. Never put a token, a path or a name in the comment.

A recorded incident stops the campaign after that slot, even if it completes: wait for the run to end, do step 6, leave the later slots `not_run` and go to step 7. Going on or starting again needs a new authorization from the owner. If the incident killed the harness itself there is no report: the slot stays `not_run`, which is already inconclusive.

## 6. Record the slot

Only for a slot that has a `report.json`, including one that did not complete. A slot without it, or not started, stays `not_run`. The script keeps the `incidents` of the index.

```bash
ID=b0-r1   # the slot that just ran
bun -e '
const fs = require("fs"), crypto = require("crypto");
const [run, id] = process.argv.slice(-2);
const index = JSON.parse(fs.readFileSync(`${run}/index.json`, "utf8"));
const path = `runs/${id}/report.json`;
const sha256 = crypto.createHash("sha256").update(fs.readFileSync(`${run}/${path}`)).digest("hex");
index.runs.find((r) => r.id === id).result = { status: "executed", report: { path, sha256 } };
fs.writeFileSync(`${run}/index.json.tmp`, JSON.stringify(index, null, 2) + "\n");
fs.renameSync(`${run}/index.json.tmp`, `${run}/index.json`);
' "$RUN" "$ID"
```

## 7. Reading

Run it also when the campaign stopped early: a report that did not complete is accepted, and it and the slots left `not_run` make the reading `inconclusive`. So does every accepted incident; one recorded after its run ended is listed in `ignoredIncidents` and changes nothing.

```bash
bun run evals:aggregate --campaign "$RUN/index.json" --out "$RUN/aggregate"
cat "$RUN/aggregate/reading.json"
```

`reading.json` has `outcome`, `reasons` (why it is inconclusive) and `thresholds` (the value measured for each of T1 to T8 and whether it is met). The outcomes, from the reading rule of the pre-registration:

- `inconclusive`: "Recommendation: no change; the owner decides whether to authorize a re-run."
- `recommend`: "Recommend the bundle for Haiku (a recommendation only): T1, T2, T4 and T5 all met."
- `no-change`: "the owner chooses between a further measurement and closing #122."

The decision is the owner's: "No result of this campaign changes the default model or the bundle by itself."

## 8. Close

Search the run folder for the token's value (only file names are printed):

```bash
if test -z "$CLAUDE_CODE_OAUTH_TOKEN"; then
  echo "NO TOKEN in this shell: set it again (step 4) before searching"
else
  printf '%s\n' "$CLAUDE_CODE_OAUTH_TOKEN" | grep -rlF -f - "$RUN"; echo "grep exit=$?"
fi
```

`grep exit=1` means nothing was found. `0` means the listed files hold the token. `2` means something could not be read, so the search is incomplete. On `0` or `2`, do not archive or publish the folder.

Whatever the search found, and also when the campaign stopped early, delete the token file once no slot is left to run:

```bash
rm -f "$HOME/.cycle-23-token"; test ! -e "$HOME/.cycle-23-token" && echo token-file-deleted
```

Only after `grep exit=1`, unset the token and archive:

```bash
unset CLAUDE_CODE_OAUTH_TOKEN
tar -C "$(dirname "$RUN")" -czf "$RUN.tar.gz" "$(basename "$RUN")" && sha256sum "$RUN.tar.gz"
```

Then open the results PR with the aggregate, the reading and the archive's SHA-256.

The result of the run of 2026-12-22 is in `docs/superpowers/validation/2026-12-22-cycle-23/RESULT.md`.

## 9. Cost estimate (not a budget)

From the cycle-21 `aggregate.json`, arm `a3-routed`, model `claude-haiku-5-5`: 4 invocations (`entity:Task` and `method:Task.complete`, 2 rounds) used 82 input, 67035 cache write, 624490 cache read and 23611 output tokens. With `evals/pricing.json` and the 1 h cache write, that is US$ 0.0079 per invocation in the tier up to 100k tokens and US$ 0.039 above it.

| Invocations | US$ |
| --- | --- |
| 16 (every item accepted at once) | 0.13 |
| 32 (every item corrected once) | 0.25 |
| 40 (the cap) | 0.31, or 1.57 if every request passes 100k |

This is not a maximum: the manifest limits invocations and time, not tokens. The sample is 4 invocations on 2 of the 4 items, and the token counts of the bundle and Python prompts are unknown. The figures are API-equivalent; the campaign runs on the subscription.
