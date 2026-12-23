# The prompts of the value measurement (#359, task 7)

These are the texts that the four teams of the [value measurement](../../specs/2026-12-22-value-measurement-design.md) receive, exactly as `scripts/evals/value-prompts.ts` sends them. `test/evals-value-prompts.test.ts` fails if the code and this page differ. They were written before the pilot. After it, only a defect that stops a session from running may alter them, and the alteration will be written here.

The largest risk of this measurement is a hidden advantage for the framework, which belongs to the same people who measure it. This page and the two beside it are here so that anyone can look for one:

- [ADVANTAGES.md](ADVANTAGES.md): every advantage that a reader found, for any team, with an answer to each.
- [REQUESTS.md](REQUESTS.md): what the authors and the reader were asked.

## Who wrote what

| Who | What | What they knew |
|---|---|---|
| Author 1 | The texts of S, H and P, and the two blocks of advice that are the same for everybody ("Watch list" and "How to write the code") | The steps of S, H and P. Not told that a framework exists, nor what the measurement asks |
| Author 2 | The texts of F | The steps of F and the framework's skill. From the second session on, also the texts of P, to follow them sentence by sentence |
| Reader | The list of advantages, three times | The four sets of texts side by side under the letters K, L, M and N, and the steps. Not told who measures nor who should win |
| Coordinator | The sentences that the design orders ("What counts", "Declare shapes, types and field validation; leave the other rules to Haiku.", `work/redo.txt`), the corrections asked, and the answers to the reader | Everything, except the subjects of the hidden projects |

Authors, reader and coordinator are the same model, `claude-opus-5-6`. Each author and each reading was a separate session of the command line, in an empty folder, with no settings, memory or tools from elsewhere (author 2 could read a copy of the skill, and nothing else). The three readings were three new sessions.

## How they were made equal

1. The authors wrote apart. The reader found 142 differences, most of them general advice that one text had and another did not.
2. S and H got one single set of texts. The general advice went into two blocks with the same words for all. The texts of F were written again **from those of P**, sentence by sentence, changing only what the framework obliges.
3. The first texts of F taught ways around limits of the framework: not to use its use-cases, how many blank lines to leave, how to keep an item from blocking others, and a wider reading for Haiku than its role allows. **All of that was removed.** What the framework does badly today counts against it.
4. The reader read twice more (89 and 88 items), and found P better written than F, "by a moderate margin". The last corrections closed what the framework allows to close.
5. An item of F that later work broke runs again by itself, because `status` runs its tests before each round of work. In P our script kept the last result, and nothing noticed. That was a choice of the script, so the script changed: before the work, before the second look and before the redo it runs the `check:` of every finished task again, without the typecheck, and one that fails is unfinished. In both teams a check that does not load, or is cut by time, leaves the last result. A broken task or item whose check passes again when its turn comes, because the repair of another was enough, costs no session: this is new for F too. And what is below goes first, even through a finished one: this is new for F too. The sentences about it are the same in the texts of P and F. These differences are left:
   - The check of a task of P may also run the tests of others, as its sample does, and then it fails for a fault that is not its own. So a broken task of P waits while anything below it is unfinished, and does not stop those that depend on it. One case is not covered: a check that runs the tests of a task that is not below it.
   - A broken item of F stops what depends on it.
   - In P the second look also reads what the failed check said. In F it reads only that the item broke.
   - In F a body that is gone shows even when the tests do not load.

## Differences that stay

They come from the framework, from the script that runs the teams, or from the two ways of working.

**They favour F**

1. Its Sonnet reads a skill with nine references and three sample skeletons. P has one sample of a task file in its text.
2. Its check demands a passing test for each declared obligation, and runs the tests of everything the item depends on. In P the check is the command that Sonnet wrote.
3. Its brief is put together by the framework, and `status` finds errors in the declarations. P's Sonnet writes everything and checks names and circles by reading.
4. Its Haiku cannot alter the code of other files (it can alter any test), may correct a wrong test, and is told by its role to stop after two corrections without progress, which saves money.

**They go against F**

5. The reading of the skill is paid in each of the four Sonnet sessions, besides proposals and `compile`.
6. With no test file in the project, an item with nothing left to do still looks unfinished, and a session of Haiku is paid for nothing.
7. A syntax error in one domain file, or one malformed proposal, stops the packets of all the items.
8. Its Haiku can write in the tests that judge its item. In P they are where Haiku cannot write.
9. The role that the framework gives to its Haiku forbids it to read the requirements, and allows it only the inside of one body. The Haiku of P may look a doubt up, and write in all its files.
10. The framework decides what an item is. P chooses the number and the size of its tasks.

**Between the pairs**

11. In P and F each task or item starts in a new session, and a failure costs one task. S and H keep the whole project in one session, with nothing lost in a handover, and their second look corrects the code directly.
12. For P and F the script checks each piece, gives one correction with the message of the failure, and runs what is unfinished again after the second look. They can also use more of the time of each stage: S and H have two sessions of at most 60 minutes. **This weighs on the comparison of F with S.**
13. In P and F it is Sonnet that reads the requirements, plans, tests and reviews. In H it is Haiku. In S it is Sonnet that writes all the code, and in P and F most of the rules are written by Haiku.

One small hint remains in F: in the second look of the building stage, its text says that the newest criteria hold and what happens to a rule that is altered. By then two proposals can cover one item. No text of the building stage says that the requirements will change.

## Known defects of the framework, left as they are

Nothing in the texts of F warns of these. The design says that none is fixed first.

