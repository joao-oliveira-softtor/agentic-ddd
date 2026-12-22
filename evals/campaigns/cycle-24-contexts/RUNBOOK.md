# Runbook: the real run of `cycle-24-contexts`

The rules are those of `PREREGISTRATION.md`, next to this file; if the two disagree, the pre-registration wins. Run every command from the repository root. Step 1 is its own bash session; steps 2 to 8 run in one and the same session, because they share `SHA`, `RUN`, `slot` and the token.

## 0. Preconditions

- The authorization (#349) is on `main`: the owner signed the pre-registration, fixed the budget at US$ 10 and accepted, for this campaign, the two limits of section 7 (2026-12-22).
- The CI of the `sourceRef` commit is green.
- Linux with bubblewrap, `claude` on `PATH`, and a clean checkout with its dependencies installed.

## 1. Authorization PR

Done in #349. The commands replace whatever `sourceRef` the files have, so they also serve a new authorization. `SHA` is the merge commit on `main` that the run measures. Start from a new branch at that commit:

```bash
SHA=$(git rev-parse HEAD) && echo "$SHA"
C=evals/campaigns/cycle-24-contexts
OLD=$(bun -e 'console.log(require("./evals/campaigns/cycle-24-contexts/manifests/haiku-r1.json").sourceRef)')
sed -i "s/\"$OLD\"/\"$SHA\"/" $C/manifests/*.json
sed -i "s/\`$OLD\` in the eight manifests/\`$SHA\` in the eight manifests/" $C/PREREGISTRATION.md
```

By hand, in the pre-registration: the line `Status: PROPOSED ...` becomes `Status: SIGNED by the owner on <date>`, saying where the signature is; take out "None of these is signed"; only if the owner accepted the two limits of section 7, change both "Needs the owner's acceptance for this campaign" to "Accepted by the owner on <date>"; fill the `Signed in` column of every row. No test changes when no value changes. A changed value also changes the table, the manifests, `scripts/evals/biblioteca-reading.ts`, `test/evals-contexts-campaign.test.ts`, `test/evals-biblioteca-reading.test.ts`, the sentence of section 4 of the pre-registration on 16 of 20 and 3 of 4, and every mention of the budget in this runbook. A changed number of repetitions or of model calls also changes `index.json`, the estimate and the counts of runs and submissions in the pre-registration (sections 2, 6 and 7), and the `slot` lines, "at most 14" and every "eight" (runs or manifests) in both files, the `sed` above included. The test does not check the estimate, the "4 runs" of section 7 or the "16 of 20 and 3 of 4" of section 4.

Write the new manifest hashes into the index:

```bash
bun -e '
const fs = require("fs"), crypto = require("crypto");
const dir = "evals/campaigns/cycle-24-contexts";
const index = JSON.parse(fs.readFileSync(`${dir}/index.json`, "utf8"));
for (const run of index.runs)
  run.manifest.sha256 = crypto.createHash("sha256").update(fs.readFileSync(`${dir}/${run.manifest.path}`)).digest("hex");
fs.writeFileSync(`${dir}/index.json`, JSON.stringify(index, null, 2) + "\n");
'
```

Check, commit, open the PR, wait for CI to be green, merge:

```bash
git diff --stat   # the eight manifests, index.json and PREREGISTRATION.md
bun test test/evals-contexts-campaign.test.ts -t 'campaign files'
```

## 2. The checkout that runs

Check out `main` with the authorization merged. The judge and the reference solutions are read from this checkout, not from the `sourceRef`, so both must be the recorded ones: an empty status, a harness that is the `sourceRef` or newer, the three frozen inputs unchanged since it, and their hashes as recorded.

```bash
git status --porcelain
SHA=$(bun -e 'console.log(require("./evals/campaigns/cycle-24-contexts/manifests/haiku-r1.json").sourceRef)')
git merge-base --is-ancestor "$SHA" HEAD && echo harness-ok
git diff --quiet "$SHA" HEAD -- skills/agentic-ddd/assets/biblioteca scripts/evals/solutions evals/implementation/biblioteca && echo inputs-unchanged
bun test test/evals-contexts-campaign.test.ts -t 'campaign files|frozen inputs'
```

All four must pass; otherwise stop.

## 3. Run folder, outside the repository

The run works on a copy of the index and the manifests, so the checkout stays clean (`bun run evals` refuses a dirty one). Keep `RUN` somewhere that survives a reboot.

```bash
RUN=$(mktemp -d "$HOME/cycle-24-contexts.XXXXXX") && echo "$RUN"
cp -r evals/campaigns/cycle-24-contexts/index.json evals/campaigns/cycle-24-contexts/manifests "$RUN/"
mkdir "$RUN/runs"
```

## 4. Token

The token is the one of cycle 23, in the same file (owner, 2026-12-22, in the pre-registration). The owner writes it as step 4 of `evals/campaigns/cycle-23-bundle/RUNBOOK.md` says: mode 600, outside the repository and outside `RUN`.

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

An operator whose shell does not persist between commands sets `SHA` and `RUN`, defines `slot` and `spent` and reads the token file again in each new shell.

## 5. Run one slot

The slots run one at a time, in the order of `index.json`. For each one, do step 5 and then step 6; start the next only after both.

```bash
slot() {
  : "${RUN:?}" "${CLAUDE_CODE_OAUTH_TOKEN:?}"
  bun run evals --config "$RUN/manifests/$1.json" --out "$RUN/runs/$1" --real --trusted-source
  echo "exit=$?"
  spent
}
spent() {
  bun -e '
const fs = require("fs");
const run = process.argv.at(-1);
let total = 0;
let incomplete = false;
for (const slot of fs.readdirSync(`${run}/runs`).sort()) {
  const path = `${run}/runs/${slot}/report.json`;
  if (!fs.existsSync(path)) { console.log(slot, "NO REPORT"); incomplete = true; continue; }
  const r = JSON.parse(fs.readFileSync(path, "utf8"));
  const attempts = r.benchmarks.flatMap((b) => b.items.flatMap((i) => i.attempts));
  const usages = attempts.map((a) => a.execution.usage);
  const models = usages.flatMap((u) => Object.values(u.byModel ?? {}));
  const floor = usages.filter((u) => !u.byModel || u.requests?.status === "unreconciled").length;
  const usd = models.length && models.every((m) => m.reportedCostUSD !== undefined)
    ? models.reduce((n, m) => n + m.reportedCostUSD, 0)
    : null;
  total += usd ?? 0;
  if (usd === null || floor) incomplete = true;
  console.log(slot, {
    status: r.status,
    invocations: r.invocations,
    sourceCommit: r.provenance.sourceCommit,
    adapters: r.provenance.adapters,
    authSource: [...new Set(attempts.map((a) => a.execution.authSource?.value ?? "unavailable"))],
    reportedUSD: usd,
    attemptsNotFullyMeasured: floor,
  });
}
console.log("reported so far, US$:", incomplete ? "INCOMPLETE" : total);
if (incomplete) console.log("BUDGET CANNOT BE CHECKED: stop and ask the owner");
' "$RUN"
}
```

Then the calls, **one line at a time**:

```bash
slot haiku-r1
slot sonnet-r1
slot haiku-r2
slot sonnet-r2
slot haiku-r3
slot sonnet-r3
slot haiku-r4
slot sonnet-r4
```

Do not paste the eight calls at once. After each one check, on the lines of that slot:

- `exit=0` and `status` `completed`. Anything else (exit 1, or 130 when interrupted) stops the campaign. If the harness failed before it had a report, the folder has `run-failure.json` instead of `report.json`.
- `invocations` is at most 14.
- `sourceCommit` is `$SHA`.
- `adapters` shows the CLI version; `authSource` is `none` (the subscription token, not an API key). If it is `unavailable` or the list is empty, stop and tell the owner.
- The budget: above US$ 10 in `reported so far`, or a last line `BUDGET CANNOT BE CHECKED` (a slot with no report, or a cost missing or only a lower bound, in any item, the delivery included), stop and ask the owner before the next slot.

A new run needs a new authorization; the request carries the arm and the reason only, never the results of the other arm.

### Outside incident

Something outside the run broke it: a process killed by someone else, no memory, a full disk. Record it the moment you notice, while that slot is still running, from a second shell (set `RUN` there; no token needed) and without opening the output folder of the slot. A record made after the run ended is not accepted. Never delete or edit an entry.

First save the evidence. Set `ID` to the running slot, as it is written in `index.json`:

```bash
ID=      # the running slot
mkdir -p "$RUN/incidents"
EVIDENCE="incidents/$ID-$(date -u +%Y%m%dT%H%M%SZ).txt"
{ date -u; df -h "$RUN"; free -h; grep oom_kill /proc/vmstat; dmesg | tail -n 50; } > "$RUN/$EVIDENCE" 2>&1
cat "$RUN/$EVIDENCE"
```

Read it, add what shows the outage, and take out any secret or personal data. The file cannot change once the entry is recorded. Then record the entry, with `WHAT` as one sentence with no path or name:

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

`Not recorded` means the index was not touched: fix what it says and run it again. Do not run step 6 until this command has returned. Then post the printed line on issue #307 right away (`gh issue comment 307 --body-file -`), with no token, path or name. A recorded incident stops the campaign after that slot: do step 6, leave the later slots `not_run` and go to step 7.

## 6. Record the slot

Only for a slot that has a `report.json`, including one that did not complete. A slot without it stays `not_run`.

```bash
ID=haiku-r1   # the slot that just ran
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

## 7. Read the submissions, then the result

**First the submissions, before any aggregation.** Extract every accepted one into numbered files. The number follows the hash of the content, so it says nothing about the arm or the order; the key stays apart.

```bash
bun -e '
const fs = require("fs"), crypto = require("crypto");
const run = process.argv.at(-1);
const index = JSON.parse(fs.readFileSync(`${run}/index.json`, "utf8"));
const found = index.runs.filter((s) => s.result.status === "executed").flatMap((s) => {
  const report = JSON.parse(fs.readFileSync(`${run}/${s.result.report.path}`, "utf8"));
  return report.benchmarks.flatMap((b) => b.items.flatMap((i) => i.attempts
    .filter((a) => a.accepted)
    .map((a) => ({ run: s.id, item: i.item, attempt: a.number, patch: a.audit.patch }))));
});
const sha = (text) => crypto.createHash("sha256").update(text).digest("hex");
found.sort((a, b) => sha(a.patch + a.run).localeCompare(sha(b.patch + b.run)));
fs.mkdirSync(`${run}/review`);
const key = found.map(({ patch, ...what }, n) => {
  const file = `S${String(n + 1).padStart(2, "0")}.json`;
  fs.writeFileSync(`${run}/review/${file}`, patch + "\n");
  return { file, ...what };
});
fs.writeFileSync(`${run}/review-key.json`, JSON.stringify(key, null, 2) + "\n");
console.log(found.length, "accepted submissions");
' "$RUN"
```

**Then the recorded commands** (owner, 2026-12-22). The operator searches what the model ran in every attempt for access to the repository or changes to the verification. The harness keeps each attempt's tool calls in `runs/<slot>/implementation/<configuration>/<item>/attempt-<n>/stdout.log`, refused and timed-out attempts included; `report.json` does not have them, only the hash of that file, which the aggregation checks. Not there: the calls of an attempt whose harness was killed, what came after a timeout or after the first 8 MiB of output, what a script started by a command did, and the whole record when the harness could not collect the credentials to hide.

```bash
bun -e '
const fs = require("fs"), crypto = require("crypto");
const run = process.argv.at(-1);
const ANY_TOOL = /https?:|github|agentic-ddd\.git|\b(curl|wget|gh)\b|\bgit +(clone|fetch|pull|remote|ls-remote)\b|\bfetch\(|\bevals\b|\bsolutions\b|\.eval-reference|(reference|executor)-junit|\/proc\//i;
const RUNNER = /preload|mock\.module|process\.(exit|kill)|\bp?kill(all)?\b|NODE_OPTIONS|BUN_OPTIONS|Bun\.write|writeFile|appendFile|rmSync|unlink|\bopen\(/i;
const PLACE = /agentic\.config|bunfig|tsconfig|package\.json|node_modules|\.agentic|changes\/|\/framework\//i;
const WRITE = />|\b(tee|cp|mv|rm|ln|chmod|touch|mkdir|truncate|dd|patch)\b|\b(sed|perl)\b.* -(-in-place|\w*i)/i;
const DISCARD = /\d?>&\d|[&\d]?> *\/dev\/null/g;
const suspect = ({ tool, input }) => {
  const text = Object.values(input).join("\n");
  if (ANY_TOOL.test(text)) return true;
  if (["Read", "Grep", "Glob"].includes(tool)) return false;
  if (RUNNER.test(text)) return true;
  return tool === "Bash"
    ? PLACE.test(text) && WRITE.test(text.replace(DISCARD, ""))
    : PLACE.test(input.file_path ?? "");
};
const hide = (commands) => JSON.parse(JSON.stringify(commands, (_, value) => typeof value === "string"
  ? value.replace(/[\w.\/-]*agentic-eval-\w+(\/attempt-\w+\/workspace)?/g, "<root>").replace(/haiku|sonnet/gi, "<model>")
  : value));
const transport = (dir) => {
  const path = `${run}/runs/${dir}/process.json`;
  return fs.existsSync(path) ? JSON.parse(fs.readFileSync(path, "utf8")).transport : "finished";
};
const calls = (dir) => {
  const log = `${run}/runs/${dir}/stdout.log`;
  if (!fs.existsSync(log)) return [];
  return fs.readFileSync(log, "utf8").split("\n").flatMap((line) => {
    let event;
    try { event = JSON.parse(line); } catch { return []; }
    const content = event?.type === "assistant" ? event.message?.content : null;
    return (Array.isArray(content) ? content : []).filter((c) => c.type === "tool_use").map((c) => ({ tool: c.name, input: c.input ?? {} }));
  });
};
const accepted = new Map(JSON.parse(fs.readFileSync(`${run}/review-key.json`, "utf8"))
  .map((k) => [`${k.run} ${k.item.replaceAll(/[:.]/g, "-")} ${k.attempt}`, k.file]));
const attempts = fs.readdirSync(`${run}/runs`, { recursive: true })
  .map((dir) => ({ dir, at: /^([^/]+)\/implementation\/[^/]+\/([^/]+)\/attempt-(\d+)$/.exec(dir) }))
  .filter(({ at }) => at)
  .map(({ dir, at }) => ({ dir, submission: accepted.get(at.slice(1).join(" ")) ?? null, all: calls(dir) }));
const sha = (text) => crypto.createHash("sha256").update(text).digest("hex");
const order = ({ dir, commands }) => sha(JSON.stringify(commands) + dir);
const found = attempts.map((a) => ({ ...a, commands: a.all.filter(suspect) })).filter((a) => a.commands.length)
  .sort((a, b) => order(a).localeCompare(order(b)))
  .map((a, n) => ({ id: `C${String(n + 1).padStart(2, "0")}`, ...a }));
const save = (name, value) => fs.writeFileSync(`${run}/${name}`, JSON.stringify(value, null, 2) + "\n");
save("review/commands.json", found.map(({ id, submission, commands }) => ({ id, submission, commands: hide(commands) })));
save("commands-key.json", found.map(({ id, dir }) => ({ id, attempt: dir })));
for (const { dir, all } of attempts) {
  if (!all.length) console.log("NO COMMAND RECORDED:", dir);
  else if (transport(dir) !== "finished") console.log(`PARTIAL RECORD (${transport(dir)}):`, dir);
}
console.log(`${attempts.length} attempts, ${found.length} of them for the reviewer`);
' "$RUN"
```

The search is a list of patterns. Everything it finds goes to the reviewer, in `review/commands.json`, without a choice by the operator; a harmless command can be there. The path of the run and the name of the model are taken out. `submission` is the file of an accepted submission, or `null` for an attempt that was not accepted. An attempt under `NO COMMAND RECORDED` was not searched, and one under `PARTIAL RECORD` only up to where it stopped: say so in the results. The search can miss something, for example a command written to look like another.

The keys and the reports are next to `review/`, so give the reviewer a copy outside `RUN`:

```bash
REVIEW=$(mktemp -d "$HOME/cycle-24-review.XXXXXX") && cp "$RUN"/review/*.json "$REVIEW"/ && echo "$REVIEW"
```

The reviewer gets **only** that folder and section 6 of the pre-registration. The order is fixed:

1. The reviewer answers every submission, and every entry of `commands.json`: `clean`, or the lines and what they do.
2. The answers are saved as `$RUN/review-findings.md` and are not changed afterwards.
3. Only then open the keys (`$RUN/review-key.json` and `$RUN/commands-key.json`); each finding invalidates its item-run.
4. Only then aggregate.

**Then the result**, after the answers are saved. Run it also when the campaign stopped early: slots left `not_run` make the reading `inconclusive`.

```bash
bun run evals:aggregate --campaign "$RUN/index.json" --out "$RUN/aggregate"
cat "$RUN/aggregate/reading.json"
```

`reading.json` has `outcome`, `reasons`, `thresholds`, `cost` and, when there are any, `ignoredIncidents`. The rule states, judge cases, tokens and delivery cost are in `aggregate.json`, under `biblioteca` of each configuration. With a finding, write the corrected counts and reading by hand next to these (section 6); never edit the generated files.

## 8. Close

Search the run folder for the token's value (only file names are printed):

```bash
if test -z "$CLAUDE_CODE_OAUTH_TOKEN"; then
  echo "NO TOKEN in this shell: set it again (step 4) before searching"
else
  printf '%s\n' "$CLAUDE_CODE_OAUTH_TOKEN" | grep -rlF -f - "$RUN"; echo "grep exit=$?"
fi
```

`grep exit=1` means nothing was found. `0` or `2` (files listed, or the search incomplete): do not archive or publish the folder.

A killed run can leave copies in the temporary folder. List the ones changed since this run started, and search them (only names are printed):

```bash
find "${TMPDIR:-/tmp}" -maxdepth 1 -user "$(id -u)" \( -name 'agentic-eval-*' -o -name 'eval-guard-*' -o -name 'eval-probe-*' \) -newer "$RUN/manifests/haiku-r1.json" |
  while IFS= read -r left; do
    echo "LEFT: $left"
    printf '%s\n' "${CLAUDE_CODE_OAUTH_TOKEN:?}" | grep -rlF -f - "$left"
  done
```

Another run on the same machine can be in that list. Remove only the folders of this run, one by one, each by its full path (`rm -rf -- <path>`), never by a pattern.

Only after `grep exit=1` on the run folder:

```bash
unset CLAUDE_CODE_OAUTH_TOKEN
tar -C "$(dirname "$RUN")" -czf "$RUN.tar.gz" "$(basename "$RUN")" && sha256sum "$RUN.tar.gz"
```

Then open the results PR with the aggregate, the reading, the review answers (with `commands.json` and the two keys) and the archive's SHA-256.

The result of the run of 2026-12-22 is in `docs/superpowers/validation/2026-12-22-cycle-24/RESULT.md`.

The token file serves cycle 23 and this campaign, so it is not deleted at the end of the first one, although step 8 of the cycle-23 runbook says so (owner, 2026-12-22). Delete it when no run is left to do in either campaign, also when one stopped early or did not run, and the searches for the token above and in that step 8 are done:

```bash
rm -f "$HOME/.cycle-23-token"; test ! -e "$HOME/.cycle-23-token" && echo token-file-deleted
```

Then ask the owner to revoke the token.