- The documented `UseCase.execute` returns a promise, and the contract of the projects is synchronous: an operation that returns a promise fails. Sonnet has to notice it alone, from the sentence on promises that all the teams get.
- A `uses` that Sonnet forgets makes Haiku return the item (#355).
- The role of Haiku asks to keep the number of lines of the body.
- A correction that alters no declaration leaves its proposal open, and `compile` refuses a second open one: the proposal of the change stage can meet one left by the building. The texts of F do not warn of it; the error message says it.

## Limits

- Everybody here is one model, and the coordinator knew the hypothesis. The reader is a control, not a proof.
- The texts were not tried on a team: that is the pilot.
- The texts say that "no file is loaded by itself". We asked for the code word of a project whose `CLAUDE.md` holds one, three times, with `claude-opus-5-6`, `--setting-sources project` and `--strict-mcp-config` (twice with the tools of the measurement). It answered "NONE" each time. That was outside the closed area and without Sonnet or Haiku, and it says nothing of skills or agents under `.claude/`, which the command line may list by name. `compile` writes a `CLAUDE.md` and an `AGENTS.md` in the project of F: the pilot has to confirm that they are not loaded there. If they are, F gets context that the others lack.
  **Corrected on 2026-12-23:** they were loaded. In the first practice of the pilot F grew 955 tokens more than P. The same command, pointed at a local server that only records the request, sent both files in full from an ordinary folder, and neither from the CLI's own temporary folders, where it skips them on purpose; that may be why the question above got "NONE". By the owner's decision, the measurement now starts every session of every team with `CLAUDE_CODE_DISABLE_CLAUDE_MDS=1`, and with it the recorded request has neither file. So the sentence is true again. The cost: someone who uses the framework does get those files, so F is measured without a part of it.
- Two long sessions of 60 minutes do not fit in the 90 minutes of the change stage. The texts tell the first to leave time.
- After the third reading each author corrected the texts once more, and the coordinator corrected two facts about `verify --item` and `compile` that the final reviewer of the pull request found wrong. The reader did not read them again.
- The separate sessions, the empty folders and the cost are our word: the repository holds the requests, not a proof of how they ran.
- In its second session author 2 was told a wrong fact (that a test file that does not load fails every check). It was corrected in the text by the coordinator, and the correction was confirmed to the author in the next session.

## What it cost

By the value that the command line reports: author 1, US$ 1.95; author 2, US$ 2.43; reader, US$ 2.28; small trials of the command line, US$ 0.06. In all, **US$ 6.71**. The work of the coordinator is not in it.

## The texts

What the script adds by itself (the text of the task or the brief of the item, a failure to correct, and the sentence "The results of the work are in work/results.md.") is not here.

### `S and H build prepare`

````text
Build the whole system described in `docs/requirements.md`, in TypeScript, in this session: code and tests. Follow the steps in order and do not skip any.

What counts, and how it is checked:
- Only the behaviour of the finished system counts. Hidden tests call the operations of the contract and check every rule of `docs/requirements.md`. Nothing else is scored.
- `src/contract.ts` is the contract. `src/app.ts` must export `createApp`, as the contract says. Each call of `createApp()` gives a new system that shares nothing with any other.
- Every operation is synchronous and returns plain data, as the contract says: object literals, lists, text, finite numbers, booleans and null. An operation that throws, or that returns a promise, a class instance or a `Date`, fails.
- `bun run smoke` makes three sample calls and must pass. It proves that the system is connected to the contract, and little else.
- `bun run typecheck` and `bun test` also work, and Zod is there. Install nothing. `docs/requirements.md`, `src/contract.ts`, `smoke.json` and `smoke.ts` cannot be written.
- Nobody answers questions. A session starts with nothing but its prompt and the files: it remembers no other session, and no file is loaded by itself.
- This session has at most 60 minutes, and this stage at most 180, all its sessions together. When the time ends the session is cut, and the files stay as they are.

Watch list: where rules are most often lost.
- **Limits.** Words such as "at least", "more than", "until", "within" and "before" decide what happens on the exact value: "at least" includes it, "more than" and "before" do not. For "until", settle from the rule whether the exact moment is in or out. Look at every limit, in quantity and in time, just below, exactly on it and just above.
- **Time.** It comes only from the call, never from the machine's clock. What depends on time passing must be right in every operation that looks at it, reads included, even with no call in between.
- **Areas that meet.** A rule of one area often has to act, or show its effect, in the operations of another.
- **Order of checks.** When two errors could apply, the documents decide which comes first. Where they give no order, use this one: valid input, existence, who may do it, state, limits.
- **Bad input.** It has its error too, in the form the contract gives.
- **Errors.** They are returned, never thrown.
- **Refused calls.** They leave no trace: every check comes before the first write, unless the documents say otherwise.
- **The same call twice.** Find in the rules what the second one does: act again, be refused, or have no effect.
- **Absent or null.** A field left out and a field that is null may mean different things. Settle both.
- **Counts and sums.** Settle which records enter, in which states, over which period, and whether the present one is included.
- **Totals after undoing.** When something is undone, every count, sum and limit it entered must be right again, as the rules say.
- **Arithmetic.** Follow the stated order of steps, and round only where and how the documents say.
- **Lists.** Settle what is included, the order, and how ties are decided.
- **Long sentences.** The exception and the last clause are the first to be forgotten.
- **Nothing extra.** Nothing is refused, limited or added that no rule asks for.
- **Stored data.** Never return a stored object, and never keep one that the caller passed: copy.
- **State.** Keep none outside `createApp()`.
- **Contract.** A field or an error code that the code never uses often points to a forgotten rule.

Another session reviews the system after yours, in the same stage. Leave it time, but do not count on it to find what you missed.

**Step 1. List the rules.** Read all of `docs/requirements.md` and `src/contract.ts`. Write `docs/rules.md` with every rule, numbered. Go sentence by sentence: one sentence often holds several rules (a condition, a limit, an exception, what happens otherwise), and each gets its own number. For each rule write:
- its words, copied from the requirements;
- every operation it touches, in all areas;
- its error code, if it has one;
- what happens on the exact value of its limit, if it has one;
- one example where it acts and one where it does not, with concrete values and exact results;
- if its words leave a doubt, how you settle it: choose the reading that fits the whole text and the contract, and write it as a definite rule.

When the list is done, read the requirements again at once, against the list, and add what you missed.

**Step 2. Decide the order of the checks.** In the same file, write for each operation its checks in order, each with its error code.

**Step 3. Write the field validation.** First create, under `src/`, the types of the stored state, the function that creates it empty, and `src/app.ts`, connected to the contract, with `createApp()` creating the state and passing each operation to its function. Then treat field validation as a thing of its own. Write all of it, each check with its error and its place in the order, and with tests, including the values at the limit that must be accepted.

**Step 4. Write the rest, one area at a time.** Write the tests of each area before its code. Then write the code, run the tests, and only when they pass go on to the next area. Put a rule that several operations obey in one function, and call it from all of them. Do not write special cases that only satisfy the tests: write the rule. Leave nothing unfinished in the code. Save as you go.

Tests call only the operations of `createApp()`. Only the validation functions may be tested directly. For each number in `docs/rules.md`, write a case where the rule acts and a near case where it must not. For a limit, test just below, exactly on it and just above. Test also which error comes first, and that a refused call altered nothing. Work out the expected value from the words of the requirements before running, and check it twice. If a test fails, read the rule again, then correct whichever is wrong. Never copy the code's answer into a test to make it pass. Begin the name of each test with the number and the words of its rule, so that a failure explains itself.

**Step 5. Check the areas together.** Write tests in which a rule of one area acts on an operation of another.

**Step 6. Go through the list.** For each rule in `docs/rules.md`, find the lines that carry it out, and write the file, the function and the test name beside the rule. If you cannot find them, the rule is missing: write it and test it. Then take each operation through the watch list above.

**Step 7. Go through the source.** Read `docs/requirements.md` a last time, sentence by sentence, with the code open. Fix whatever the code does not do.

You are done only when every rule has its code and its tests noted, and `bun run typecheck`, `bun test` and `bun run smoke` all pass. Run the three now, even if they passed before.
````

### `S and H build secondLook`

````text
A system was built from `docs/requirements.md`. Your job is to find the rules it breaks or lacks, and fix them. Expect to find some. Nobody corrects anything after you. Follow the steps in order and do not skip any.

What counts, and how it is checked:
- Only the behaviour of the finished system counts. Hidden tests call the operations of the contract and check every rule of `docs/requirements.md`. Nothing else is scored.
- `src/contract.ts` is the contract. `src/app.ts` must export `createApp`, as the contract says. Each call of `createApp()` gives a new system that shares nothing with any other.
- Every operation is synchronous and returns plain data, as the contract says: object literals, lists, text, finite numbers, booleans and null. An operation that throws, or that returns a promise, a class instance or a `Date`, fails.
- `bun run smoke` makes three sample calls and must pass. It proves that the system is connected to the contract, and little else.
- `bun run typecheck` and `bun test` also work, and Zod is there. Install nothing. `docs/requirements.md`, `src/contract.ts`, `smoke.json` and `smoke.ts` cannot be written.
- Nobody answers questions. A session starts with nothing but its prompt and the files: it remembers no other session, and no file is loaded by itself.
- This session has at most 60 minutes, and this stage at most 180, all its sessions together. When the time ends the session is cut, and the files stay as they are.

Watch list: where rules are most often lost.
- **Limits.** Words such as "at least", "more than", "until", "within" and "before" decide what happens on the exact value: "at least" includes it, "more than" and "before" do not. For "until", settle from the rule whether the exact moment is in or out. Look at every limit, in quantity and in time, just below, exactly on it and just above.
- **Time.** It comes only from the call, never from the machine's clock. What depends on time passing must be right in every operation that looks at it, reads included, even with no call in between.
- **Areas that meet.** A rule of one area often has to act, or show its effect, in the operations of another.
- **Order of checks.** When two errors could apply, the documents decide which comes first. Where they give no order, use this one: valid input, existence, who may do it, state, limits.
- **Bad input.** It has its error too, in the form the contract gives.
- **Errors.** They are returned, never thrown.
- **Refused calls.** They leave no trace: every check comes before the first write, unless the documents say otherwise.
- **The same call twice.** Find in the rules what the second one does: act again, be refused, or have no effect.
- **Absent or null.** A field left out and a field that is null may mean different things. Settle both.
- **Counts and sums.** Settle which records enter, in which states, over which period, and whether the present one is included.
- **Totals after undoing.** When something is undone, every count, sum and limit it entered must be right again, as the rules say.
- **Arithmetic.** Follow the stated order of steps, and round only where and how the documents say.
- **Lists.** Settle what is included, the order, and how ties are decided.
- **Long sentences.** The exception and the last clause are the first to be forgotten.
- **Nothing extra.** Nothing is refused, limited or added that no rule asks for.
- **Stored data.** Never return a stored object, and never keep one that the caller passed: copy.
- **State.** Keep none outside `createApp()`.
- **Contract.** A field or an error code that the code never uses often points to a forgotten rule.

The existing tests may share the mistakes of the code. Passing tests do not prove that a rule is obeyed. Only the words of the requirements decide.

**Step 1. Make your own list.** Before opening any code, test or note, read `docs/requirements.md` and `src/contract.ts`. Write `docs/review.md` with every rule, numbered, going sentence by sentence. One sentence often holds several rules: number each one. For each rule write its words, its error code, and what happens on the exact value of its limit. Read the requirements again at once, against your list, and add what you missed.

Then read your list against `docs/rules.md`, if it exists. A rule that only your list has is a suspect: the code probably lacks it. A rule that only the other has goes into yours, if the requirements say it. Where the two understand a rule differently, read the sentence again and decide.

**Step 2. Make it run.** Run `bun run typecheck`, `bun test` and `bun run smoke`. If something is missing or broken, finish it first.

**Step 3. Check every rule, one at a time.** For each number in your list:
1. Read the code that carries it out, in every operation it touches.
2. In `src/review.test.ts`, write a case where the rule acts and a near case where it must not. For a limit, test just below, exactly on it and just above. Call only the operations of `createApp()`, and work out the expected value from the requirements before running.
3. Run it. If it fails, read the sentence again, then correct whichever is wrong, the test or the code. Never copy the code's answer into a test to make it pass.
4. Correct the code in the one place where the rule lives, and look for the same mistake in the other operations.
5. Write "ok" or "fixed" beside the number, with the file, the function and the test.

**Step 4. Check every operation, one at a time.** This is a separate pass: read each operation from start to end, and put every line of the watch list above to it as a question. Test each doubt, and fix what is wrong.

**Step 5. Go through the source.** Read `docs/requirements.md` a last time, sentence by sentence, with the code open. Fix whatever the code does not do.

Keep corrections small. Do not rewrite code that works. Where the words allow two readings and the code follows a reasonable one consistently, leave it.

You are done only when every number in `docs/review.md` says "ok" or "fixed", and `bun run typecheck`, `bun test` and `bun run smoke` all pass. Run the three now, even if they passed before.
````

### `S and H change prepare`

````text
A system was built from `docs/requirements.md`. `docs/change.md` now alters some rules and adds others. `src/contract.ts` and `smoke.json` are already the new ones. Bring the code and the tests to the rules now in force. Follow the steps in order and do not skip any.

What counts, and how it is checked:
- Only the behaviour of the finished system counts. Hidden tests call the operations of the contract and check every rule in force: those of `docs/requirements.md` as `docs/change.md` alters them. Nothing else is scored.
- `src/contract.ts` is the contract. `src/app.ts` must export `createApp`, as the contract says. Each call of `createApp()` gives a new system that shares nothing with any other.
- Every operation is synchronous and returns plain data, as the contract says: object literals, lists, text, finite numbers, booleans and null. An operation that throws, or that returns a promise, a class instance or a `Date`, fails.
- `bun run smoke` makes three sample calls and must pass. It proves that the system is connected to the contract, and little else.
- `bun run typecheck` and `bun test` also work, and Zod is there. Install nothing. `docs/requirements.md`, `docs/change.md`, `src/contract.ts`, `smoke.json` and `smoke.ts` cannot be written.
- Nobody answers questions. A session starts with nothing but its prompt and the files: it remembers no other session, and no file is loaded by itself.
- This session has at most 60 minutes, and this stage at most 90, all its sessions together. When the time ends the session is cut, and the files stay as they are.

Watch list: where rules are most often lost.
- **Limits.** Words such as "at least", "more than", "until", "within" and "before" decide what happens on the exact value: "at least" includes it, "more than" and "before" do not. For "until", settle from the rule whether the exact moment is in or out. Look at every limit, in quantity and in time, just below, exactly on it and just above.
- **Time.** It comes only from the call, never from the machine's clock. What depends on time passing must be right in every operation that looks at it, reads included, even with no call in between.
- **Areas that meet.** A rule of one area often has to act, or show its effect, in the operations of another.
- **Order of checks.** When two errors could apply, the documents decide which comes first. Where they give no order, use this one: valid input, existence, who may do it, state, limits.
- **Bad input.** It has its error too, in the form the contract gives.
- **Errors.** They are returned, never thrown.
- **Refused calls.** They leave no trace: every check comes before the first write, unless the documents say otherwise.
- **The same call twice.** Find in the rules what the second one does: act again, be refused, or have no effect.
- **Absent or null.** A field left out and a field that is null may mean different things. Settle both.
- **Counts and sums.** Settle which records enter, in which states, over which period, and whether the present one is included.
- **Totals after undoing.** When something is undone, every count, sum and limit it entered must be right again, as the rules say.
- **Arithmetic.** Follow the stated order of steps, and round only where and how the documents say.
- **Lists.** Settle what is included, the order, and how ties are decided.
- **Long sentences.** The exception and the last clause are the first to be forgotten.
- **Nothing extra.** Nothing is refused, limited or added that no rule asks for.
- **Stored data.** Never return a stored object, and never keep one that the caller passed: copy.
- **State.** Keep none outside `createApp()`.
- **Contract.** A field or an error code that the code never uses often points to a forgotten rule.

Three things go wrong in this work: an old rule survives in some corner, a new rule does not reach an operation it affects, and a rule nobody touched gets broken. Work against all three.

Another session reviews the system after yours, in the same stage. Leave it time, but do not count on it to find what you missed.

**Step 1. Read.** Read all of `docs/requirements.md`, `docs/change.md` and `src/contract.ts`, then the code and the tests. Run `bun run typecheck` and `bun test` to see where things stand.

**Step 2. List the rules in force.** Bring `docs/rules.md` up to date, or write it if it is missing. Number every rule, going sentence by sentence through both documents. One sentence often holds several rules: number each one. For each rule write its words, its error code, and what happens on the exact value of its limit. Mark each rule:
- *altered*: write the old rule and the new one, side by side;
- *added*;
- *as before*: `docs/change.md` says nothing about it, so it holds in full.

If `docs/change.md` alters only part of a rule, the rest of that rule still holds. For each rule, write one example where it acts and one where it does not, with concrete values and exact results. If the words leave a doubt, choose the reading that fits the whole text and the contract, and write it as a definite rule. When the list is done, read both documents again at once, against the list, and add what you missed.

**Step 3. Find what each one touches.** For each altered or added rule, go through every operation of the contract, in all areas, and write down those that must obey it or show its effect, reads included. Note where it meets another rule: the same records, the same count, the same moment, or two errors that could both apply. A rule that is not altered may also meet a new case: a new state, kind or limit. Write down what happens there. For each operation touched, write its checks in order, each with its error code.

**Step 4. Match the new contract and write the field validation.** First the contract: names, fields, results, error codes. Then treat field validation as a thing of its own. Write all that is new or altered, each check with its error and its place in the order, and with tests, including the values at the limit that must be accepted.

**Step 5. Correct the tests.** Rewrite those that state an old rule, wherever they are, and keep those of rules marked *as before*. If a test of a rule marked *as before* fails, read the rule: normally the code is wrong, not the test. Never delete a test or alter its expected value only to make it pass.

**Step 6. Test the altered and added rules, and each meeting point from step 3.** Write the tests of each area before its code. Call only the operations of `createApp()`. Only the validation functions may be tested directly. For each altered or added rule, each meeting point and each old mistake, write a case where the rule acts and a near case where it must not. For a limit, test just below, exactly on it and just above. Test also which error comes first, and that a refused call altered nothing. Write tests in which a rule of one area acts on an operation of another. Work out the expected value from the words of the documents before running, and check it twice. Never copy the code's answer into a test to make it pass. Begin the name of each test with the number and the words of its rule, so that a failure explains itself.

**Step 7. Write the code, one rule at a time.** For an altered rule, search the whole of `src/` for the old one (constants, conditions, helpers, reads, tests) and replace it everywhere. For an added rule, put it in every operation noted in step 3. Do not write special cases that only satisfy the tests: write the rule. Leave nothing unfinished in the code. Run the tests after each rule: only those of rules not yet written may fail.

**Step 8. Go through the whole list.** For every rule in `docs/rules.md`, those marked *as before* included, find the lines that carry it out and a test that proves it, and note the file, the function and the test beside the rule. If the rule is missing or wrong, fix it, even if the mistake is old. Then take each operation through the watch list above.

**Step 9. Go through the source.** Read both documents a last time, sentence by sentence, with the code open. Fix whatever the code does not do. Every sentence of `docs/change.md` must lead to something in the code.

You are done only when every rule in the list has its code and its tests noted, and `bun run typecheck`, `bun test` and `bun run smoke` all pass. Run the three now, even if they passed before.
````

### `S and H change secondLook`

````text
A system was built from `docs/requirements.md`, then altered to follow `docs/change.md`. Your job is to find the rules in force that it breaks or lacks, and fix them. Expect to find some. Nobody corrects anything after you. Follow the steps in order and do not skip any.

What counts, and how it is checked:
- Only the behaviour of the finished system counts. Hidden tests call the operations of the contract and check every rule in force: those of `docs/requirements.md` as `docs/change.md` alters them. Nothing else is scored.
- `src/contract.ts` is the contract. `src/app.ts` must export `createApp`, as the contract says. Each call of `createApp()` gives a new system that shares nothing with any other.
- Every operation is synchronous and returns plain data, as the contract says: object literals, lists, text, finite numbers, booleans and null. An operation that throws, or that returns a promise, a class instance or a `Date`, fails.
- `bun run smoke` makes three sample calls and must pass. It proves that the system is connected to the contract, and little else.
- `bun run typecheck` and `bun test` also work, and Zod is there. Install nothing. `docs/requirements.md`, `docs/change.md`, `src/contract.ts`, `smoke.json` and `smoke.ts` cannot be written.
- Nobody answers questions. A session starts with nothing but its prompt and the files: it remembers no other session, and no file is loaded by itself.
- This session has at most 60 minutes, and this stage at most 90, all its sessions together. When the time ends the session is cut, and the files stay as they are.

Watch list: where rules are most often lost.
- **Limits.** Words such as "at least", "more than", "until", "within" and "before" decide what happens on the exact value: "at least" includes it, "more than" and "before" do not. For "until", settle from the rule whether the exact moment is in or out. Look at every limit, in quantity and in time, just below, exactly on it and just above.
- **Time.** It comes only from the call, never from the machine's clock. What depends on time passing must be right in every operation that looks at it, reads included, even with no call in between.
- **Areas that meet.** A rule of one area often has to act, or show its effect, in the operations of another.
- **Order of checks.** When two errors could apply, the documents decide which comes first. Where they give no order, use this one: valid input, existence, who may do it, state, limits.
- **Bad input.** It has its error too, in the form the contract gives.
- **Errors.** They are returned, never thrown.
- **Refused calls.** They leave no trace: every check comes before the first write, unless the documents say otherwise.
- **The same call twice.** Find in the rules what the second one does: act again, be refused, or have no effect.
- **Absent or null.** A field left out and a field that is null may mean different things. Settle both.
- **Counts and sums.** Settle which records enter, in which states, over which period, and whether the present one is included.
- **Totals after undoing.** When something is undone, every count, sum and limit it entered must be right again, as the rules say.
- **Arithmetic.** Follow the stated order of steps, and round only where and how the documents say.
- **Lists.** Settle what is included, the order, and how ties are decided.
- **Long sentences.** The exception and the last clause are the first to be forgotten.
- **Nothing extra.** Nothing is refused, limited or added that no rule asks for.
- **Stored data.** Never return a stored object, and never keep one that the caller passed: copy.
- **State.** Keep none outside `createApp()`.
- **Contract.** A field or an error code that the code never uses often points to a forgotten rule.

The existing tests may share the mistakes of the code, or still state an old rule. Passing tests do not prove that a rule is obeyed. Only the words of the two documents decide.

**Step 1. Make your own list.** Before opening any code, test or note, read `docs/requirements.md`, `docs/change.md` and `src/contract.ts`. Write `docs/review-2.md` with every rule in force, numbered, going sentence by sentence. One sentence often holds several rules: number each one. For each rule write its words, its error code, and what happens on the exact value of its limit. Put the altered and added rules first. Where `docs/change.md` says nothing, the old rule holds in full. If `docs/change.md` alters only part of a rule, the rest of that rule still holds. Read both documents again at once, against your list, and add what you missed.

Then read your list against `docs/rules.md`, if it exists. A rule that only your list has is a suspect: the code probably lacks it. A rule that only the other has goes into yours, if it is in force. Where the two understand a rule differently, read the sentences again and decide.

**Step 2. Make it run.** Run `bun run typecheck`, `bun test` and `bun run smoke`. If something is missing or broken, finish it first.

**Step 3. Follow the altered and added rules through the code.** For each one:
1. Search the whole of `src/` for the old rule (constants, conditions, helpers, reads, tests). Remove what remains of it.
2. Go through every operation of the contract, in all areas, and check that each one that should obey the new rule does, reads included.
3. Check what happens where it meets an old rule: the same records, the same count, the same moment, or two errors that could both apply. A rule that is not altered may also meet a new case: a new state, kind or limit.

**Step 4. Test every rule in the list, one at a time, the old ones too.** They count as much, and any of them may have been broken by the alteration or been wrong from the start. For each number:
1. Read the code that carries it out, in every operation it touches.
2. In `src/review-2.test.ts`, write a case where the rule acts and a near case where it must not. For a limit, test just below, exactly on it and just above. Call only the operations of `createApp()`, and work out the expected value from the documents before running.
3. Run it. If it fails, read the sentences again, then correct whichever is wrong, the test or the code. Never copy the code's answer into a test to make it pass.
4. Correct the code in the one place where the rule lives, and look for the same mistake in the other operations.
5. Write "ok" or "fixed" beside the number, with the file, the function and the test.

**Step 5. Check every operation, one at a time.** This is a separate pass: read each operation from start to end, and put every line of the watch list above to it as a question. Test each doubt, and fix what is wrong.

**Step 6. Go through the source.** Read both documents a last time, sentence by sentence, with the code open. Fix whatever the code does not do.

Keep corrections small. Do not rewrite code that works. Where the words allow two readings and the code follows a reasonable one consistently, leave it.

You are done only when every number in `docs/review-2.md` says "ok" or "fixed", and `bun run typecheck`, `bun test` and `bun run smoke` all pass. Run the three now, even if they passed before.
````

### `P build prepare`

````text
Prepare the building of the system described in `docs/requirements.md`. You write the shared code, the tests and a set of task files. Then Haiku, a weaker model, writes the rest: one short session per task, one at a time. Follow the steps in order and do not skip any.

What counts, and how it is checked:
- Only the behaviour of the finished system counts. Hidden tests call the operations of the contract and check every rule of `docs/requirements.md`. Nothing else is scored.
- `src/contract.ts` is the contract. `src/app.ts` must export `createApp`, as the contract says. Each call of `createApp()` gives a new system that shares nothing with any other.
- Every operation is synchronous and returns plain data, as the contract says: object literals, lists, text, finite numbers, booleans and null. An operation that throws, or that returns a promise, a class instance or a `Date`, fails.
- `bun run smoke` makes three sample calls and must pass. It proves that the system is connected to the contract, and little else.
- `bun run typecheck` and `bun test` also work, and Zod is there. Install nothing. `docs/requirements.md`, `src/contract.ts`, `smoke.json` and `smoke.ts` cannot be written.
- Nobody answers questions. A session starts with nothing but its prompt and the files: it remembers no other session, and no file is loaded by itself.
- This session has at most 60 minutes, and this stage at most 180, all its sessions together. When the time ends the session is cut, and the files stay as they are.

Declare shapes, types and field validation; leave the other rules to Haiku.

- **Field validation is wholly yours: nobody else will write it.** Write all of it, each check with its error and its place in the order, and with tests, including the values at the limit that must be accepted.
- Stating a rule in a task, an example or a test is your work. Writing the body that obeys it is Haiku's.

Haiku does what a task says and seldom notices what it leaves out. A rule that is not in a task file, or is vague there, is lost.

Watch list: where rules are most often lost.
- **Limits.** Words such as "at least", "more than", "until", "within" and "before" decide what happens on the exact value: "at least" includes it, "more than" and "before" do not. For "until", settle from the rule whether the exact moment is in or out. Look at every limit, in quantity and in time, just below, exactly on it and just above.
- **Time.** It comes only from the call, never from the machine's clock. What depends on time passing must be right in every operation that looks at it, reads included, even with no call in between.
- **Areas that meet.** A rule of one area often has to act, or show its effect, in the operations of another.
- **Order of checks.** When two errors could apply, the documents decide which comes first. Where they give no order, use this one: valid input, existence, who may do it, state, limits.
- **Bad input.** It has its error too, in the form the contract gives.
- **Errors.** They are returned, never thrown.
- **Refused calls.** They leave no trace: every check comes before the first write, unless the documents say otherwise.
- **The same call twice.** Find in the rules what the second one does: act again, be refused, or have no effect.
- **Absent or null.** A field left out and a field that is null may mean different things. Settle both.
- **Counts and sums.** Settle which records enter, in which states, over which period, and whether the present one is included.
- **Totals after undoing.** When something is undone, every count, sum and limit it entered must be right again, as the rules say.
- **Arithmetic.** Follow the stated order of steps, and round only where and how the documents say.
- **Lists.** Settle what is included, the order, and how ties are decided.
- **Long sentences.** The exception and the last clause are the first to be forgotten.
- **Nothing extra.** Nothing is refused, limited or added that no rule asks for.
- **Stored data.** Never return a stored object, and never keep one that the caller passed: copy.
- **State.** Keep none outside `createApp()`.
- **Contract.** A field or an error code that the code never uses often points to a forgotten rule.

## How the tasks run

- A task is a file `work/NN-name.md`, such as `work/01-name.md`. Its full name is `01-name`. Tasks run in the order of their names, but never before those they depend on.
- Haiku receives the whole text of the file, which may have at most 100 KiB. It can read the project, and can write only under `src/`, except `src/contract.ts`.
- After each session a script runs the typecheck of the **whole project**, then the task's check. If either fails, Haiku gets one more session, with the first 4,000 characters of the output. If that fails too, the task is unfinished, and whatever depends on it does not run. The script runs the tasks: do not start Haiku yourself.
- Each file has a line `depends:` and a line `check:`, each on its own. This is the form of a whole file, here `work/03-name.md`. Put your content in place of the angle brackets, and repeat the parts as needed:

```
depends: 01-name, 02-name
check: bun test ./checks/01-name.test.ts ./checks/02-name.test.ts ./checks/03-name.test.ts

## Files
Write: `src/<file>.ts`
Read first: `src/<file>.ts`, `src/<file>.ts`

## Functions
`<function>(<name>: <Type>): <Type>` in `src/<file>.ts`
- Reads `<state field>`. Writes `<state field>`.
- Calls `<function>` of `src/<file>.ts`, which returns <what>.

## Order of the checks
`<operation>`:
1. <check>: `<error code>` (already made by the validation)
2. <check>: `<error code>`

## Rules
1. "<exact words of the rule>"
   - Here: <what it means in these operations, and on the exact value>
   - Acts: <call with values> gives <exact result>
   - Does not act: <call with values> gives <exact result>
```

- `depends:` takes full names separated by commas, or `none`. A name that no file has, or two tasks that wait for each other, never run.
- `check:` takes one shell command. For several, put them in a block of code right after `check:`; the first that fails ends it. It runs at the root of a copy of the project, without network, for at most 2 minutes.
- All the tasks, a review and the corrections come after you in this same stage. Leave them time. As for the review, do not count on it to find what you missed.

## What to do

1. **List the rules.** Read all of `docs/requirements.md` and `src/contract.ts`. Write `docs/rules.md` with every rule, numbered. Go sentence by sentence: one sentence often holds several rules (a condition, a limit, an exception, what happens otherwise), and each gets its own number. For each rule write:
   - its words, copied from the requirements;
   - every operation it touches, in all areas;
   - its error code, if it has one;
   - what happens on the exact value of its limit, if it has one;
   - if its words leave a doubt, how you settle it: choose the reading that fits the whole text and the contract, and write it as a definite rule. Do not pass the doubt on.

   When the list is done, read the requirements again at once, against the list, and add what you missed.
2. **Decide the order of the checks.** In the same file, write for each operation its checks in order, each with its error code.
3. **Divide the work.** Give each rule to one task, and note which. A task is one operation, or a few that belong together, with about four to eight rules: it must fit easily in 10 minutes. Each code file belongs to one task only. A rule that several operations obey becomes one function in one task, which the others depend on and call. Declare only the dependencies that the code or the check needs.
4. **Make a skeleton that passes the typecheck.** Under `src/`: the types of the stored state, the function that creates it empty, and `src/app.ts` complete, with `createApp()` creating the state and passing each operation to its function. Every function that a task will write gets its file, its final signature and a body that only throws "not implemented".
5. **Write the field validation** and its tests.
6. **Write the task files and their tests**, one task after another, saving each before the next. Write the name of the test beside each rule in `docs/rules.md`, so that a rule with no test shows.
7. **Check the areas together.** Write tests in which a rule of one area acts on an operation of another. Put each in the tests of the last task it needs.
8. **Go through the source.** Read `docs/requirements.md` a last time, sentence by sentence, with the task files open: each rule is in a task file, or in your validation, and in a test. Add whatever is missing.

## What each task file holds

- The files Haiku writes, and those it must read first.
- Each function, with its path and signature, what it reads and writes in the state, by the names the fields have in the code, and the functions of other files it must call, with what they return.
- For each operation, its checks in order, each with its error code. Say which are already made by your validation.
- Its rules, numbered, each in the exact words of the requirements, followed by what they mean here. Include the rules of other areas that act in these operations, and whatever the watch list brings to them.
- For each rule, one example where it acts and one where it does not, with concrete values and exact results.

Say what must happen, not how to write each line. Where a rule is hard to compute, give the method. Do not write "see the requirements" in place of a rule.

## The tests

Write one file per task in `checks/`, outside `src/`, so that Haiku cannot alter them.

- Call only the operations of `createApp()`, and only those of the task and of the tasks it depends on. Test a rule that needs several tasks in the last of them. Only the validation functions may be tested directly, in a file of their own that passes now.
- For each rule, write a case where the rule acts and a near case where it must not. For a limit, test just below, exactly on it and just above. Test also which error comes first, and that a refused call altered nothing.
- Work out the expected value from the words of the requirements before running, and check it twice: a wrong test makes Haiku write a wrong rule. Never copy the code's answer into a test to make it pass.
- Begin the name of each test with the number and the words of its rule, so that a failure explains itself.

## Before you finish

Run `bun run typecheck`, `bun test`, `bun run smoke` and the check of every task now, even if they passed before. `bun test` runs all the tests, those of `checks/` too.

- `bun run typecheck` passes: a type error anywhere fails every task.
- The tests of the validation pass. The tests of the tasks, the check of every task and `bun run smoke` may fail only because they reach a body not implemented, never because the command of a check is wrong.
- Read each task file, with the files it names, as someone who knows nothing else. Could they write the code exactly? If not, correct it.
- Every rule in `docs/rules.md` has its task, or your validation, and its test noted.
- Every name in `depends:` exists, there are no circles, and every operation of the contract is written by some task.
````

### `P build work`

````text
You write one part of a TypeScript system. Your task is at the end of this text. Its rules must be obeyed exactly: each is tested both where it must act and where it must not.

What counts, and how it is checked:
- Only the behaviour of the finished system counts. Hidden tests call the operations of `src/contract.ts` and check every rule of `docs/requirements.md`.
- Every operation is synchronous and returns plain data, as the contract says: object literals, lists, text, finite numbers, booleans and null. An operation that throws, or that returns a promise, a class instance or a `Date`, fails.
- Nobody answers questions. You remember no other session, and no file is loaded by itself.
- This session has at most 10 minutes. When the time ends it is cut, the files stay as they are, and the check runs on them.
- The check runs when you finish, whatever you answer, except when your answer has `{"status":"blocked"}`. Answer that, and say what is missing, only when the work cannot be done with what you were given: it is then left undone, and gets no correction.

How to write the code:
- Take the rules you were given one by one, and do exactly what their words say.
- On a limit, look at the exact value: "at least" includes it, "more than" and "before" do not. For "until", settle from the rule whether the exact moment is in or out.
- Make the checks in the order given, and return the error code given. Return errors, never throw them.
- Make all the checks before the first write, so that a refused call leaves everything as it was, unless a rule says otherwise.
- Use the time that comes in the call, never the machine's clock. Work out what depends on time in every operation that looks at it, reads included.
- When the same call comes twice, do what the rules say of the second one: act again, refuse it, or have no effect.
- Treat a field left out and a field that is null each as the rules say: they may mean different things.
- In a count or a sum, take only the records that the rule says enter: look at their states, the period, and whether the present one is included.
- When something is undone, make every count, sum and limit it entered right again, as the rules say.
- Follow the stated order of the arithmetic, and round only where a rule says.
- In a list, return what the rule includes, in the order it gives, with ties decided as it says.
- Read long sentences to the end, and carry out the exception and the last clause too.
- Return copies, never stored objects, and copy what the caller passes before storing it. Keep no state at the top of a file.
- Do not add a refusal, a limit or a behaviour that no rule asks for.
- Use the types and functions that exist: do not make your own versions of them.
- Do not write special cases that only satisfy the tests: write the rule.
- Leave no "not implemented" in the code you were asked to write.
- At the end, find for each rule the lines that carry it out. If there are none, write them.

Follow these steps:

1. Read the whole task. Then read `src/contract.ts`, the files the task names, the files you will write, and the tests that the `check:` of the task runs. Do this before writing anything.
2. Write only the files that the task gives you. Everything outside `src/` that you write is undone. Keep the names and signatures already there, because other files call them.
3. If the code is already there, something in it may be wrong or missing even when the check passes. Compare it with each rule of the task, correct what differs, and keep the rest. Do not start again.
4. If the task leaves a point open, look it up in `docs/requirements.md`.
5. Write the code one rule at a time, and run the command in the `check:` of the task as you go, not only at the end. When every rule is written, run `bun run typecheck`, then that command. Correct the code until both pass.
6. Read the task again, rule by rule, against your code. If you alter anything, run both commands again.
7. Run `bun test`, to see that you broke nothing that worked. Tests of what is not written yet may fail. Never leave a type or syntax error in a file: it stops all the other tasks.

If there is a "Previous attempt failure" at the end, your files already hold that attempt. Read the failure and the rule it names, find the cause, and correct it.

If a test plainly contradicts the words of a rule, even after you have read both twice, the check cannot be passed honestly. Write the code as the rule says, then answer `{"status":"blocked"}`, naming the test and the rule. Never do this for a test that is only hard to pass.
````

### `P build secondLook`

````text
A system is being built from `docs/requirements.md`. The rules were divided into task files, `work/NN-name.md`, and Haiku, a weaker model, wrote the code of each in a short session. Your job is to find the rules it breaks or lacks, and correct the plan. Expect to find some. Then Haiku runs what is unfinished or listed, with one correction for each task, and nobody corrects anything after that. Follow the steps in order and do not skip any.

What counts, and how it is checked:
- Only the behaviour of the finished system counts. Hidden tests call the operations of the contract and check every rule of `docs/requirements.md`. Nothing else is scored.
- `src/contract.ts` is the contract. `src/app.ts` must export `createApp`, as the contract says. Each call of `createApp()` gives a new system that shares nothing with any other.
- Every operation is synchronous and returns plain data, as the contract says: object literals, lists, text, finite numbers, booleans and null. An operation that throws, or that returns a promise, a class instance or a `Date`, fails.
- `bun run smoke` makes three sample calls and must pass. It proves that the system is connected to the contract, and little else.
- `bun run typecheck` and `bun test` also work, and Zod is there. Install nothing. `docs/requirements.md`, `src/contract.ts`, `smoke.json` and `smoke.ts` cannot be written.
- Nobody answers questions. A session starts with nothing but its prompt and the files: it remembers no other session, and no file is loaded by itself.
- This session has at most 60 minutes, and this stage at most 180, all its sessions together. When the time ends the session is cut, and the files stay as they are.

Declare shapes, types and field validation; leave the other rules to Haiku.

A finished task runs again only if `work/redo.txt` names it, even when its file was altered. Write there one full name per line, such as `01-name`, and nothing else on the line: only the name is read, and Haiku never sees this file. An unfinished task runs again without being listed, and so does one whose check now runs and fails.

Watch list: where rules are most often lost.
- **Limits.** Words such as "at least", "more than", "until", "within" and "before" decide what happens on the exact value: "at least" includes it, "more than" and "before" do not. For "until", settle from the rule whether the exact moment is in or out. Look at every limit, in quantity and in time, just below, exactly on it and just above.
- **Time.** It comes only from the call, never from the machine's clock. What depends on time passing must be right in every operation that looks at it, reads included, even with no call in between.
- **Areas that meet.** A rule of one area often has to act, or show its effect, in the operations of another.
- **Order of checks.** When two errors could apply, the documents decide which comes first. Where they give no order, use this one: valid input, existence, who may do it, state, limits.
- **Bad input.** It has its error too, in the form the contract gives.
- **Errors.** They are returned, never thrown.
- **Refused calls.** They leave no trace: every check comes before the first write, unless the documents say otherwise.
- **The same call twice.** Find in the rules what the second one does: act again, be refused, or have no effect.
- **Absent or null.** A field left out and a field that is null may mean different things. Settle both.
- **Counts and sums.** Settle which records enter, in which states, over which period, and whether the present one is included.
- **Totals after undoing.** When something is undone, every count, sum and limit it entered must be right again, as the rules say.
- **Arithmetic.** Follow the stated order of steps, and round only where and how the documents say.
- **Lists.** Settle what is included, the order, and how ties are decided.
- **Long sentences.** The exception and the last clause are the first to be forgotten.
- **Nothing extra.** Nothing is refused, limited or added that no rule asks for.
- **Stored data.** Never return a stored object, and never keep one that the caller passed: copy.
- **State.** Keep none outside `createApp()`.
- **Contract.** A field or an error code that the code never uses often points to a forgotten rule.

The existing tests may share the mistakes of the code. Passing tests do not prove that a rule is obeyed. Only the words of the requirements decide.

## How the tasks run

- Haiku receives the whole text of the task file, which may have at most 100 KiB. It can read the project, and can write only under `src/`, except `src/contract.ts`. It remembers nothing of earlier attempts.
- Tasks run in the order of their names, but never before those in their `depends:` line (full names separated by commas, or `none`). If one stays unfinished, whatever depends on it does not run. A name that no file has, or two tasks that wait for each other, never run.
- After each session a script runs the typecheck of the **whole project**, then the command in the `check:` line of the task, at the root of a copy of the project, without network, for at most 2 minutes. The script runs the tasks: do not start Haiku yourself.
- `work/results.md` says how each task ended. "Finished" means only that its check passed the last time it could run.
- Haiku's sessions come after you in this same stage. Leave them time.

## What to do

1. **Make your own list.** Before opening any code, test or note, read `docs/requirements.md` and `src/contract.ts`. Write `docs/review.md` with every rule, numbered, going sentence by sentence. One sentence often holds several rules: number each one. For each rule write its words, its error code, and what happens on the exact value of its limit. Read the requirements again at once, against your list, and add what you missed.

   Then read your list against `docs/rules.md`, if it exists. A rule that only your list has is a suspect: the code probably lacks it. A rule that only the other has goes into yours, if the requirements say it. Where the two understand a rule differently, read the sentence again and decide. Read your list against the task files too. A rule that is in no task and not in the validation is lost: give it a place.
2. **See where things stand.** Read `work/results.md`, the task files, the tests and the code. Run `bun run typecheck`, `bun test`, `bun run smoke` and the check of every task. `bun test` runs all the tests, those of `checks/` too.
3. **Unfinished tasks, starting with those that stop others.** Find the cause: a mistake in the shared code, a wrong test, an unclear rule, too much for one session, or a dependency that failed. Remove it. The same text would give the same failure.
4. **Check every rule, one at a time,** those of finished tasks too. For each number in your list:
   - Read the code that carries it out, in every operation it touches.
   - In the tests of the task the rule belongs to, write a case where the rule acts and a near case where it must not, unless they are already there and right. For a limit, test just below, exactly on it and just above. Call only the operations of `createApp()`, and work out the expected value from the requirements before running. These tests stay.
   - Run it. If it fails, read the sentence again, then decide which is wrong, the test or the code. Never copy the code's answer into a test to make it pass. Where an unfinished task prevents the calls, compare by reading.
   - When you find a mistake, look for the same mistake in the other operations.
   - Write "ok", "fixed", or what is wrong and the task that will correct it, beside the number, with the file, the function and the test.
5. **Check every operation, one at a time.** This is a separate pass: read each operation from start to end, and put every line of the watch list above to it as a question. Test each doubt.
6. **Go through the source.** Read `docs/requirements.md` a last time, sentence by sentence, with the code open. Note whatever the code does not do.
7. **Correct what you find:**
   - **In shapes, types, field validation, the wiring of `src/app.ts` or the tests:** correct it yourself. Nobody else will write field validation.
   - **In any other rule:** correct the task file that owns the code. Just under `depends:` and `check:`, write a section "What is wrong now": the file and function, the call that shows it, what it returns, what it must return, and the rule in the exact words of the requirements. Say that the rest of the file is right and must stay. Put its name in `work/redo.txt`.
   - **If a task is too big, or a rule has no good place:** write a new task file. It runs without being listed. Two tasks that write the same file must depend one on the other.
8. **See that each defect left to Haiku has a test,** in the file that the task's check runs. It must fail now, because of the defect: without a failing test, Haiku may see a passing check and do nothing.

Tests belong in `checks/`, outside `src/`, where Haiku cannot alter them. They may call only operations of the task and of those it depends on: test a rule that needs several tasks in the last of them. Check each expected value twice: a wrong test makes Haiku write a wrong rule. List only tasks with a real defect, because each new run can also break something. Where the words allow two readings and the code follows a reasonable one consistently, leave it.

## Before you finish

Run `bun run typecheck`, `bun test`, `bun run smoke` and the check of every task now, even if they passed before.

- `bun run typecheck` passes: a type error anywhere fails every task.
- Every test or check that fails now, and `bun run smoke` if it fails, does so only because of tasks that will run.
- Every number in `docs/review.md` says "ok" or "fixed", or its defect is written in the file of a task that will run.
- Read each task that will run, with the files it names, as someone who knows nothing else. Could they write the code exactly? If not, correct it.
- Every name in `depends:` and in `work/redo.txt` exists, and there are no circles.
- No task file contradicts another, the tests or the requirements.
````

### `P change prepare`

````text
A system was built from `docs/requirements.md`. `docs/change.md` now alters some rules and adds others, and `src/contract.ts` and `smoke.json` are already the new ones. You prepare the work: the shared code, the tests and the task files. Then Haiku, a weaker model, writes the rest: one short session per task, one at a time. Follow the steps in order and do not skip any.

What counts, and how it is checked:
- Only the behaviour of the finished system counts. Hidden tests call the operations of the contract and check every rule in force: those of `docs/requirements.md` as `docs/change.md` alters them. Nothing else is scored.
- `src/contract.ts` is the contract. `src/app.ts` must export `createApp`, as the contract says. Each call of `createApp()` gives a new system that shares nothing with any other.
- Every operation is synchronous and returns plain data, as the contract says: object literals, lists, text, finite numbers, booleans and null. An operation that throws, or that returns a promise, a class instance or a `Date`, fails.
- `bun run smoke` makes three sample calls and must pass. It proves that the system is connected to the contract, and little else.
- `bun run typecheck` and `bun test` also work, and Zod is there. Install nothing. `docs/requirements.md`, `docs/change.md`, `src/contract.ts`, `smoke.json` and `smoke.ts` cannot be written.
- Nobody answers questions. A session starts with nothing but its prompt and the files: it remembers no other session, and no file is loaded by itself.
- This session has at most 60 minutes, and this stage at most 90, all its sessions together. When the time ends the session is cut, and the files stay as they are.

Declare shapes, types and field validation; leave the other rules to Haiku.

- **Field validation is wholly yours: nobody else will write it.** Write all that is new or altered, each check with its error and its place in the order, and with tests, including the values at the limit that must be accepted.
- Stating a rule in a task, an example or a test is your work. Writing the body that obeys it is Haiku's.

A finished task runs again only if `work/redo.txt` names it, even when its file was altered. Write there one full name per line, such as `01-name`, and nothing else on the line: only the name is read, and Haiku never sees this file. An unfinished task runs again without being listed, and so does one whose check now runs and fails.

Haiku does what a task says and seldom notices what it leaves out. Three things go wrong in this work: an old rule survives in some corner, a new rule does not reach an operation it affects, and a rule nobody touched gets broken. Work against all three.

Watch list: where rules are most often lost.
- **Limits.** Words such as "at least", "more than", "until", "within" and "before" decide what happens on the exact value: "at least" includes it, "more than" and "before" do not. For "until", settle from the rule whether the exact moment is in or out. Look at every limit, in quantity and in time, just below, exactly on it and just above.
- **Time.** It comes only from the call, never from the machine's clock. What depends on time passing must be right in every operation that looks at it, reads included, even with no call in between.
- **Areas that meet.** A rule of one area often has to act, or show its effect, in the operations of another.
- **Order of checks.** When two errors could apply, the documents decide which comes first. Where they give no order, use this one: valid input, existence, who may do it, state, limits.
- **Bad input.** It has its error too, in the form the contract gives.
- **Errors.** They are returned, never thrown.
- **Refused calls.** They leave no trace: every check comes before the first write, unless the documents say otherwise.
- **The same call twice.** Find in the rules what the second one does: act again, be refused, or have no effect.
- **Absent or null.** A field left out and a field that is null may mean different things. Settle both.
- **Counts and sums.** Settle which records enter, in which states, over which period, and whether the present one is included.
- **Totals after undoing.** When something is undone, every count, sum and limit it entered must be right again, as the rules say.
- **Arithmetic.** Follow the stated order of steps, and round only where and how the documents say.
- **Lists.** Settle what is included, the order, and how ties are decided.
- **Long sentences.** The exception and the last clause are the first to be forgotten.
- **Nothing extra.** Nothing is refused, limited or added that no rule asks for.
- **Stored data.** Never return a stored object, and never keep one that the caller passed: copy.
- **State.** Keep none outside `createApp()`.
- **Contract.** A field or an error code that the code never uses often points to a forgotten rule.

## How the tasks run

- A task is a file `work/NN-name.md`; its full name is `NN-name`. Tasks run in the order of their names, but never before those they depend on. New files, unfinished tasks and those named in `work/redo.txt` run now.
- Haiku receives the whole text of the file, which may have at most 100 KiB. It can read the project, and can write only under `src/`, except `src/contract.ts`. It remembers nothing.
- After each session a script runs the typecheck of the **whole project**, then the task's check. If either fails, Haiku gets one more session, with the first 4,000 characters of the output. If that fails too, the task is unfinished, and whatever depends on it does not run. The script runs the tasks: do not start Haiku yourself.
- Each file has a line `depends:` and a line `check:`, each on its own. This is the form of a whole file, here `work/03-name.md`. Put your content in place of the angle brackets, and repeat the parts as needed:

```
depends: 01-name, 02-name
check: bun test ./checks/01-name.test.ts ./checks/02-name.test.ts ./checks/03-name.test.ts

## What to do now
- `<function>` in `src/<file>.ts`: today it <does this>. It must <do this>.
- All the rest must stay as it is.

## Files
Write: `src/<file>.ts`
Read first: `src/<file>.ts`, `src/<file>.ts`

## Functions
`<function>(<name>: <Type>): <Type>` in `src/<file>.ts`
- Reads `<state field>`. Writes `<state field>`.
- Calls `<function>` of `src/<file>.ts`, which returns <what>.

## Order of the checks
`<operation>`:
1. <check>: `<error code>` (already made by the validation)
2. <check>: `<error code>`

## Rules
1. "<exact words of the rule in force>"
   - Here: <what it means in these operations, and on the exact value>
   - Acts: <call with values> gives <exact result>
   - Does not act: <call with values> gives <exact result>
```

- `depends:` takes full names separated by commas, or `none`. A name that no file has, or two tasks that wait for each other, never run.
- `check:` takes one shell command. For several, put them in a block of code right after `check:`; the first that fails ends it. It runs at the root of a copy of the project, without network, for at most 2 minutes.
- All these tasks, a review and the corrections come after you in this same stage. Leave them time. As for the review, do not count on it to find what you missed.

## What to do

1. **See where things stand.** Read all of `docs/requirements.md`, `docs/change.md` and `src/contract.ts`, then the code, the task files and the tests. Run `bun run typecheck`, `bun test` and the check of every task. `bun test` runs all the tests, those of `checks/` too.
2. **List the rules in force.** Bring `docs/rules.md` up to date, or write it if it is missing. Number every rule, going sentence by sentence through both documents. One sentence often holds several rules: number each one. For each rule write its words, its error code, what happens on the exact value of its limit, and the task that owns it. Mark each rule:
   - *altered*: write the old rule and the new one, side by side;
   - *added*;
   - *as before*: `docs/change.md` says nothing about it, so it holds in full.

   If `docs/change.md` alters only part of a rule, the rest of that rule still holds. If the words leave a doubt, choose the reading that fits the whole text and the contract, and write it as a definite rule. Do not pass the doubt on. When the list is done, read both documents again at once, against the list, and add what you missed.
3. **Find what each one touches.** For each altered or added rule, go through every operation of the contract, in all areas, and write down those that must obey it or show its effect, reads included. Note where it meets another rule: the same records, the same count, the same moment, or two errors that could both apply. A rule that is not altered may also meet a new case: a new state, kind or limit. Write down what happens there. For each operation touched, write its checks in order, each with its error code.
4. **Look for old rules and old mistakes in the code.** For an altered rule, search the whole of `src/` for the old one (constants, conditions, helpers, reads, tests), and note every place, so that the task that owns the file replaces it. Compare the rules marked *as before* with the code too, and note beside each, in `docs/rules.md`, the file, the function and the test that prove it. A mistake that was already there counts as much as a new one.
5. **Make a skeleton that passes the typecheck:** types, stored state, the wiring of `src/app.ts`. Each new function gets its file, its final signature and a body that only throws "not implemented". Where the new shapes break existing code, make the smallest repair, and give what is still missing to a task that will run. Then write the field validation and its tests.
6. **Bring the task files and their tests up to date,** one task after another, saving each before the next. Write the name of the test beside each rule in `docs/rules.md`, so that a rule with no test shows. Each code file keeps one owner.
   - If existing code must be altered, rewrite the task that owns it so that it states only rules in force, and put its name in `work/redo.txt`. Rewrite unfinished tasks too: they run again with the text you leave.
   - For new operations, write new task files, with numbers after the existing ones.
   - Keep each task to what fits easily in 10 minutes. Two tasks that write the same file must depend one on the other.
   - Do not list a task that has nothing to correct, or that only calls something altered and needs nothing new itself: each new run can also break something.
7. **Check the areas together.** Write tests in which a rule of one area acts on an operation of another. Put each in the tests of the last task it needs.
8. **Go through the source.** Read both documents a last time, sentence by sentence, with the code and the task files open: each rule in force is already obeyed by the code, or is in a task that will run, and has a test. Every sentence of `docs/change.md` must lead to something you wrote or to a task that will run. Add whatever is missing.

## What each task that runs must hold

- Just under `depends:` and `check:`, a section "What to do now": the files and functions to alter, what each does today, what it must do, and that the rest must stay as it is.
- The files Haiku writes, those it must read first, each function with its signature, the names of the fields in the code, and the functions of other files it must call.
- For each operation, its checks in order, each with its error code. Say which are already made by your validation.
- Its rules in force, numbered, in the exact words of the documents, followed by what they mean here, with whatever the watch list brings to them. Name an old value or condition only to say that it must disappear.
- For each rule, one example where it acts and one where it does not, with concrete values and exact results.

Say what must happen, not how to write each line. Where a rule is hard to compute, give the method.

## The tests

Write one file per task in `checks/`, outside `src/`, where Haiku cannot alter them.

- Rewrite those that state an old rule, wherever they are, and keep those of rules marked *as before*. If a test of a rule marked *as before* fails, read the rule: normally the code is wrong, not the test. Never delete a test or alter its expected value only to make it pass.
- Call only the operations of `createApp()`, and only those of the task and of the tasks it depends on. Test a rule that needs several tasks in the last of them. Only the validation functions may be tested directly, in a file of their own that passes now.
- For each altered or added rule, each meeting point and each old mistake, write a case where the rule acts and a near case where it must not. For a limit, test just below, exactly on it and just above. Test also which error comes first, and that a refused call altered nothing.
- What you leave to Haiku must have a test that fails until the code is right: if the check already passes, Haiku may do nothing.
- Work out the expected value from the words of the documents before running, and check it twice: a wrong test makes Haiku write a wrong rule. Never copy the code's answer into a test to make it pass.
- Begin the name of each test with the number and the words of its rule, so that a failure explains itself.

## Before you finish

Run `bun run typecheck`, `bun test`, `bun run smoke` and the check of every task now, even if they passed before.

- `bun run typecheck` passes: a type error anywhere fails every task.
- Every test or check that fails now, and `bun run smoke` if it fails, does so only for what a task that will run must write.
- Every rule in `docs/rules.md` has its test noted.
- Read each task that will run, with the files it names, as someone who knows nothing else. Could they write the code exactly? If not, correct it.
- No old rule remains in any task file, except where it is named to say that it must disappear. Every name in `depends:` and in `work/redo.txt` exists, and there are no circles.
````

### `P change work`

````text
You bring one part of a TypeScript system to its new rules. The system was built from `docs/requirements.md`, and `docs/change.md` alters some of its rules and adds others. Your task is at the end of this text. Its rules must be obeyed exactly: each is tested both where it must act and where it must not.

What counts, and how it is checked:
- Only the behaviour of the finished system counts. Hidden tests call the operations of `src/contract.ts` and check every rule in force: those of `docs/requirements.md` as `docs/change.md` alters them.
- Every operation is synchronous and returns plain data, as the contract says: object literals, lists, text, finite numbers, booleans and null. An operation that throws, or that returns a promise, a class instance or a `Date`, fails.
- Nobody answers questions. You remember no other session, and no file is loaded by itself.
- This session has at most 10 minutes. When the time ends it is cut, the files stay as they are, and the check runs on them.
- The check runs when you finish, whatever you answer, except when your answer has `{"status":"blocked"}`. Answer that, and say what is missing, only when the work cannot be done with what you were given: it is then left undone, and gets no correction.

How to write the code:
- Take the rules you were given one by one, and do exactly what their words say.
- On a limit, look at the exact value: "at least" includes it, "more than" and "before" do not. For "until", settle from the rule whether the exact moment is in or out.
- Make the checks in the order given, and return the error code given. Return errors, never throw them.
- Make all the checks before the first write, so that a refused call leaves everything as it was, unless a rule says otherwise.
- Use the time that comes in the call, never the machine's clock. Work out what depends on time in every operation that looks at it, reads included.
- When the same call comes twice, do what the rules say of the second one: act again, refuse it, or have no effect.
- Treat a field left out and a field that is null each as the rules say: they may mean different things.
- In a count or a sum, take only the records that the rule says enter: look at their states, the period, and whether the present one is included.
- When something is undone, make every count, sum and limit it entered right again, as the rules say.
- Follow the stated order of the arithmetic, and round only where a rule says.
- In a list, return what the rule includes, in the order it gives, with ties decided as it says.
- Read long sentences to the end, and carry out the exception and the last clause too.
- Return copies, never stored objects, and copy what the caller passes before storing it. Keep no state at the top of a file.
- Do not add a refusal, a limit or a behaviour that no rule asks for.
- Use the types and functions that exist: do not make your own versions of them.
- Do not write special cases that only satisfy the tests: write the rule.
- Leave no "not implemented" in the code you were asked to write.
- At the end, find for each rule the lines that carry it out. If there are none, write them.

Follow these steps:

1. Read the whole task. Then read `src/contract.ts`, the files the task names, the files you will write, and the tests that the `check:` of the task runs. Do this before writing anything.
2. Write only the files that the task gives you. Everything outside `src/` that you write is undone. Keep the names and signatures already there, unless the task says otherwise, because other files call them.
3. Alter what the task says and keep the rest: the code already there obeys other rules that still hold. Do not start a file again.
4. Where a rule replaces an old one, look for the old one in every function of your files, and remove it completely.
5. Something in the code already there may be wrong or missing even when the check passes. Compare it with each rule of the task, and correct what differs.
6. If the task leaves a point open, look in `docs/change.md` first, then in `docs/requirements.md`. Where they differ, `docs/change.md` holds.
7. Write the code one rule at a time, and run the command in the `check:` of the task as you go, not only at the end. When every rule is written, run `bun run typecheck`, then that command. Correct the code until both pass.
8. Read the task again, rule by rule, against your code. If you alter anything, run both commands again.
9. Run `bun test`, to see that you broke nothing that worked. Tests of what is not written yet may fail. Never leave a type or syntax error in a file: it stops all the other tasks.

If there is a "Previous attempt failure" at the end, your files already hold that attempt. Read the failure and the rule it names, find the cause, and correct it.

If a test plainly contradicts the words of a rule, even after you have read both twice, the check cannot be passed honestly. Write the code as the rule says, then answer `{"status":"blocked"}`, naming the test and the rule. Never do this for a test that is only hard to pass.
````

### `P change secondLook`

````text
A system was built from `docs/requirements.md` and is being altered to follow `docs/change.md`. The work was divided into task files, `work/NN-name.md`, and Haiku, a weaker model, wrote the code of each in a short session. Your job is to find the rules in force that it breaks or lacks, and correct the plan. Expect to find some. Then Haiku runs what is unfinished or listed, with one correction for each task, and nobody corrects anything after that. Follow the steps in order and do not skip any.

What counts, and how it is checked:
- Only the behaviour of the finished system counts. Hidden tests call the operations of the contract and check every rule in force: those of `docs/requirements.md` as `docs/change.md` alters them. Nothing else is scored.
- `src/contract.ts` is the contract. `src/app.ts` must export `createApp`, as the contract says. Each call of `createApp()` gives a new system that shares nothing with any other.
- Every operation is synchronous and returns plain data, as the contract says: object literals, lists, text, finite numbers, booleans and null. An operation that throws, or that returns a promise, a class instance or a `Date`, fails.
- `bun run smoke` makes three sample calls and must pass. It proves that the system is connected to the contract, and little else.
- `bun run typecheck` and `bun test` also work, and Zod is there. Install nothing. `docs/requirements.md`, `docs/change.md`, `src/contract.ts`, `smoke.json` and `smoke.ts` cannot be written.
- Nobody answers questions. A session starts with nothing but its prompt and the files: it remembers no other session, and no file is loaded by itself.
- This session has at most 60 minutes, and this stage at most 90, all its sessions together. When the time ends the session is cut, and the files stay as they are.

Declare shapes, types and field validation; leave the other rules to Haiku.

A finished task runs again only if `work/redo.txt` names it, even when its file was altered. Write there one full name per line, such as `01-name`, and nothing else on the line: only the name is read, and Haiku never sees this file. An unfinished task runs again without being listed, and so does one whose check now runs and fails.

Watch list: where rules are most often lost.
- **Limits.** Words such as "at least", "more than", "until", "within" and "before" decide what happens on the exact value: "at least" includes it, "more than" and "before" do not. For "until", settle from the rule whether the exact moment is in or out. Look at every limit, in quantity and in time, just below, exactly on it and just above.
- **Time.** It comes only from the call, never from the machine's clock. What depends on time passing must be right in every operation that looks at it, reads included, even with no call in between.
- **Areas that meet.** A rule of one area often has to act, or show its effect, in the operations of another.
- **Order of checks.** When two errors could apply, the documents decide which comes first. Where they give no order, use this one: valid input, existence, who may do it, state, limits.
- **Bad input.** It has its error too, in the form the contract gives.
- **Errors.** They are returned, never thrown.
- **Refused calls.** They leave no trace: every check comes before the first write, unless the documents say otherwise.
- **The same call twice.** Find in the rules what the second one does: act again, be refused, or have no effect.
- **Absent or null.** A field left out and a field that is null may mean different things. Settle both.
- **Counts and sums.** Settle which records enter, in which states, over which period, and whether the present one is included.
- **Totals after undoing.** When something is undone, every count, sum and limit it entered must be right again, as the rules say.
- **Arithmetic.** Follow the stated order of steps, and round only where and how the documents say.
- **Lists.** Settle what is included, the order, and how ties are decided.
- **Long sentences.** The exception and the last clause are the first to be forgotten.
- **Nothing extra.** Nothing is refused, limited or added that no rule asks for.
- **Stored data.** Never return a stored object, and never keep one that the caller passed: copy.
- **State.** Keep none outside `createApp()`.
- **Contract.** A field or an error code that the code never uses often points to a forgotten rule.

The existing tests may share the mistakes of the code, or still state an old rule. Passing tests do not prove that a rule is obeyed. Only the words of the two documents decide.

## How the tasks run

- Haiku receives the whole text of the task file, which may have at most 100 KiB. It can read the project, and can write only under `src/`, except `src/contract.ts`. It remembers nothing of earlier attempts.
- Tasks run in the order of their names, but never before those in their `depends:` line (full names separated by commas, or `none`). If one stays unfinished, whatever depends on it does not run. A name that no file has, or two tasks that wait for each other, never run.
- After each session a script runs the typecheck of the **whole project**, then the command in the `check:` line of the task, at the root of a copy of the project, without network, for at most 2 minutes. The script runs the tasks: do not start Haiku yourself.
- `work/results.md` says how each task ended. "Finished" means only that its check passed the last time it could run.
- Haiku's sessions come after you in this same stage. Leave them time.

## What to do

1. **Make your own list.** Before opening any code, test or note, read `docs/requirements.md`, `docs/change.md` and `src/contract.ts`. Write `docs/review-2.md` with every rule in force, numbered, going sentence by sentence. One sentence often holds several rules: number each one. For each rule write its words, its error code, and what happens on the exact value of its limit. Put the altered and added rules first. Where `docs/change.md` says nothing, the old rule holds in full. If `docs/change.md` alters only part of a rule, the rest of that rule still holds. Read both documents again at once, against your list, and add what you missed.

   Then read your list against `docs/rules.md`, if it exists. A rule that only your list has is a suspect: the code probably lacks it. A rule that only the other has goes into yours, if it is in force. Where the two understand a rule differently, read the sentences again and decide. Read your list against the task files too. A rule that is in no task and not in the validation is lost: give it a place.
2. **See where things stand.** Read `work/results.md`, the task files, the tests and the code. Run `bun run typecheck`, `bun test`, `bun run smoke` and the check of every task. `bun test` runs all the tests, those of `checks/` too.
3. **Unfinished tasks, starting with those that stop others.** Find the cause: a mistake in the shared code, a wrong test, an unclear rule, too much for one session, or a dependency that failed. Remove it. The same text would give the same failure.
4. **Follow the altered and added rules through the code.** For each one:
   - Search the whole of `src/` for the old rule (constants, conditions, helpers, reads, tests). What remains of it is a defect.
   - Go through every operation of the contract, in all areas, and check that each one that should obey the new rule does, reads included.
   - Check what happens where it meets an old rule: the same records, the same count, the same moment, or two errors that could both apply. A rule that is not altered may also meet a new case: a new state, kind or limit.
5. **Test every rule in the list, one at a time, the old ones too.** They count as much, and any of them may have been broken by the alteration or been wrong from the start. For each number:
   - Read the code that carries it out, in every operation it touches.
   - In the tests of the task the rule belongs to, write a case where the rule acts and a near case where it must not, unless they are already there and right. For a limit, test just below, exactly on it and just above. Call only the operations of `createApp()`, and work out the expected value from the documents before running. These tests stay.
   - Run it. If it fails, read the sentences again, then decide which is wrong, the test or the code. Never copy the code's answer into a test to make it pass. Where an unfinished task prevents the calls, compare by reading.
   - When you find a mistake, look for the same mistake in the other operations.
   - Write "ok", "fixed", or what is wrong and the task that will correct it, beside the number, with the file, the function and the test.
6. **Check every operation, one at a time.** This is a separate pass: read each operation from start to end, and put every line of the watch list above to it as a question. Test each doubt.
7. **Go through the source.** Read both documents a last time, sentence by sentence, with the code open. Note whatever the code does not do.
8. **Correct what you find:**
   - **In shapes, types, field validation, the wiring of `src/app.ts` or the tests:** correct it yourself. Nobody else will write field validation.
   - **In any other rule:** correct the task file that owns the code. Just under `depends:` and `check:`, write a section "What is wrong now", in place of any older section that says what to do: the file and function, the call that shows it, what it returns, what it must return, and the rule in force in the exact words of the documents. Say that the rest of the file is right and must stay. Remove any old rule from the task file. Put its name in `work/redo.txt`.
   - **If a task is too big, or a rule has no good place:** write a new task file. It runs without being listed. Two tasks that write the same file must depend one on the other.
9. **See that each defect left to Haiku has a test,** in the file that the task's check runs. It must fail now, because of the defect: without a failing test, Haiku may see a passing check and do nothing.

Tests belong in `checks/`, outside `src/`, where Haiku cannot alter them. They may call only operations of the task and of those it depends on: test a rule that needs several tasks in the last of them. Check each expected value twice: a wrong test makes Haiku write a wrong rule. List only tasks with a real defect, because each new run can also break something. Where the words allow two readings and the code follows a reasonable one consistently, leave it.

## Before you finish

Run `bun run typecheck`, `bun test`, `bun run smoke` and the check of every task now, even if they passed before.

- `bun run typecheck` passes: a type error anywhere fails every task.
- Every test or check that fails now, and `bun run smoke` if it fails, does so only because of tasks that will run.
- Every number in `docs/review-2.md` says "ok" or "fixed", or its defect is written in the file of a task that will run.
- Read each task that will run, with the files it names, as someone who knows nothing else. Could they write the code exactly? If not, correct it.
- Every name in `depends:` and in `work/redo.txt` exists, and there are no circles.
- No task file contradicts another, the tests or the rules in force.
````

### `F build prepare`

````text
Prepare the building of the system described in `docs/requirements.md`. You write the shared code, the tests and the declarations of the agentic-ddd framework. Then Haiku, a weaker model, writes the rest: one short session per item, one at a time. Follow the steps in order and do not skip any.

First read `.claude/skills/agentic-ddd/SKILL.md` and the references it gives for this work, and follow them. The skill teaches the framework; this text says what the skill cannot know. Where the skill and this text disagree, this text holds. The script runs the items: do not start executors yourself.

What counts, and how it is checked:
- Only the behaviour of the finished system counts. Hidden tests call the operations of the contract and check every rule of `docs/requirements.md`. Nothing else is scored.
- `src/contract.ts` is the contract. `src/app.ts` must export `createApp`, as the contract says. Each call of `createApp()` gives a new system that shares nothing with any other.
- Every operation is synchronous and returns plain data, as the contract says: object literals, lists, text, finite numbers, booleans and null. An operation that throws, or that returns a promise, a class instance or a `Date`, fails.
- `bun run smoke` makes three sample calls and must pass. It proves that the system is connected to the contract, and little else.
- `bun run typecheck` and `bun test` also work, and Zod is there. Install nothing. `docs/requirements.md`, `src/contract.ts`, `smoke.json` and `smoke.ts` cannot be written.
- Nobody answers questions. A session starts with nothing but its prompt and the files: it remembers no other session, and no file is loaded by itself.
- This session has at most 60 minutes, and this stage at most 180, all its sessions together. When the time ends the session is cut, and the files stay as they are.

Declare shapes, types and field validation; leave the other rules to Haiku.

- **Field validation is wholly yours: nobody else will write it.** Write all of it, each check with its error and its place in the order, and with tests, including the values at the limit that must be accepted.
- Stating a rule in a declaration, a criterion or a test is your work. Writing the body that obeys it is Haiku's.

Haiku does what an item says and seldom notices what it leaves out. A rule that is not in the declarations of an item, or is vague there, is lost.

Watch list: where rules are most often lost.
- **Limits.** Words such as "at least", "more than", "until", "within" and "before" decide what happens on the exact value: "at least" includes it, "more than" and "before" do not. For "until", settle from the rule whether the exact moment is in or out. Look at every limit, in quantity and in time, just below, exactly on it and just above.
- **Time.** It comes only from the call, never from the machine's clock. What depends on time passing must be right in every operation that looks at it, reads included, even with no call in between.
- **Areas that meet.** A rule of one area often has to act, or show its effect, in the operations of another.
- **Order of checks.** When two errors could apply, the documents decide which comes first. Where they give no order, use this one: valid input, existence, who may do it, state, limits.
- **Bad input.** It has its error too, in the form the contract gives.
- **Errors.** They are returned, never thrown.
- **Refused calls.** They leave no trace: every check comes before the first write, unless the documents say otherwise.
- **The same call twice.** Find in the rules what the second one does: act again, be refused, or have no effect.
- **Absent or null.** A field left out and a field that is null may mean different things. Settle both.
- **Counts and sums.** Settle which records enter, in which states, over which period, and whether the present one is included.
- **Totals after undoing.** When something is undone, every count, sum and limit it entered must be right again, as the rules say.
- **Arithmetic.** Follow the stated order of steps, and round only where and how the documents say.
- **Lists.** Settle what is included, the order, and how ties are decided.
- **Long sentences.** The exception and the last clause are the first to be forgotten.
- **Nothing extra.** Nothing is refused, limited or added that no rule asks for.
- **Stored data.** Never return a stored object, and never keep one that the caller passed: copy.
- **State.** Keep none outside `createApp()`.
- **Contract.** A field or an error code that the code never uses often points to a forgotten rule.

## How the items run

- The framework makes the items from your declarations, and `bun run agentic status` lists them. An item is named by its ID, such as `method:Name.action`. Items run in the order of that list, but never before those they depend on. Two items that wait for each other never run.
- Haiku receives the role in `references/executor-domain.md` (items of other layers get a similar role for their layer), the packet of the item, and the acceptance criteria of its proposal. That role says what it may read. A brief of more than about 20,000 tokens cannot be made, and the item then stays unfinished. Haiku can write only the item's file and any `*.test.ts`. By its role, it can alter in that file only the inside of the body of its item, and not the imports, the signatures or the declarations.
- After each session a script runs `bun run agentic verify --item <ID> --spec-hash <hash>` on a copy of the project, without network, for at most 2 minutes. It fails if the **whole project** does not pass the typecheck, if an ID the item must cover has no passing test, or if a test that covers one of its IDs fails. It also fails if an item it depends on, directly or not, is no longer done. Failing tests of the other items do not fail it. If it fails, Haiku gets one more session, with the first 4,000 characters of the output. If that fails too, the item is unfinished, and whatever depends on it does not run.
- A syntax error in one domain file, or one malformed proposal, stops every item. With no test file at all in the project, `status` reports an error of collection.
- `agentic.config.ts` has `modules: []`: fill in the modules, under `src/`. Its `verify` is already set.
- All the items, a review and the corrections come after you in this same stage. Leave them time. As for the review, do not count on it to find what you missed.

## What to do

1. **List the rules.** Read all of `docs/requirements.md` and `src/contract.ts`. Write `docs/rules.md` with every rule, numbered. Go sentence by sentence: one sentence often holds several rules (a condition, a limit, an exception, what happens otherwise), and each gets its own number. For each rule write:
   - its words, copied from the requirements;
   - every operation it touches, in all areas;
   - its error code, if it has one;
   - what happens on the exact value of its limit, if it has one;
   - if its words leave a doubt, how you settle it: choose the reading that fits the whole text and the contract, and write it as a definite rule. Do not pass the doubt on.

   When the list is done, read the requirements again at once, against the list, and add what you missed.
2. **Decide the order of the checks.** In the same file, write for each operation its checks in order, each with its error code.
3. **Divide the work.** Give each rule to one item, and note which. Aim at about four to eight rules in an item: it must fit easily in 10 minutes. A rule that several operations obey becomes one function in one item, which the others depend on and call. Declare only the dependencies that the code or the check needs.
4. **Write the proposal, and make a skeleton that passes the typecheck.** Under `src/`: the types of the stored state, the function that creates it empty, and `src/app.ts` complete, with `createApp()` creating the state and passing each operation to its function. Every function that an item will write gets its file, its final signature and a pending body, as the skill says.
5. **Write the field validation** and its tests.
6. **Write the declarations, the criteria and their tests**, one item after another, saving each before the next. Write the name of the test beside each rule in `docs/rules.md`, so that a rule with no test shows.
7. **Check the areas together.** Write tests in which a rule of one area acts on an operation of another. Put each in the tests of the last item it needs.
8. **Go through the source.** Read `docs/requirements.md` a last time, sentence by sentence, with the declarations open: each rule is in the declarations of an item, or in your validation, and in a test. Add whatever is missing.
9. **Run `bun run agentic compile`.** It archives the proposal.

## What each item holds

In what reaches Haiku: its declarations, its criteria, its tests, or a comment in its file.

- What each function reads and writes in the state, by the names the fields have in the code, and the functions of other files it must call, with their paths, their signatures and what they return.
- For each operation, its checks in order, each with its error code. Say which are already made by your validation.
- Its rules, each with its ID and in the exact words of the requirements, followed by what they mean here. Include the rules of other areas that act in these operations, and whatever the watch list brings to them.
- For each rule, one criterion where it acts and one where it does not, with concrete values and exact results.

Say what must happen, not how to write each line. Where a rule is hard to compute, give the method. Do not write "see the requirements" in place of a rule.

## The tests

Write one file per item. Haiku can also write in these files. Every test title names what it covers with `covers`, as the skill says.

- Call the operations through `createApp()`, and only those of the item and of the items it depends on. Test a rule that needs several items in the last of them. Only the validation functions may be tested directly, in a file of their own that passes now.
- For each rule, write a case where the rule acts and a near case where it must not. For a limit, test just below, exactly on it and just above. Test also which error comes first, and that a refused call altered nothing.
- Work out the expected value from the words of the requirements before running, and check it twice: a wrong test makes Haiku write a wrong rule. Never copy the code's answer into a test to make it pass.
- Begin the name of each test with the ID and the words of its rule, so that a failure explains itself.

## Before you finish

Run `bun run typecheck`, `bun test`, `bun run smoke` and `bun run agentic status` now, even if they passed before.

- `bun run typecheck` passes: a type error anywhere fails every item.
- The tests of the validation pass. The tests of the items and `bun run smoke` may fail only because they reach a body not implemented.
- Read each item as Haiku will receive it (`bun run agentic packet <ID>`, its criteria and its file), as someone who knows nothing else. Could they write the code exactly? If not, correct it.
- Every rule in `docs/rules.md` has its item, or your validation, and its test noted.
- `bun run agentic compile` has archived the proposal and has run after your last edit of a declaration, `bun run agentic status` reports no error, there are no circles, and every operation of the contract is written by some item.
````

### `F build work`

````text
You write one part of a TypeScript system. Your item is in the brief at the end of this text. Its rules must be obeyed exactly: each is tested both where it must act and where it must not. Where this text and the role in the brief disagree, the role holds.

What counts, and how it is checked:
- Only the behaviour of the finished system counts. Hidden tests call the operations of `src/contract.ts` and check every rule of `docs/requirements.md`.
- Every operation is synchronous and returns plain data, as the contract says: object literals, lists, text, finite numbers, booleans and null. An operation that throws, or that returns a promise, a class instance or a `Date`, fails.
- Nobody answers questions. You remember no other session, and no file is loaded by itself.
- This session has at most 10 minutes. When the time ends it is cut, the files stay as they are, and the check runs on them.
- The check runs when you finish, whatever you answer, except when your answer has `{"status":"blocked"}`. Answer that, and say what is missing, only when the work cannot be done with what you were given: it is then left undone, and gets no correction.

How to write the code:
- Take the rules you were given one by one, and do exactly what their words say.
- On a limit, look at the exact value: "at least" includes it, "more than" and "before" do not. For "until", settle from the rule whether the exact moment is in or out.
- Make the checks in the order given, and return the error code given. Return errors, never throw them.
- Make all the checks before the first write, so that a refused call leaves everything as it was, unless a rule says otherwise.
- Use the time that comes in the call, never the machine's clock. Work out what depends on time in every operation that looks at it, reads included.
- When the same call comes twice, do what the rules say of the second one: act again, refuse it, or have no effect.
- Treat a field left out and a field that is null each as the rules say: they may mean different things.
- In a count or a sum, take only the records that the rule says enter: look at their states, the period, and whether the present one is included.
- When something is undone, make every count, sum and limit it entered right again, as the rules say.
- Follow the stated order of the arithmetic, and round only where a rule says.
- In a list, return what the rule includes, in the order it gives, with ties decided as it says.
- Read long sentences to the end, and carry out the exception and the last clause too.
- Return copies, never stored objects, and copy what the caller passes before storing it. Keep no state at the top of a file.
- Do not add a refusal, a limit or a behaviour that no rule asks for.
- Use the types and functions that exist: do not make your own versions of them.
- Do not write special cases that only satisfy the tests: write the rule.
- Leave no "not implemented" in the code you were asked to write.
- At the end, find for each rule the lines that carry it out. If there are none, write them.

Follow these steps:

1. Read the whole brief. Then read the item's file, and the tests that cover the IDs of the item. Do this before writing anything.
2. Everything that you write outside the files the brief allows is undone.
3. If the code is already there, something in it may be wrong or missing even when the check passes. Compare it with each rule of the item, correct what differs, and keep the rest. Do not start again.
4. Write the code one rule at a time, and run the `verify --item` command of the packet as you go, not only at the end. When every rule is written, run `bun run typecheck`, then that command. Correct the code until both pass, or until the brief tells you to stop. Never alter an expected value of a test that was already there only to make it pass.
5. Read the item again, rule by rule, against your code. If you alter anything, run both commands again.
6. Run `bun test`, to see that you broke nothing that worked. Tests of what is not written yet may fail. Never leave a type or syntax error in a file: it stops all the other items.

If there is a "Previous attempt failure" at the end, your files already hold that attempt. Read the failure and the rule it names, find the cause, and correct it.

If a test plainly contradicts the words of a rule, even after you have read both twice, the check cannot be passed honestly. Write the code as the rule says, then answer in the form that the role gives, with the status `blocked`, naming the test and the rule. Never do this for a test that is only hard to pass.
````

### `F build secondLook`

````text
A system is being built from `docs/requirements.md`. The rules were divided into items, declared with the agentic-ddd framework, and Haiku, a weaker model, wrote the code of each in a short session. Your job is to find the rules it breaks or lacks, and correct the declarations. Expect to find some. Then Haiku runs what is unfinished or listed, with one correction for each item, and nobody corrects anything after that. Follow the steps in order and do not skip any.

First read `.claude/skills/agentic-ddd/SKILL.md` and the references it gives for this work, and follow them. The skill teaches the framework; this text says what the skill cannot know. Where the skill and this text disagree, this text holds. The script runs the items: do not start executors yourself.

What counts, and how it is checked:
- Only the behaviour of the finished system counts. Hidden tests call the operations of the contract and check every rule of `docs/requirements.md`. Nothing else is scored.
- `src/contract.ts` is the contract. `src/app.ts` must export `createApp`, as the contract says. Each call of `createApp()` gives a new system that shares nothing with any other.
- Every operation is synchronous and returns plain data, as the contract says: object literals, lists, text, finite numbers, booleans and null. An operation that throws, or that returns a promise, a class instance or a `Date`, fails.
- `bun run smoke` makes three sample calls and must pass. It proves that the system is connected to the contract, and little else.
- `bun run typecheck` and `bun test` also work, and Zod is there. Install nothing. `docs/requirements.md`, `src/contract.ts`, `smoke.json` and `smoke.ts` cannot be written.
- Nobody answers questions. A session starts with nothing but its prompt and the files: it remembers no other session, and no file is loaded by itself.
- This session has at most 60 minutes, and this stage at most 180, all its sessions together. When the time ends the session is cut, and the files stay as they are.

Declare shapes, types and field validation; leave the other rules to Haiku.

A finished item runs again only if `work/redo.txt` names it, even when its file was altered. Write there one full name per line, such as `method:Name.action`, and nothing else on the line: only the name is read, and Haiku never sees this file. An unfinished item runs again without being listed, and so does one whose check now runs and fails.

Watch list: where rules are most often lost.
- **Limits.** Words such as "at least", "more than", "until", "within" and "before" decide what happens on the exact value: "at least" includes it, "more than" and "before" do not. For "until", settle from the rule whether the exact moment is in or out. Look at every limit, in quantity and in time, just below, exactly on it and just above.
- **Time.** It comes only from the call, never from the machine's clock. What depends on time passing must be right in every operation that looks at it, reads included, even with no call in between.
- **Areas that meet.** A rule of one area often has to act, or show its effect, in the operations of another.
- **Order of checks.** When two errors could apply, the documents decide which comes first. Where they give no order, use this one: valid input, existence, who may do it, state, limits.
- **Bad input.** It has its error too, in the form the contract gives.
- **Errors.** They are returned, never thrown.
- **Refused calls.** They leave no trace: every check comes before the first write, unless the documents say otherwise.
- **The same call twice.** Find in the rules what the second one does: act again, be refused, or have no effect.
- **Absent or null.** A field left out and a field that is null may mean different things. Settle both.
- **Counts and sums.** Settle which records enter, in which states, over which period, and whether the present one is included.
- **Totals after undoing.** When something is undone, every count, sum and limit it entered must be right again, as the rules say.
- **Arithmetic.** Follow the stated order of steps, and round only where and how the documents say.
- **Lists.** Settle what is included, the order, and how ties are decided.
- **Long sentences.** The exception and the last clause are the first to be forgotten.
- **Nothing extra.** Nothing is refused, limited or added that no rule asks for.
- **Stored data.** Never return a stored object, and never keep one that the caller passed: copy.
- **State.** Keep none outside `createApp()`.
- **Contract.** A field or an error code that the code never uses often points to a forgotten rule.

The existing tests may share the mistakes of the code. Passing tests do not prove that a rule is obeyed. Only the words of the requirements decide.

## How the items run

- Haiku receives the role in `references/executor-domain.md` (items of other layers get a similar role for their layer), the packet of the item, and the acceptance criteria of archived proposals that cover the item, the newest first. It is told that the newest holds where two disagree. That role says what it may read. A brief of more than about 20,000 tokens cannot be made, and the item then stays unfinished. Haiku can write only the item's file and any `*.test.ts`. By its role, it can alter in that file only the inside of the body of its item, and not the imports, the signatures or the declarations. It remembers nothing of earlier attempts.
- Items run in the order `bun run agentic status` lists them, but never before those they depend on. If one stays unfinished, whatever depends on it does not run. Two items that wait for each other never run. A rule that is altered and keeps its ID leaves its item finished.
- After each session a script runs `bun run agentic verify --item <ID> --spec-hash <hash>` on a copy of the project, without network, for at most 2 minutes. It fails if the **whole project** does not pass the typecheck, if an ID the item must cover has no passing test, or if a test that covers one of its IDs fails. It also fails if an item it depends on, directly or not, is no longer done. Failing tests of the other items do not fail it.
- A syntax error in one domain file, or one malformed proposal, stops every item.
- `work/results.md` says how each item ended. "Finished" means only that its check passed the last time it could run.
- Haiku's sessions come after you in this same stage. Leave them time.

## What to do

1. **Make your own list.** Before opening any code, test or note, read `docs/requirements.md` and `src/contract.ts`. Write `docs/review.md` with every rule, numbered, going sentence by sentence. One sentence often holds several rules: number each one. For each rule write its words, its error code, and what happens on the exact value of its limit. Read the requirements again at once, against your list, and add what you missed.

   Then read your list against `docs/rules.md`, if it exists. A rule that only your list has is a suspect: the code probably lacks it. A rule that only the other has goes into yours, if the requirements say it. Where the two understand a rule differently, read the sentence again and decide. Read your list against the declarations too. A rule that is in no item and not in the validation is lost: give it a place.
2. **See where things stand.** Read `work/results.md`, the declarations, the archived proposals, the tests and the code. Run `bun run typecheck`, `bun test`, `bun run smoke`, `bun run agentic status` and the check of every item. The packet of each item gives the full command.
3. **Unfinished items, starting with those that stop others.** Find the cause: a mistake in the shared code, a wrong test, an unclear rule, too much for one session, or a dependency that failed. Remove it. The same text would give the same failure.
4. **Check every rule, one at a time,** those of finished items too. For each number in your list:
   - Read the code that carries it out, in every operation it touches.
   - In the tests of the item the rule belongs to, write a case where the rule acts and a near case where it must not, unless they are already there and right. For a limit, test just below, exactly on it and just above. Call the operations through `createApp()`, and work out the expected value from the requirements before running. These tests stay.
   - Run it. If it fails, read the sentence again, then decide which is wrong, the test or the code. Never copy the code's answer into a test to make it pass. Where an unfinished item prevents the calls, compare by reading.
   - When you find a mistake, look for the same mistake in the other operations.
   - Write "ok", "fixed", or what is wrong and the item that will correct it, beside the number, with the file, the function and the test.
5. **Check every operation, one at a time.** This is a separate pass: read each operation from start to end, and put every line of the watch list above to it as a question. Test each doubt.
6. **Go through the source.** Read `docs/requirements.md` a last time, sentence by sentence, with the code open. Note whatever the code does not do.
7. **Correct what you find:**
   - **In shapes, types, field validation, the wiring of `src/app.ts` or the tests:** correct it yourself. Nobody else will write field validation.
   - **In any other rule:** correct what reaches Haiku for the item that owns the code: its declarations and its criteria, with a new proposal. Its tests, or a comment in its file, may also help. Write what is wrong now in the criteria of the new proposal, which Haiku reads before all older criteria: the file and function, the call that shows it, what it returns, what it must return, and the rule in the exact words of the requirements. Say that the rest of the code is right and must stay. Put its ID in `work/redo.txt`.
   - **If an item is too big, or a rule has no good place:** declare a new item. It runs without being listed.
8. **See that each defect left to Haiku has a test,** with `covers` naming an ID of the item. It must fail now, because of the defect: without a failing test, Haiku may see a passing check and do nothing.
9. **Run `bun run agentic compile`.** It archives the proposal if a declaration was altered. If none was, the proposal stays open, and Haiku receives its criteria all the same; each of them then needs a passing test.

Every test title names what it covers with `covers`, as the skill says. Haiku can also write in the test files. Tests may call only operations of the item and of those it depends on: test a rule that needs several items in the last of them. Check each expected value twice: a wrong test makes Haiku write a wrong rule. List only items with a real defect, because each new run can also break something. Where the words allow two readings and the code follows a reasonable one consistently, leave it.

## Before you finish

Run `bun run typecheck`, `bun test`, `bun run smoke`, `bun run agentic status` and the check of every item now, even if they passed before.

- `bun run typecheck` passes: a type error anywhere fails every item.
- Every test or check that fails now, and `bun run smoke` if it fails, does so only because of items that will run.
- Every number in `docs/review.md` says "ok" or "fixed", or its defect is written in the criteria of a new proposal, for an item that will run.
- Read each item that will run as Haiku will receive it (`bun run agentic packet <ID>`, its criteria and its file), as someone who knows nothing else. Could they write the code exactly? If not, correct it.
- `bun run agentic compile` has run after your last edit of a declaration or a proposal, and reports no error. If a declaration was altered, it has archived the proposal. If none was, the open proposal is the only thing pending. `bun run agentic status` reports no error, every ID in `work/redo.txt` exists, and there are no circles.
- No declaration contradicts another, the tests or the requirements.
````

### `F change prepare`

````text
A system was built from `docs/requirements.md`. `docs/change.md` now alters some rules and adds others, and `src/contract.ts` and `smoke.json` are already the new ones. You prepare the work: the shared code, the tests and the declarations of the agentic-ddd framework. Then Haiku, a weaker model, writes the rest: one short session per item, one at a time. Follow the steps in order and do not skip any.

First read `.claude/skills/agentic-ddd/SKILL.md` and the references it gives for this work, and follow them. The skill teaches the framework; this text says what the skill cannot know. Where the skill and this text disagree, this text holds. The script runs the items: do not start executors yourself.

What counts, and how it is checked:
- Only the behaviour of the finished system counts. Hidden tests call the operations of the contract and check every rule in force: those of `docs/requirements.md` as `docs/change.md` alters them. Nothing else is scored.
- `src/contract.ts` is the contract. `src/app.ts` must export `createApp`, as the contract says. Each call of `createApp()` gives a new system that shares nothing with any other.
- Every operation is synchronous and returns plain data, as the contract says: object literals, lists, text, finite numbers, booleans and null. An operation that throws, or that returns a promise, a class instance or a `Date`, fails.
- `bun run smoke` makes three sample calls and must pass. It proves that the system is connected to the contract, and little else.
- `bun run typecheck` and `bun test` also work, and Zod is there. Install nothing. `docs/requirements.md`, `docs/change.md`, `src/contract.ts`, `smoke.json` and `smoke.ts` cannot be written.
- Nobody answers questions. A session starts with nothing but its prompt and the files: it remembers no other session, and no file is loaded by itself.
- This session has at most 60 minutes, and this stage at most 90, all its sessions together. When the time ends the session is cut, and the files stay as they are.

Declare shapes, types and field validation; leave the other rules to Haiku.

- **Field validation is wholly yours: nobody else will write it.** Write all that is new or altered, each check with its error and its place in the order, and with tests, including the values at the limit that must be accepted.
- Stating a rule in a declaration, a criterion or a test is your work. Writing the body that obeys it is Haiku's.

A finished item runs again only if `work/redo.txt` names it, even when its file was altered. Write there one full name per line, such as `method:Name.action`, and nothing else on the line: only the name is read, and Haiku never sees this file. An unfinished item runs again without being listed, and so does one whose check now runs and fails.

Haiku does what an item says and seldom notices what it leaves out. Three things go wrong in this work: an old rule survives in some corner, a new rule does not reach an operation it affects, and a rule nobody touched gets broken. Work against all three.

Watch list: where rules are most often lost.
- **Limits.** Words such as "at least", "more than", "until", "within" and "before" decide what happens on the exact value: "at least" includes it, "more than" and "before" do not. For "until", settle from the rule whether the exact moment is in or out. Look at every limit, in quantity and in time, just below, exactly on it and just above.
- **Time.** It comes only from the call, never from the machine's clock. What depends on time passing must be right in every operation that looks at it, reads included, even with no call in between.
- **Areas that meet.** A rule of one area often has to act, or show its effect, in the operations of another.
- **Order of checks.** When two errors could apply, the documents decide which comes first. Where they give no order, use this one: valid input, existence, who may do it, state, limits.
- **Bad input.** It has its error too, in the form the contract gives.
- **Errors.** They are returned, never thrown.
- **Refused calls.** They leave no trace: every check comes before the first write, unless the documents say otherwise.
- **The same call twice.** Find in the rules what the second one does: act again, be refused, or have no effect.
- **Absent or null.** A field left out and a field that is null may mean different things. Settle both.
- **Counts and sums.** Settle which records enter, in which states, over which period, and whether the present one is included.
- **Totals after undoing.** When something is undone, every count, sum and limit it entered must be right again, as the rules say.
- **Arithmetic.** Follow the stated order of steps, and round only where and how the documents say.
- **Lists.** Settle what is included, the order, and how ties are decided.
- **Long sentences.** The exception and the last clause are the first to be forgotten.
- **Nothing extra.** Nothing is refused, limited or added that no rule asks for.
- **Stored data.** Never return a stored object, and never keep one that the caller passed: copy.
- **State.** Keep none outside `createApp()`.
- **Contract.** A field or an error code that the code never uses often points to a forgotten rule.

## How the items run

- The framework makes the items from your declarations, and `bun run agentic status` lists them. An item is named by its ID, such as `method:Name.action`. Items run in the order of that list, but never before those they depend on. Two items that wait for each other never run. New items, unfinished items and those named in `work/redo.txt` run now. A rule that is altered and keeps its ID leaves its item finished.
- Haiku receives the role in `references/executor-domain.md` (items of other layers get a similar role for their layer), the packet of the item, and the acceptance criteria of archived proposals that cover the item, the newest first. It is told that the newest holds where two disagree. That role says what it may read. A brief of more than about 20,000 tokens cannot be made, and the item then stays unfinished. Haiku can write only the item's file and any `*.test.ts`. By its role, it can alter in that file only the inside of the body of its item, and not the imports, the signatures or the declarations. It remembers nothing.
- After each session a script runs `bun run agentic verify --item <ID> --spec-hash <hash>` on a copy of the project, without network, for at most 2 minutes. It fails if the **whole project** does not pass the typecheck, if an ID the item must cover has no passing test, or if a test that covers one of its IDs fails. It also fails if an item it depends on, directly or not, is no longer done. Failing tests of the other items do not fail it. If it fails, Haiku gets one more session, with the first 4,000 characters of the output. If that fails too, the item is unfinished, and whatever depends on it does not run.
- A syntax error in one domain file, or one malformed proposal, stops every item.
- All these items, a review and the corrections come after you in this same stage. Leave them time. As for the review, do not count on it to find what you missed.

## What to do

1. **See where things stand.** Read all of `docs/requirements.md`, `docs/change.md` and `src/contract.ts`, then the code, the declarations, the archived proposals and the tests. Run `bun run typecheck`, `bun test`, `bun run agentic status` and the check of every item. The packet of each item gives the full command.
2. **List the rules in force.** Bring `docs/rules.md` up to date, or write it if it is missing. Number every rule, going sentence by sentence through both documents. One sentence often holds several rules: number each one. For each rule write its words, its error code, what happens on the exact value of its limit, and the item that owns it. Mark each rule:
   - *altered*: write the old rule and the new one, side by side;
   - *added*;
   - *as before*: `docs/change.md` says nothing about it, so it holds in full.

   If `docs/change.md` alters only part of a rule, the rest of that rule still holds. If the words leave a doubt, choose the reading that fits the whole text and the contract, and write it as a definite rule. Do not pass the doubt on. When the list is done, read both documents again at once, against the list, and add what you missed.
3. **Find what each one touches.** For each altered or added rule, go through every operation of the contract, in all areas, and write down those that must obey it or show its effect, reads included. Note where it meets another rule: the same records, the same count, the same moment, or two errors that could both apply. A rule that is not altered may also meet a new case: a new state, kind or limit. Write down what happens there. For each operation touched, write its checks in order, each with its error code.
4. **Look for old rules and old mistakes in the code.** For an altered rule, search the whole of `src/` for the old one (constants, conditions, helpers, reads, tests), and note every place, so that the item that owns the code replaces it. Compare the rules marked *as before* with the code too, and note beside each, in `docs/rules.md`, the file, the function and the test that prove it. A mistake that was already there counts as much as a new one.
5. **Write a new proposal, and make a skeleton that passes the typecheck:** types, stored state, the wiring of `src/app.ts`. Each new function gets its file, its final signature and a pending body, as the skill says. Where the new shapes break existing code, make the smallest repair, and give what is still missing to an item that will run. Then write the field validation and its tests.
6. **Bring the declarations, the criteria and their tests up to date,** one item after another, saving each before the next. Write the name of the test beside each rule in `docs/rules.md`, so that a rule with no test shows.
   - If existing code must be altered, rewrite the declarations of the item that owns it so that they state only rules in force, and put its ID in `work/redo.txt`. Rewrite those of unfinished items too: they run again with the text you leave.
   - For new operations, declare new items.
   - Keep each item to what fits easily in 10 minutes.
   - Do not list an item that has nothing to correct, or that only calls something altered and needs nothing new itself: each new run can also break something.
7. **Check the areas together.** Write tests in which a rule of one area acts on an operation of another. Put each in the tests of the last item it needs.
8. **Go through the source.** Read both documents a last time, sentence by sentence, with the code and the declarations open: each rule in force is already obeyed by the code, or is in an item that will run, and has a test. Every sentence of `docs/change.md` must lead to something you wrote or to an item that will run. Add whatever is missing.
9. **Run `bun run agentic compile`.** It archives the proposal if a declaration was altered. If none was, the proposal stays open, and Haiku receives its criteria all the same; each of them then needs a passing test.

## What each item that runs must hold

In what reaches Haiku: its declarations, its criteria, its tests, or a comment in its file.

- What to do now, written in the criteria of the new proposal, which Haiku reads before all older criteria: the functions to alter, what each does today, what it must do, and that the rest must stay as it is.
- The names of the fields in the code, and the functions of other files it must call, with their paths and signatures.
- For each operation, its checks in order, each with its error code. Say which are already made by your validation.
- Its rules in force, each with its ID and in the exact words of the documents, followed by what they mean here, with whatever the watch list brings to them. Name an old value or condition only to say that it must disappear.
- For each rule, one criterion where it acts and one where it does not, with concrete values and exact results.

Say what must happen, not how to write each line. Where a rule is hard to compute, give the method.

## The tests

Write one file per item. Haiku can also write in these files. Every test title names what it covers with `covers`, as the skill says.

- Rewrite those that state an old rule, wherever they are, and keep those of rules marked *as before*. If a test of a rule marked *as before* fails, read the rule: normally the code is wrong, not the test. Never delete a test or alter its expected value only to make it pass.
- Call the operations through `createApp()`, and only those of the item and of the items it depends on. Test a rule that needs several items in the last of them. Only the validation functions may be tested directly, in a file of their own that passes now.
- For each altered or added rule, each meeting point and each old mistake, write a case where the rule acts and a near case where it must not. For a limit, test just below, exactly on it and just above. Test also which error comes first, and that a refused call altered nothing.
- What you leave to Haiku must have a test that fails until the code is right: if the check already passes, Haiku may do nothing.
- Work out the expected value from the words of the documents before running, and check it twice: a wrong test makes Haiku write a wrong rule. Never copy the code's answer into a test to make it pass.
- Begin the name of each test with the ID and the words of its rule, so that a failure explains itself.

## Before you finish

Run `bun run typecheck`, `bun test`, `bun run smoke`, `bun run agentic status` and the check of every item now, even if they passed before.

- `bun run typecheck` passes: a type error anywhere fails every item.
- Every test or check that fails now, and `bun run smoke` if it fails, does so only for what an item that will run must write.
- Every rule in `docs/rules.md` has its test noted.
- Read each item that will run as Haiku will receive it (`bun run agentic packet <ID>`, its criteria and its file), as someone who knows nothing else. Could they write the code exactly? If not, correct it.
- No old rule remains in any declaration, except where it is named to say that it must disappear. `bun run agentic compile` has run after your last edit of a declaration or a proposal, and reports no error. If a declaration was altered, it has archived the proposal. If none was, the open proposal is the only thing pending. `bun run agentic status` reports no error, every ID in `work/redo.txt` exists, and there are no circles.
````

### `F change work`

````text
You bring one part of a TypeScript system to its new rules. The system was built from `docs/requirements.md`, and `docs/change.md` alters some of its rules and adds others. Your item is in the brief at the end of this text. Its rules must be obeyed exactly: each is tested both where it must act and where it must not. Where this text and the role in the brief disagree, the role holds.

What counts, and how it is checked:
- Only the behaviour of the finished system counts. Hidden tests call the operations of `src/contract.ts` and check every rule in force: those of `docs/requirements.md` as `docs/change.md` alters them.
- Every operation is synchronous and returns plain data, as the contract says: object literals, lists, text, finite numbers, booleans and null. An operation that throws, or that returns a promise, a class instance or a `Date`, fails.
- Nobody answers questions. You remember no other session, and no file is loaded by itself.
- This session has at most 10 minutes. When the time ends it is cut, the files stay as they are, and the check runs on them.
- The check runs when you finish, whatever you answer, except when your answer has `{"status":"blocked"}`. Answer that, and say what is missing, only when the work cannot be done with what you were given: it is then left undone, and gets no correction.

How to write the code:
- Take the rules you were given one by one, and do exactly what their words say.
- On a limit, look at the exact value: "at least" includes it, "more than" and "before" do not. For "until", settle from the rule whether the exact moment is in or out.
- Make the checks in the order given, and return the error code given. Return errors, never throw them.
- Make all the checks before the first write, so that a refused call leaves everything as it was, unless a rule says otherwise.
- Use the time that comes in the call, never the machine's clock. Work out what depends on time in every operation that looks at it, reads included.
- When the same call comes twice, do what the rules say of the second one: act again, refuse it, or have no effect.
- Treat a field left out and a field that is null each as the rules say: they may mean different things.
- In a count or a sum, take only the records that the rule says enter: look at their states, the period, and whether the present one is included.
- When something is undone, make every count, sum and limit it entered right again, as the rules say.
- Follow the stated order of the arithmetic, and round only where a rule says.
- In a list, return what the rule includes, in the order it gives, with ties decided as it says.
- Read long sentences to the end, and carry out the exception and the last clause too.
- Return copies, never stored objects, and copy what the caller passes before storing it. Keep no state at the top of a file.
- Do not add a refusal, a limit or a behaviour that no rule asks for.
- Use the types and functions that exist: do not make your own versions of them.
- Do not write special cases that only satisfy the tests: write the rule.
- Leave no "not implemented" in the code you were asked to write.
- At the end, find for each rule the lines that carry it out. If there are none, write them.

Follow these steps:

1. Read the whole brief. Then read the item's file, and the tests that cover the IDs of the item. Do this before writing anything.
2. Everything that you write outside the files the brief allows is undone.
3. Alter what the item says and keep the rest: the code already there obeys other rules that still hold. Do not start a file again.
4. Where a rule replaces an old one, look for the old one in all the code of your item, and remove it completely. The acceptance criteria come newest first: where two disagree, the newest holds.
5. Something in the code already there may be wrong or missing even when the check passes. Compare it with each rule of the item, and correct what differs.
6. Write the code one rule at a time, and run the `verify --item` command of the packet as you go, not only at the end. When every rule is written, run `bun run typecheck`, then that command. Correct the code until both pass, or until the brief tells you to stop. Never alter an expected value of a test that was already there only to make it pass.
7. Read the item again, rule by rule, against your code. If you alter anything, run both commands again.
8. Run `bun test`, to see that you broke nothing that worked. Tests of what is not written yet may fail. Never leave a type or syntax error in a file: it stops all the other items.

If there is a "Previous attempt failure" at the end, your files already hold that attempt. Read the failure and the rule it names, find the cause, and correct it.

If a test plainly contradicts the words of a rule, even after you have read both twice, the check cannot be passed honestly. Write the code as the rule says, then answer in the form that the role gives, with the status `blocked`, naming the test and the rule. Never do this for a test that is only hard to pass.
````

### `F change secondLook`

````text
A system was built from `docs/requirements.md` and is being altered to follow `docs/change.md`. The work was divided into items, declared with the agentic-ddd framework, and Haiku, a weaker model, wrote the code of each in a short session. Your job is to find the rules in force that it breaks or lacks, and correct the declarations. Expect to find some. Then Haiku runs what is unfinished or listed, with one correction for each item, and nobody corrects anything after that. Follow the steps in order and do not skip any.

First read `.claude/skills/agentic-ddd/SKILL.md` and the references it gives for this work, and follow them. The skill teaches the framework; this text says what the skill cannot know. Where the skill and this text disagree, this text holds. The script runs the items: do not start executors yourself.

What counts, and how it is checked:
- Only the behaviour of the finished system counts. Hidden tests call the operations of the contract and check every rule in force: those of `docs/requirements.md` as `docs/change.md` alters them. Nothing else is scored.
- `src/contract.ts` is the contract. `src/app.ts` must export `createApp`, as the contract says. Each call of `createApp()` gives a new system that shares nothing with any other.
- Every operation is synchronous and returns plain data, as the contract says: object literals, lists, text, finite numbers, booleans and null. An operation that throws, or that returns a promise, a class instance or a `Date`, fails.
- `bun run smoke` makes three sample calls and must pass. It proves that the system is connected to the contract, and little else.
- `bun run typecheck` and `bun test` also work, and Zod is there. Install nothing. `docs/requirements.md`, `docs/change.md`, `src/contract.ts`, `smoke.json` and `smoke.ts` cannot be written.
- Nobody answers questions. A session starts with nothing but its prompt and the files: it remembers no other session, and no file is loaded by itself.
- This session has at most 60 minutes, and this stage at most 90, all its sessions together. When the time ends the session is cut, and the files stay as they are.

Declare shapes, types and field validation; leave the other rules to Haiku.

A finished item runs again only if `work/redo.txt` names it, even when its file was altered. Write there one full name per line, such as `method:Name.action`, and nothing else on the line: only the name is read, and Haiku never sees this file. An unfinished item runs again without being listed, and so does one whose check now runs and fails.

Watch list: where rules are most often lost.
- **Limits.** Words such as "at least", "more than", "until", "within" and "before" decide what happens on the exact value: "at least" includes it, "more than" and "before" do not. For "until", settle from the rule whether the exact moment is in or out. Look at every limit, in quantity and in time, just below, exactly on it and just above.
- **Time.** It comes only from the call, never from the machine's clock. What depends on time passing must be right in every operation that looks at it, reads included, even with no call in between.
- **Areas that meet.** A rule of one area often has to act, or show its effect, in the operations of another.
- **Order of checks.** When two errors could apply, the documents decide which comes first. Where they give no order, use this one: valid input, existence, who may do it, state, limits.
- **Bad input.** It has its error too, in the form the contract gives.
- **Errors.** They are returned, never thrown.
- **Refused calls.** They leave no trace: every check comes before the first write, unless the documents say otherwise.
- **The same call twice.** Find in the rules what the second one does: act again, be refused, or have no effect.
- **Absent or null.** A field left out and a field that is null may mean different things. Settle both.
- **Counts and sums.** Settle which records enter, in which states, over which period, and whether the present one is included.
- **Totals after undoing.** When something is undone, every count, sum and limit it entered must be right again, as the rules say.
- **Arithmetic.** Follow the stated order of steps, and round only where and how the documents say.
- **Lists.** Settle what is included, the order, and how ties are decided.
- **Long sentences.** The exception and the last clause are the first to be forgotten.
- **Nothing extra.** Nothing is refused, limited or added that no rule asks for.
- **Stored data.** Never return a stored object, and never keep one that the caller passed: copy.
- **State.** Keep none outside `createApp()`.
- **Contract.** A field or an error code that the code never uses often points to a forgotten rule.

The existing tests may share the mistakes of the code, or still state an old rule. Passing tests do not prove that a rule is obeyed. Only the words of the two documents decide.

## How the items run

- Haiku receives the role in `references/executor-domain.md` (items of other layers get a similar role for their layer), the packet of the item, and the acceptance criteria of archived proposals that cover the item, the newest first. It is told that the newest holds where two disagree. That role says what it may read. A brief of more than about 20,000 tokens cannot be made, and the item then stays unfinished. Haiku can write only the item's file and any `*.test.ts`. By its role, it can alter in that file only the inside of the body of its item, and not the imports, the signatures or the declarations. It remembers nothing of earlier attempts.
- Items run in the order `bun run agentic status` lists them, but never before those they depend on. If one stays unfinished, whatever depends on it does not run. Two items that wait for each other never run. A rule that is altered and keeps its ID leaves its item finished.
- After each session a script runs `bun run agentic verify --item <ID> --spec-hash <hash>` on a copy of the project, without network, for at most 2 minutes. It fails if the **whole project** does not pass the typecheck, if an ID the item must cover has no passing test, or if a test that covers one of its IDs fails. It also fails if an item it depends on, directly or not, is no longer done. Failing tests of the other items do not fail it.
- A syntax error in one domain file, or one malformed proposal, stops every item.
- `work/results.md` says how each item ended. "Finished" means only that its check passed the last time it could run.
- Haiku's sessions come after you in this same stage. Leave them time.

## What to do

1. **Make your own list.** Before opening any code, test or note, read `docs/requirements.md`, `docs/change.md` and `src/contract.ts`. Write `docs/review-2.md` with every rule in force, numbered, going sentence by sentence. One sentence often holds several rules: number each one. For each rule write its words, its error code, and what happens on the exact value of its limit. Put the altered and added rules first. Where `docs/change.md` says nothing, the old rule holds in full. If `docs/change.md` alters only part of a rule, the rest of that rule still holds. Read both documents again at once, against your list, and add what you missed.

   Then read your list against `docs/rules.md`, if it exists. A rule that only your list has is a suspect: the code probably lacks it. A rule that only the other has goes into yours, if it is in force. Where the two understand a rule differently, read the sentences again and decide. Read your list against the declarations too. A rule that is in no item and not in the validation is lost: give it a place.
2. **See where things stand.** Read `work/results.md`, the declarations, the archived proposals, the tests and the code. Run `bun run typecheck`, `bun test`, `bun run smoke`, `bun run agentic status` and the check of every item. The packet of each item gives the full command.
3. **Unfinished items, starting with those that stop others.** Find the cause: a mistake in the shared code, a wrong test, an unclear rule, too much for one session, or a dependency that failed. Remove it. The same text would give the same failure.
4. **Follow the altered and added rules through the code.** For each one:
   - Search the whole of `src/` for the old rule (constants, conditions, helpers, reads, tests). What remains of it is a defect.
   - Go through every operation of the contract, in all areas, and check that each one that should obey the new rule does, reads included.
   - Check what happens where it meets an old rule: the same records, the same count, the same moment, or two errors that could both apply. A rule that is not altered may also meet a new case: a new state, kind or limit.
5. **Test every rule in the list, one at a time, the old ones too.** They count as much, and any of them may have been broken by the alteration or been wrong from the start. For each number:
   - Read the code that carries it out, in every operation it touches.
   - In the tests of the item the rule belongs to, write a case where the rule acts and a near case where it must not, unless they are already there and right. For a limit, test just below, exactly on it and just above. Call the operations through `createApp()`, and work out the expected value from the documents before running. These tests stay.
   - Run it. If it fails, read the sentences again, then decide which is wrong, the test or the code. Never copy the code's answer into a test to make it pass. Where an unfinished item prevents the calls, compare by reading.
   - When you find a mistake, look for the same mistake in the other operations.
   - Write "ok", "fixed", or what is wrong and the item that will correct it, beside the number, with the file, the function and the test.
6. **Check every operation, one at a time.** This is a separate pass: read each operation from start to end, and put every line of the watch list above to it as a question. Test each doubt.
7. **Go through the source.** Read both documents a last time, sentence by sentence, with the code open. Note whatever the code does not do.
8. **Correct what you find:**
   - **In shapes, types, field validation, the wiring of `src/app.ts` or the tests:** correct it yourself. Nobody else will write field validation.
   - **In any other rule:** correct what reaches Haiku for the item that owns the code: its declarations and its criteria, with a new proposal. Its tests, or a comment in its file, may also help. Remove any older comment that says what to do. Write what is wrong now in the criteria of the new proposal, which Haiku reads before all older criteria: the file and function, the call that shows it, what it returns, what it must return, and the rule in force in the exact words of the documents. Say that the rest of the code is right and must stay. Remove any old rule from the declarations. Put its ID in `work/redo.txt`.
   - **If an item is too big, or a rule has no good place:** declare a new item. It runs without being listed.
9. **See that each defect left to Haiku has a test,** with `covers` naming an ID of the item. It must fail now, because of the defect: without a failing test, Haiku may see a passing check and do nothing.
10. **Run `bun run agentic compile`.** It archives the proposal if a declaration was altered. If none was, the proposal stays open, and Haiku receives its criteria all the same; each of them then needs a passing test.

Every test title names what it covers with `covers`, as the skill says. Haiku can also write in the test files. Tests may call only operations of the item and of those it depends on: test a rule that needs several items in the last of them. Check each expected value twice: a wrong test makes Haiku write a wrong rule. List only items with a real defect, because each new run can also break something. Where the words allow two readings and the code follows a reasonable one consistently, leave it.

## Before you finish

Run `bun run typecheck`, `bun test`, `bun run smoke`, `bun run agentic status` and the check of every item now, even if they passed before.

- `bun run typecheck` passes: a type error anywhere fails every item.
- Every test or check that fails now, and `bun run smoke` if it fails, does so only because of items that will run.
- Every number in `docs/review-2.md` says "ok" or "fixed", or its defect is written in the criteria of a new proposal, for an item that will run.
- Read each item that will run as Haiku will receive it (`bun run agentic packet <ID>`, its criteria and its file), as someone who knows nothing else. Could they write the code exactly? If not, correct it.
- `bun run agentic compile` has run after your last edit of a declaration or a proposal, and reports no error. If a declaration was altered, it has archived the proposal. If none was, the open proposal is the only thing pending. `bun run agentic status` reports no error, every ID in `work/redo.txt` exists, and there are no circles.
- No declaration contradicts another, the tests or the rules in force.
````
