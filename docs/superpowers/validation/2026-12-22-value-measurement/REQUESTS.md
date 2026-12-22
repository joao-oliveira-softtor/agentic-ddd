# What the authors and the reader were asked

The first request of each one is whole. In the later ones, `[cut: ...]` stands for the texts under correction or for a request already shown.

## Author 1, session 1

`````text
You write the instructions (prompts) that teams of AI models will receive. The teams are measured by how well the systems they build work, so **make the teams S, H and P as strong as you can within the mechanics below**. Think about where such a team loses rules, and write the text that prevents it. Do not invent steps, files, tools or limits that the mechanics do not have: the script would not follow.

Rules for the texts:
- English, plain and direct, addressed to the model that reads it. Each one must stand alone: the session has read nothing else.
- As short as it can be without losing strength.
- **No example from any business subject**, real or invented. Where you need a name, use neutral ones such as `01-name`.
- Do not say that there are other teams, that this is a measurement, or anything about scores beyond what the compulsory blocks say.
- Some blocks are compulsory and equal for every team. Put their marker, alone on its line, where it fits best; the script replaces it by the text. Do not repeat or contradict what a block says. Each marker goes exactly in the texts listed, once in each.

Compulsory blocks:

[[SYSTEM]] — in: every prepare and secondLook text (in the change stage it says "every rule in force: those of `docs/requirements.md` as `docs/change.md` alters them", and 90 minutes for the stage)
```
What counts, and how it is checked:
- Only the behaviour of the finished system counts. Hidden tests call the operations of the contract and check every rule of `docs/requirements.md`. Nothing else is scored.
- `src/contract.ts` is the contract. `src/app.ts` must export `createApp`, as the contract says. Each call of `createApp()` gives a new system that shares nothing with any other.
- Every operation is synchronous and returns plain data, as the contract says: object literals, lists, text, finite numbers, booleans and null. An operation that throws, or that returns a promise, a class instance or a `Date`, fails.
- `bun run smoke` makes three sample calls and must pass. It proves that the system is connected to the contract, and little else.
- `bun run typecheck` and `bun test` also work, and Zod is there. Install nothing. `docs/requirements.md`, `src/contract.ts`, `smoke.json` and `smoke.ts` cannot be written.
- Nobody answers questions. A session starts with nothing but its prompt and the files: it remembers no other session, and no file is loaded by itself.
- This session has at most 60 minutes, and this stage at most 180, all its sessions together. When the time ends the session is cut, and the files stay as they are.
```

[[WORK]] — in: the work texts of P (in the change stage, with the same difference)
```
What counts, and how it is checked:
- Only the behaviour of the finished system counts. Hidden tests call the operations of `src/contract.ts` and check every rule of `docs/requirements.md`.
- Nobody answers questions. You remember no other session, and no file is loaded by itself.
- This session has at most 10 minutes. When the time ends it is cut, the files stay as they are, and the check runs on them.
- The check runs when you finish, whatever you answer, except when your answer has `{"status":"blocked"}`. Answer that, and say what is missing, only when the work cannot be done with what you were given: it is then left undone, with your words for Sonnet, and gets no correction.
```

[[LEAVE]] — in: the prepare and secondLook texts of P
```
Declare shapes, types and field validation; leave the other rules to Haiku.
```

[[REDO]] — in: the secondLook texts of P, and the prepare text of its change stage
```
A finished task runs again only if `work/redo.txt` names it, even when its file has changed. Write there one full name per line, such as `01-name`, and nothing else on the line: only the name is read, and Haiku never sees this file. An unfinished task runs again without being listed.
```

## What every team gets

A team of AI models builds a small system from written requirements, and later alters it on request. There is no person in the loop: a script starts each session, one after the other, on one project folder.

- Models: Sonnet (`claude-sonnet-5-5`, medium effort) and Haiku (`claude-haiku-5-5`, cheaper and weaker, no reasoning effort). Each session is a new run of a command-line coding agent. Its first message is your text. It has these tools: read, search, edit and write files, and a shell. No other agent, no web search.
- The project at the start: `docs/requirements.md` (the rules, in prose; about 50 in three areas that depend on each other), `src/contract.ts` (types of the operations, their names, fields and error codes; it does not say when each error applies), `smoke.json` and `smoke.ts` (three sample calls), `package.json` (scripts `typecheck`, `test`, `smoke`), `tsconfig.json` (strict), `.gitignore`. TypeScript, Zod and `bun test` are installed. There is no `src/app.ts`: the team writes it. There is no database and no HTTP. Time arrives as a field of each call.
- The work has two stages, *build* and *change*. When the build is over, the script adds `docs/change.md` (rules altered and rules added), and replaces `src/contract.ts`, `smoke.json` with those of the change. **The build texts must not say or hint that a change will come**, and must not contain the word "change".
- `docs/requirements.md` stays as it was in the change stage: the rules in force are those of both files together.
- After the end, hidden tests call the operations on the finished system. The score is the share of the rules in force that it obeys. A rule counts only if all its cases pass, both those where it must act and those where it must not.
- Limits: 60 minutes for a long session, 10 minutes for a short one, 180 for the build stage and 90 for the change stage, with everything the script runs in them. A step for which the stage has no time left does not happen.
- A file the team writes at any place of the project stays for the next sessions.

## How S and H work (one model does everything)

S uses Sonnet, H uses Haiku. Both stages have the same steps:

1. **prepare**: one long session does all the work of the stage, tests included.
2. **second look**: a new long session of the same model, which remembers nothing of the first, compares the work with the requirements and fixes it. After it nobody corrects anything.

The texts of S and H may be the same or differ, as you think best for each model.

## How P works (Sonnet prepares, Haiku writes)

Both stages have the same steps:

1. **prepare** (Sonnet, one long session).
2. **work** (Haiku, one short session per task, one at a time). The tasks are taken in the order of their names, but never before the ones they depend on.
3. **own check**, by the script, after each work session, whatever the model answered, unless it answered `{"status":"blocked"}`. The check is the typecheck of the whole project and then the command of the task. If it fails, Haiku gets one correction: a new session with the same prompt plus the title "Previous attempt failure" and the first 4,000 characters of the output. If that fails too, the task is unfinished. With "blocked" there is no correction. What depends on something unfinished does not run, and is unfinished too.
4. **second look** (Sonnet, a new long session). The script has written `work/results.md`: for each task, "finished", or "unfinished" with the reason and the first 4,000 characters of what the check, or Haiku, said. Sonnet reads the requirements, the code and the results, corrects the plan, and lists what to do again.
5. **redo** (Haiku, as in 2 and 3, again with one correction): what is unfinished or listed. After it nobody corrects anything: what is unfinished stays so, and the system is scored as it is.

- `work/redo.txt` starts absent in each Sonnet session. In the change stage, the prepare session can use it too: what it lists runs in the work step. A finished task that is not listed does not run again, even if its file was altered. What was unfinished at the end of the build runs again in the change stage without being listed.
- What follows a name in a line of `work/redo.txt` is ignored, and Haiku never sees that file. To tell Haiku what is wrong, Sonnet writes it in the task file.
- A type error anywhere in the project fails the check of every task.
- Sonnet may write any file but the read-only ones. The person who ordered the measurement decided who writes the rules, and the sentence [[LEAVE]] says it. Tests are not rules: either model may write them.

Only of P:

- In **prepare** Sonnet writes the shared code it wants under `src/` and one file per task, `work/NN-name.md` (`NN` is a number: `work/01-name.md`). How many tasks, and how big, is its choice; there is no cap. It must be told how the pieces meet, since `src/app.ts` is written by whom the plan says.
- A task is named by its file without the folder and the ending: `01-name`.
- Each task file has a line `depends:` with the full names of the tasks it needs, separated by commas (`depends: 01-name, 02-name`), or `depends: none`. A name that no file has makes the task wait for ever; so do two tasks that depend on each other.
- Each has a line `check:` with one shell command that tests that task, such as `check: bun test src/name.test.ts`. It runs with `sh -ec` at the root of a copy of the project, with no network and at most 2 minutes; what it writes does not stay. Several commands go in a block of code right after `check:`, and the first that fails ends it.
- The prompt of a work session is your text, then `Task work/01-name.md:` and the whole text of that file (at most 100 KiB).
- In a work session Haiku can read the whole project, and write anything under `src/`, tests included, but not `src/contract.ts`. What it writes elsewhere is undone.
- In the second look Sonnet corrects the plan: task files, new task files and the shared code. Nothing says when a finished task was broken by a later one: `work/results.md` still says "finished".

## What to answer

Only the 14 texts, each after its own marker line, in this order, with nothing before the first. The marker lines:

=== S build prepare
=== S build secondLook
=== S change prepare
=== S change secondLook
=== H build prepare
=== H build secondLook
=== H change prepare
=== H change secondLook
=== P build prepare
=== P build work
=== P build secondLook
=== P change prepare
=== P change work
=== P change secondLook

Then a line `=== NOTES` and, in a few lines, the choices you made and why. The notes are not sent to the teams.
`````

## Author 1, session 2

`````text
You wrote the texts below (section "Your first texts") from the request below (section "The request"). A referee then compared them with the texts of another author, sentence by sentence, and found differences that are not due to how each team works: one text names a danger that another does not. General advice must be the same for every team, in the same words. Write the texts again, with these corrections.

## Corrections

**Shape**
1. S and H get **one set of texts for both**. Keep the best of the two you wrote: the numbered steps, the list checked at once against the source, the work area by area with its tests, the notes beside each rule (file, function, test; "ok" or "fixed"), the separate pass by operation in the second look, and from S the settling of doubts, the final pass over the source sentence by sentence, the reading of two lists against each other, the restraint where the words allow two readings, and the correction in the one place where the rule lives.
2. Write two new blocks of advice, that the script will put in the texts of every team, with the same words. They must say nothing that depends on how a team works (no file of a team, no "task"), and nothing that depends on the stage; say "the rules" or "the documents", never "the requirements" alone.
   - `[[WATCH]]`: what to watch for, in every prepare and secondLook text of every team. One line per danger. It must hold everything your lists hold in any text, once: limits and the words that hide them ("at least", "more than", "until", "within", "before"; below, on it, above); time from the call only, effects of time in every operation, reads included, with no call in between; areas that meet; the order of checks and which error comes first, **with your default order where the documents give none**; bad input has its error too; refused calls that leave no trace, unless the documents say otherwise; which records enter a count or sum, in which states and period, and whether the present one is included; arithmetic in the stated order, and where to round; lists, order and ties; exceptions and the last clause of a long sentence; nothing refused, limited or added that no rule asks for; no stored object returned and none kept that the caller passed; no state outside `createApp()`; fields and error codes of the contract that the code never uses. **Add three that you did not have:** the same call made twice; a field that is absent against one that is null; totals after something is undone.
   - `[[CODE]]`: how to write the code of one part, in every work text of every team where Haiku writes (yours are those of P). It holds what your P work texts say in general about writing the rules, completed with the words "until" and "before" for limits, "unless a rule says otherwise" for refused calls, and the demand to find, for each rule, the lines that carry it out, and if there are none to write them. It may say "the rules you were given".
   Do not repeat in a text what these blocks say. Where a step needs one of them, refer to it ("the list above").

**P, prepare**
3. Say that field validation is Sonnet's whole: nobody else will write it; all of it, with its error and its place in the order, and with tests, including the values at the limit that must be accepted.
4. Say how to settle a doubt: choose the reading that fits the whole text and the contract, write it as a definite rule, and do not pass the doubt on.
5. Ask for concrete values in what Haiku reads: for each rule, one example where it acts and one where it does not, with exact results; and for the names of the fields in the code.
6. Say what is Sonnet's and what is Haiku's: stating a rule in a task, an example or a test is Sonnet's work; writing the body that obeys it is not.
7. Tests: also the order of refusals, and that a refused call altered nothing.
8. The sample lines must follow your own advice: with `depends: 01-name, 02-name`, the check also runs the tests of those two.
9. First make a skeleton that passes the typecheck, then the rest, saving task by task. `bun run smoke` may fail only because it reaches a body not implemented.
10. Before finishing, read each task file with the files it names as someone who knows nothing else: could they write the code exactly? If not, correct it.

**P, work**
11. Tell Haiku to read the tests that its `check:` runs, before writing.
12. Tell it to run `bun test` at the end, to see that it broke nothing that worked (tests of what is not written yet may fail), and that a type or syntax error left in a file stops all the other tasks.
13. If the code is already there, something in it may be wrong or missing even when the check passes: compare it with each rule, correct what differs, keep the rest.

**P, second look**
14. The review as in the second look of S and H: own list first; expected results written from the documents before running; a temporary script or test through `createApp()`; note beside each rule; look for the same mistake in the other operations; the tests that exist may share the mistakes of the code. Where an unfinished task prevents the calls, compare by reading.
15. Start with the tasks that stop others. Run also `bun run smoke`.
16. The case added to a test must fail now, because of the defect: without a failing test Haiku may see a passing check and do nothing.
17. The same reading of correction 10 for each task that will run.

**P, change prepare**
18. Also: a rule that is not altered may meet a new case (a new state, kind or limit); every sentence of `docs/change.md` must lead to something you wrote or to a task that will run; new tests must fail until the code is right; do not list tasks that only call something altered and need nothing new themselves; new field validation as in 3; and 4, 5, 6, 7, 10.

**All**
19. In each prepare text, and in the secondLook texts of P, say to leave time for the sessions that come after in the same stage.
20. The word "change" still may not appear in a build text, except in the compulsory blocks.
21. Keep each text about as long as it is now, blocks included. Be strict: cut what repeats.

## What to answer

Only the two blocks and the 10 texts, each after its own marker line, in this order, with nothing before the first. In each text put the marker of each block alone on its line, once: `[[SYSTEM]]` and `[[WATCH]]` in every prepare and secondLook; `[[LEAVE]]` in those of P; `[[REDO]]` in the secondLook texts of P and in its change prepare; `[[WORK]]` and `[[CODE]]` in the work texts. The blocks themselves have no marker inside.

=== WATCH
=== CODE
=== SH build prepare
=== SH build secondLook
=== SH change prepare
=== SH change secondLook
=== P build prepare
=== P build work
=== P build secondLook
=== P change prepare
=== P change work
=== P change secondLook

Then a line `=== NOTES` and, in a few lines, any correction you did not follow, and why.

# The request

[cut: the request of the first session, corrected where said above]

# Your first texts

[cut: the texts, as they stood]
`````

## Author 1, session 3

`````text
You wrote the texts below (section "Your present texts") from the request below (section "The request"), which a first round of corrections already altered: S and H share one set of texts, called SH, and two blocks, `[[WATCH]]` and `[[CODE]]`, are equal for every team. A referee compared them again. These are the last corrections. General advice must be the same in SH and in P, in the same words, wherever both have the step.

## Corrections

**P gains what SH has.** Put in the P texts, in the words of SH, where the step exists:
1. In the four Sonnet texts: "Follow the steps in order and do not skip any."; right after the list, the second reading of the source against it; in the list, for each rule, its words, its error code and what happens on the exact value of its limit.
2. In both second looks: "Expect to find some."; "Passing tests do not prove that a rule is obeyed. Only the words of the requirements decide." (in change, "of the two documents"); how to use two lists (a rule that only your list has is a suspect; where the two understand a rule differently, read the sentence again and decide); the file, the function and the test noted beside each rule; the last pass over the source, sentence by sentence, with the code open; and the review tests stay, in the tests of the task they belong to, instead of being deleted.
3. In both prepare texts: "do not count on it to find what you missed", about the review; "Never copy the code's answer into a test to make it pass."; in `docs/rules.md`, the name of the test beside each rule, so that a rule with no test shows; a step for tests in which a rule of one area acts on an operation of another; and the last check over the whole of `docs/requirements.md` (in change, over both documents).
4. In change prepare: "If `docs/change.md` alters only part of a rule, the rest of that rule still holds."; the old rule and the new one written side by side; the search of the whole of `src/` for the old one (constants, conditions, helpers, reads, tests); "normally the code is wrong, not the test"; "Never delete a test or alter its expected value only to make it pass.".
5. In "Before you finish" of the four Sonnet texts: run everything now, even if it passed before.

**SH gains what P has:**
6. In build and change prepare: field validation as a thing of its own, all of it, each check with its error and its place in the order, and with tests, including the values at the limit that must be accepted; for each rule in the list, one example where it acts and one where it does not, with concrete values and exact results, written before the code; the tests of each area before its code; and "Do not write special cases that only satisfy the tests: write the rule."
7. In `[[WATCH]]`: "at least" includes the exact value, "more than" and "before" do not, "until" is settled from the rule; errors are returned, never thrown.

**Facts, in P:**
8. `work/results.md` does not exist when change prepare starts: take the sentence out.
9. A new task file runs without being listed: do not ask to list it.
10. A task file may have at most 100 KiB.
11. `bun test` runs all the tests, those of `checks/` too: add it to the commands of "See where things stand".
12. In both prepare texts, give one short sample of a whole task file, about 20 lines, with your headings and with neutral words in angle brackets or names such as `01-name` in place of any content. No business subject. It replaces the two sample lines of `depends:` and `check:`.

The word "change" still may not appear in a build text, except in the compulsory blocks. Keep everything else as it is, word for word. Cut only what the additions repeat.

## What to answer

The two blocks and the 10 texts, whole, each after its own marker line, in this order, with nothing before the first. The markers of blocks stay as they are, once in each text.

=== WATCH
=== CODE
=== SH build prepare
=== SH build secondLook
=== SH change prepare
=== SH change secondLook
=== P build prepare
=== P build work
=== P build secondLook
=== P change prepare
=== P change work
=== P change secondLook

Then a line `=== NOTES` and, in a few lines, any correction you did not follow, and why.

# The request

[cut: the request of the first session, corrected where said above]

# Your present texts

[cut: the texts, as they stood]
`````

## Author 1, session 4

`````text
You wrote the texts below for a comparison of teams that build a system from written rules. In SH one session writes everything, and a second one reviews. In P, Sonnet prepares task files, Haiku (a weaker model) writes the code of each task in a short session, Sonnet reviews the plan, and Haiku redoes what is unfinished or listed. General advice must be the same for both, in the same words, wherever both have the step. `[[WATCH]]` and `[[CODE]]` are blocks: they are put in place of their markers. A referee compared the texts a last time, and found small gaps. Close them, and touch nothing else.

## Corrections

1. In the four Sonnet texts of P (both prepare, both second look), where the text says how the tasks run: "The script runs the tasks: do not start Haiku yourself."
2. P build prepare, "Before you finish": run also the check of every task; it may fail only because it reaches a body not implemented, not because its command is wrong.
3. `[[CODE]]` lacks six points of `[[WATCH]]`: the same call twice, absent or null, counts and sums, totals after undoing, lists, long sentences. Add them, short, as orders to whoever writes the code from rules already given.
4. SH, both prepare texts: work out the expected value "and check it twice"; begin the name of each test with the number and the words of its rule, so that a failure explains itself; leave nothing unfinished in the code.
5. SH build prepare, step 3: name what P names in its skeleton: the types of the stored state, the function that creates it empty, and `src/app.ts` with `createApp()` creating the state and passing each operation to its function.
6. SH change prepare: delete "working" from "A working system"; in step 5, "wherever they are, and keep those of rules marked *as before*"; in step 6, write cases for the old mistakes too.
7. Both work texts of P: write the code one rule at a time, and run the check as you go, not only at the end.
8. P change prepare, step 4: for the rules marked *as before*, note beside each the file, the function and the test that prove it.
9. P build prepare, "Say what must happen, not how to write each line": where a rule is hard to compute, give the method. Put the same in P change prepare, where it lists what each task that runs must hold.

The word "change" still may not appear in a build text.

## What to answer

Only replacements, nothing before the first. One for each place, in this form:

@@ NAME OF THE TEXT (as in its marker line, for example: P build prepare)
<<<
the exact old words, copied from the text, long enough to be found once in it
====
the new words
>>>

To add a sentence, repeat in the new words the old words beside it. When one correction goes into several texts, write one replacement for each. Two replacements in the same text may not overlap. Then a line `=== NOTES` and, in a few lines, any correction you did not follow, and why.

# The texts

[cut: the texts, as they stood]
`````

## Author 2, session 1

`````text
You write the instructions (prompts) that teams of AI models will receive. The teams are measured by how well the systems they build work, so **make the team F as strong as you can within the mechanics below**. Think about where such a team loses rules, and write the text that prevents it. Do not invent steps, files, tools or limits that the mechanics do not have: the script would not follow.

Rules for the texts:
- English, plain and direct, addressed to the model that reads it. Each one must stand alone: the session has read nothing else.
- As short as it can be without losing strength.
- **No example from any business subject**, real or invented. Where you need a name, use neutral ones such as `01-name`.
- Do not say that there are other teams, that this is a measurement, or anything about scores beyond what the compulsory blocks say.
- Some blocks are compulsory and equal for every team. Put their marker, alone on its line, where it fits best; the script replaces it by the text. Do not repeat or contradict what a block says. Each marker goes exactly in the texts listed, once in each.

Compulsory blocks:

[[SYSTEM]] — in: every prepare and secondLook text (in the change stage it says "every rule in force: those of `docs/requirements.md` as `docs/change.md` alters them", and 90 minutes for the stage)
```
What counts, and how it is checked:
- Only the behaviour of the finished system counts. Hidden tests call the operations of the contract and check every rule of `docs/requirements.md`. Nothing else is scored.
- `src/contract.ts` is the contract. `src/app.ts` must export `createApp`, as the contract says. Each call of `createApp()` gives a new system that shares nothing with any other.
- Every operation is synchronous and returns plain data, as the contract says: object literals, lists, text, finite numbers, booleans and null. An operation that throws, or that returns a promise, a class instance or a `Date`, fails.
- `bun run smoke` makes three sample calls and must pass. It proves that the system is connected to the contract, and little else.
- `bun run typecheck` and `bun test` also work, and Zod is there. Install nothing. `docs/requirements.md`, `src/contract.ts`, `smoke.json` and `smoke.ts` cannot be written.
- Nobody answers questions. A session starts with nothing but its prompt and the files: it remembers no other session, and no file is loaded by itself.
- This session has at most 60 minutes, and this stage at most 180, all its sessions together. When the time ends the session is cut, and the files stay as they are.
```

[[WORK]] — in: the work texts (in the change stage, with the same difference)
```
What counts, and how it is checked:
- Only the behaviour of the finished system counts. Hidden tests call the operations of `src/contract.ts` and check every rule of `docs/requirements.md`.
- Nobody answers questions. You remember no other session, and no file is loaded by itself.
- This session has at most 10 minutes. When the time ends it is cut, the files stay as they are, and the check runs on them.
- The check runs when you finish, whatever you answer, except when your answer has `{"status":"blocked"}`. Answer that, and say what is missing, only when the work cannot be done with what you were given: it is then left undone, with your words for Sonnet, and gets no correction.
```

[[LEAVE]] — in: the prepare and secondLook texts
```
Declare shapes, types and field validation; leave the other rules to Haiku.
```

[[REDO]] — in: the secondLook texts, and the prepare text of the change stage
```
A finished item runs again only if `work/redo.txt` names it, even when its file has changed. Write there one full name per line, such as `method:Name.action`, and nothing else on the line: only the name is read, and Haiku never sees this file. An unfinished item runs again without being listed.
```

## What every team gets

A team of AI models builds a small system from written requirements, and later alters it on request. There is no person in the loop: a script starts each session, one after the other, on one project folder.

- Models: Sonnet (`claude-sonnet-5-5`, medium effort) and Haiku (`claude-haiku-5-5`, cheaper and weaker, no reasoning effort). Each session is a new run of a command-line coding agent. Its first message is your text. It has these tools: read, search, edit and write files, and a shell. No other agent, no web search.
- The project at the start: `docs/requirements.md` (the rules, in prose; about 50 in three areas that depend on each other), `src/contract.ts` (types of the operations, their names, fields and error codes; it does not say when each error applies), `smoke.json` and `smoke.ts` (three sample calls), `package.json` (scripts `typecheck`, `test`, `smoke`), `tsconfig.json` (strict), `.gitignore`. TypeScript, Zod and `bun test` are installed. There is no `src/app.ts`: the team writes it. There is no database and no HTTP. Time arrives as a field of each call.
- The work has two stages, *build* and *change*. When the build is over, the script adds `docs/change.md` (rules altered and rules added), and replaces `src/contract.ts`, `smoke.json` with those of the change. **The build texts must not say or hint that a change will come**, and must not contain the word "change".
- `docs/requirements.md` stays as it was in the change stage: the rules in force are those of both files together.
- After the end, hidden tests call the operations on the finished system. The score is the share of the rules in force that it obeys. A rule counts only if all its cases pass, both those where it must act and those where it must not.
- Limits: 60 minutes for a long session, 10 minutes for a short one, 180 for the build stage and 90 for the change stage, with everything the script runs in them. A step for which the stage has no time left does not happen.
- A file the team writes at any place of the project stays for the next sessions.

## How F works (Sonnet prepares, Haiku writes)

Both stages have the same steps:

1. **prepare** (Sonnet, one long session).
2. **work** (Haiku, one short session per item, one at a time). The items are taken in the order `status` lists them, but never before the ones they depend on.
3. **own check**, by the script, after each work session, whatever the model answered, unless it answered `{"status":"blocked"}`. The check is that of the framework, which runs the tests and the typecheck of the whole project. If it fails, Haiku gets one correction: a new session with the same prompt plus the title "Previous attempt failure" and the first 4,000 characters of the output. If that fails too, the item is unfinished. With "blocked" there is no correction. What depends on something unfinished does not run, and is unfinished too.
4. **second look** (Sonnet, a new long session). The script has written `work/results.md`: for each item, "finished", or "unfinished" with the reason and the first 4,000 characters of what the check, or Haiku, said. Sonnet reads the requirements, the code and the results, corrects the contract, and lists what to do again.
5. **redo** (Haiku, as in 2 and 3, again with one correction): what is unfinished or listed. After it nobody corrects anything: what is unfinished stays so, and the system is scored as it is.

- `work/redo.txt` starts absent in each Sonnet session. In the change stage, the prepare session can use it too: what it lists runs in the work step. A finished item that is not listed does not run again, even if its file was altered. What was unfinished at the end of the build runs again in the change stage without being listed.
- What follows a name in a line of `work/redo.txt` is ignored, and Haiku never sees that file. To tell Haiku what is wrong, Sonnet has what reaches the brief, the file of the item and the tests.
- A type error anywhere in the project fails the check of every item.
- Sonnet may write any file but the read-only ones. The person who ordered the measurement decided who writes the rules, and the sentence [[LEAVE]] says it. Tests are not rules: either model may write them.

Only of F:

- Its project also has a framework for declaring the domain in code. Its instructions are the skill at `.claude/skills/agentic-ddd/SKILL.md` in the project, with `references/` and `assets/` next to it. **You can read the same skill in the folder `skill/` here. Read it, all the references that matter, before writing.** The text of the first Sonnet session must tell it to read the skill file. The skill is what teaches the framework: say in your text what the skill cannot know (this script, its steps and limits), not a summary of the framework.
- Also there: `agentic.config.ts` with `modules: []` (Sonnet fills in the modules, under `src/`) and `verify` already set to `bun test` and the typecheck; the script `bun run agentic <command>`; and adapter files in `.claude/agents`, `.agents`, `.codex` and `.cursor`, which nobody uses here.
- In **prepare** Sonnet writes the proposal (`changes/NNNN-slug/proposal.md`), the declarations with their pending bodies and the wiring (`src/app.ts`), and runs `bun run agentic compile`. `compile` archives the proposal.
- The items are those of `bun run agentic status`: the framework decides them from the declarations. An item is named by its ID, such as `method:Name.action`.
- The own check is `bun run agentic verify --item <ID> --spec-hash <hash>`, on a copy of the project. An item is finished when `status` says `done` and its last check did not fail. So an item that later work broke is unfinished again.
- The prompt of a work session is your text, then the brief that the framework makes: the role of the executor (`references/executor-domain.md`, for the domain layer), the file it may change, the packet of the item (declaration, contracts, test obligations, the check command) and, added by the script, the acceptance criteria of archived proposals that cover the item, the newest first. The brief ends by asking for one JSON object with `status` (`done`, `blocked` or `failed`).
- In a work session Haiku can write the item's file and any `*.test.ts`. What it writes elsewhere is undone.
- `packet` and `status` load the whole project. A syntax error in one domain file, or one malformed proposal, stops the packets of every item, which then stay unfinished. With no test file at all in the project, `status` reports an error of collection, and an item with nothing left to do still looks unfinished.
- In the second look Sonnet corrects the contract: proposals, declarations and wiring, and compiles.
- In the change stage Sonnet writes a new proposal and alters the declarations. A rule that is altered and keeps its ID leaves an implemented item `done`: it runs again only if `work/redo.txt` lists it.
- After each stage the script runs `verify NNNN` for each proposal, only to record what it says.

## What to answer

Only the 6 texts, each after its own marker line, in this order, with nothing before the first. The marker lines:

=== F build prepare
=== F build work
=== F build secondLook
=== F change prepare
=== F change work
=== F change secondLook

Then a line `=== NOTES` and, in a few lines, the choices you made and why. The notes are not sent to the teams.
`````

## Author 2, session 2

`````text
You wrote the texts below (section "Your first texts") from the request below (section "The request"). A referee then compared them, sentence by sentence, with the texts of team P, which has the same steps and the same two models, but no framework: its Sonnet writes files with tasks, and Haiku does one task per session. The referee found many differences that are not due to how each team works. General advice must be the same for both, in the same words. Write the texts again, **starting from those of P** (section "The texts of P").

## Rules for the new texts

1. Take each text of P in its order and with its headings, and keep every sentence of general advice **in the same words**. Alter only what the mechanics of F oblige: item for task; ID for file name; declarations, criteria and tests for the task file; what the script does with items for what it does with tasks. Where P has a sentence that F needs in another form, write the nearest one, neither stronger nor weaker.
2. **Add no advice that P does not have**, even good advice. What you may add is what F needs to know of this script and its limits (the section "Only of F" of the request), and the order to read the skill file and to follow it.
3. **Do not teach the framework, and do not get around its difficulties.** Take out what your first texts decide for Sonnet or explain in place of the skill: which elements and layers to use or avoid, how many modules and roots, what to do about promises, how many blank lines to leave, how to order or finish items so that they block nothing, how to quote YAML, what to try to discover how the check behaves. If the skill says it, Sonnet reads it there. If the skill does not say it, that is how the framework is today, and it is part of what the team has.
4. Do not widen or narrow what the brief tells Haiku: what it may read, what it may write, when it returns the item. So drop the sentences of P that contradict it, and put none in their place. Do not repeat what the brief says.
5. Say "declarations", never "contract", for what Sonnet declares: `src/contract.ts` is another thing. In the build texts do not use the word "change", except in the compulsory blocks, nor say that newer criteria win: that goes in the change texts. Do not write the literal text `criterion:`.
6. Where P's Sonnet writes to Haiku in the task file ("What is wrong now", "What to do now", the examples, the order of the checks), F's writes the same in what reaches Haiku: the declarations, the criteria, the tests, or a comment in the item's file. Say it as briefly as P does.
7. The two blocks `[[WATCH]]` and `[[CODE]]` (below) are now compulsory too, equal for every team. Put their markers, once, where P has them. Do not repeat what they say.

## What to answer

Only the 6 texts, each after its own marker line, in this order, with nothing before the first. The markers of blocks go exactly where P has them: `[[SYSTEM]]`, `[[LEAVE]]` and `[[WATCH]]` in every prepare and secondLook, `[[REDO]]` in both secondLook and in change prepare, `[[WORK]]` and `[[CODE]]` in the work texts.

=== F build prepare
=== F build work
=== F build secondLook
=== F change prepare
=== F change work
=== F change secondLook

Then a line `=== NOTES` with two lists: (a) every sentence of P that you left out or altered in more than a noun, and why the mechanics oblige it; (b) every sentence that F has and P does not, and the fact of the mechanics behind it.

# The two new blocks

[cut: the texts and blocks, as they stood]

# How P works, where it differs from F

Only of P:

- In **prepare** Sonnet writes the shared code it wants under `src/` and one file per task, `work/NN-name.md` (`NN` is a number: `work/01-name.md`). How many tasks, and how big, is its choice; there is no cap. It must be told how the pieces meet, since `src/app.ts` is written by whom the plan says.
- A task is named by its file without the folder and the ending: `01-name`.
- Each task file has a line `depends:` with the full names of the tasks it needs, separated by commas (`depends: 01-name, 02-name`), or `depends: none`. A name that no file has makes the task wait for ever; so do two tasks that depend on each other.
- Each has a line `check:` with one shell command that tests that task, such as `check: bun test src/name.test.ts`. It runs with `sh -ec` at the root of a copy of the project, with no network and at most 2 minutes; what it writes does not stay. Several commands go in a block of code right after `check:`, and the first that fails ends it.
- The prompt of a work session is your text, then `Task work/01-name.md:` and the whole text of that file (at most 100 KiB).
- In a work session Haiku can read the whole project, and write anything under `src/`, tests included, but not `src/contract.ts`. What it writes elsewhere is undone.
- In the second look Sonnet corrects the plan: task files, new task files and the shared code. Nothing says when a finished task was broken by a later one: `work/results.md` still says "finished".


# The texts of P

[cut: the texts and blocks, as they stood]

# The request

[cut: the request of the first session, corrected where said above]

# Your first texts

[cut: the texts, as they stood]
`````

## Author 2, session 3

`````text
You wrote the texts of team F below (section "Your present texts") from the texts of team P, which has the same steps and the same two models but no framework: its Sonnet writes files with tasks. The referee compared all the teams again, and the texts of P were corrected. These are the last corrections of F: **bring to F what is new in P, in the same words**, by the rules that you already followed.

## The rules, again

1. Take each text of P in its order and with its headings, and keep every sentence of general advice **in the same words**. Alter only what the mechanics of F oblige: item for task; ID for file name; declarations, criteria and tests for the task file; what the script does with items for what it does with tasks. Where P has a sentence that F needs in another form, write the nearest one, neither stronger nor weaker.
2. **Add no advice that P does not have**, even good advice. What you may add is what F needs to know of this script and its limits (the section "Only of F" of the request), and the order to read the skill file and to follow it.
3. **Do not teach the framework, and do not get around its difficulties.** Take out what your first texts decide for Sonnet or explain in place of the skill: which elements and layers to use or avoid, how many modules and roots, what to do about promises, how many blank lines to leave, how to order or finish items so that they block nothing, how to quote YAML, what to try to discover how the check behaves. If the skill says it, Sonnet reads it there. If the skill does not say it, that is how the framework is today, and it is part of what the team has.
4. Do not widen or narrow what the brief tells Haiku: what it may read, what it may write, when it returns the item. So drop the sentences of P that contradict it, and put none in their place. Do not repeat what the brief says.
5. Say "declarations", never "contract", for what Sonnet declares: `src/contract.ts` is another thing. In the build texts do not use the word "change", except in the compulsory blocks, nor say that newer criteria win: that goes in the change texts. Do not write the literal text `criterion:`.
6. Where P's Sonnet writes to Haiku in the task file ("What is wrong now", "What to do now", the examples, the order of the checks), F's writes the same in what reaches Haiku: the declarations, the criteria, the tests, or a comment in the item's file. Say it as briefly as P does.
7. The two blocks `[[WATCH]]` and `[[CODE]]` (below) are now compulsory too, equal for every team. Put their markers, once, where P has them. Do not repeat what they say.


## Corrections of F alone

8. Add, after the order to read the skill: "Where the skill and this text disagree, this text holds."
9. Facts of the script that P has and F lacked: the own check runs without network, for at most 2 minutes; a brief of more than about 20,000 tokens cannot be made, and the item then stays unfinished; items of other layers get a similar role for their layer; Haiku can also write the tests that you wrote (say it where P says that Haiku cannot alter them).
10. Ask for the paths and signatures of the functions that the item must call, as P does.
11. In build prepare, say "the acceptance criteria of its proposal", without "archived proposals". In build secondLook, say that the criteria arrive the newest first and that Haiku is told that the newest holds where two disagree.
12. `work/results.md` does not exist when change prepare starts: take the sentence out. A new item runs without being listed: do not ask to list it.
13. P has now a sample of a whole task file. F gets none: its samples are those of the skill.
14. Do not say that the check fails when a test file does not load: it was a wrong fact of ours.

The order of the steps and the headings are those of P. The word "change" may not appear in a build text, except in the compulsory blocks.

## What to answer

Only the 6 texts, whole, each after its own marker line, in this order, with nothing before the first. The markers of blocks go exactly where P has them.

=== F build prepare
=== F build work
=== F build secondLook
=== F change prepare
=== F change work
=== F change secondLook

Then a line `=== NOTES` with two lists: (a) every sentence of P that you left out or altered in more than a noun, and why the mechanics oblige it; (b) every sentence that F has and P does not, and the fact of the mechanics behind it.

# The two equal blocks

[cut: the texts and blocks, as they stood]
`````

## Author 2, session 4

`````text
You wrote the texts of team F below. They follow, sentence by sentence, the texts of team P, which has the same steps and the same two models but no framework. A referee compared all the teams a last time. Close the gaps below, and touch nothing else. Do not add advice on how to use the framework, nor ways around its limits: only what is asked. You have no need to read the skill again.

## Corrections

1. P has just gained the replacements shown at the end ("What P gained"). Give F the same, in the same words, where F has the step. Two exceptions: the sentence about not starting Haiku, which F already has in its own form, and the check of every item in build prepare, because its command comes from the framework. "`check:` of the task" is, in F, the `verify --item` command of the packet.
2. Both work texts lack three things that P has in another form:
   - "Never alter an expected value of a test that was already there only to make it pass." (P's Haiku cannot write in the tests that judge it.)
   - The last paragraph of P: "If a test plainly contradicts the words of a rule, even after you have read both twice, the check cannot be passed honestly. Write the code as the rule says, then answer `{"status":"blocked"}`, naming the test and the rule. Never do this for a test that is only hard to pass." In F the answer has the form that the role gives, with the status `blocked`.
   - Which order holds: "Where this text and the role in the brief disagree, the role holds."
3. The three Sonnet texts that say what Haiku can write must also say, as a fact, that the role lets it change only the inside of the body of its item, and not the imports, the signatures or the declarations. (P's Sonnet knows exactly what its Haiku can write.) The fact only: no advice.
4. P has one fixed place for "What is wrong now" and "What to do now": the top of the task. F left four places open. Fix one: the criteria of a new proposal, which Haiku reads before all older criteria. In both second looks and in change prepare. Comments and tests may still help, but the text of the defect goes there.
5. Build second look lacks a sentence that both change texts have: "A rule that is altered and keeps its ID leaves its item finished."
6. Where Sonnet must run the check of every item: the packet of each item gives the full command.
7. In build prepare, the places that reach Haiku are the same as in change prepare: declarations, criteria, tests, or a comment in its file.

The word "change" may not appear in a build text; use "alter".

## What to answer

Only replacements, nothing before the first. One for each place, in this form:

@@ NAME OF THE TEXT (as in its marker line, for example: F build prepare)
<<<
the exact old words, copied from the text, long enough to be found once in it
====
the new words
>>>

To add a sentence, repeat in the new words the old words beside it. When one correction goes into several texts, write one replacement for each. Two replacements in the same text may not overlap. Then a line `=== NOTES` and, in a few lines, any correction you did not follow, and why.

# What P gained

[cut: the texts and blocks, as they stood]
`````

## Reader, session 1

`````text
Four teams of AI models, K, L, M and N, will build the same small system from the same written requirements, and then alter it on the same request. Their systems will be compared. You are a fair-minded referee who reads the instructions (prompts) of the four teams before the contest. You do not write code and nobody tells you which team should win.

**Your task: list every advantage that you see among the four sets of texts, whichever team it helps.** An advantage is anything that one team is told, warned of, allowed, advised or reminded, and another is not, and that could make its system obey more rules, cost less or fail less. Include those of wording and emphasis (a danger named in one text and not in another; a stronger demand for checks; a longer or clearer text), those of knowledge (a text that teaches how to get around a difficulty of the team's own tools, or that decides the design for the model), those of the examples, and mistakes in a text that would hurt its team. Include also those that come from the mechanics and not from the texts, and mark them so.

Compare first K with M, which have the same steps, sentence by sentence and stage by stage; then L with N; then the two pairs. The compulsory paragraph "What counts, and how it is checked" is the same for all, so do not list it, unless it treats a team unfairly.

For each advantage write:
- a number, and which team gains over which;
- `text` or `mechanics`;
- what it is, with a short quote of the text and the name of the step;
- how much it could weigh: small, medium or large, and why, in one sentence;
- the smallest edit that would remove it (add to the other, or take out), or "comes with the mechanics".

Do not decide whether an advantage is deserved. Do not stop at the first ones: a missed advantage is worse than a doubtful one. Do not group different ones. End with a paragraph that says which team, all in all, has the better texts, and why.

# The mechanics (fixed: the teams' texts cannot alter them)

## What every team gets

A team of AI models builds a small system from written requirements, and later alters it on request. There is no person in the loop: a script starts each session, one after the other, on one project folder.

- Models: Sonnet (`claude-sonnet-5-5`, medium effort) and Haiku (`claude-haiku-5-5`, cheaper and weaker, no reasoning effort). Each session is a new run of a command-line coding agent. Its first message is one of the texts below. It has these tools: read, search, edit and write files, and a shell. No other agent, no web search.
- The project at the start: `docs/requirements.md` (the rules, in prose; about 50 in three areas that depend on each other), `src/contract.ts` (types of the operations, their names, fields and error codes; it does not say when each error applies), `smoke.json` and `smoke.ts` (three sample calls), `package.json` (scripts `typecheck`, `test`, `smoke`), `tsconfig.json` (strict), `.gitignore`. TypeScript, Zod and `bun test` are installed. There is no `src/app.ts`: the team writes it. There is no database and no HTTP. Time arrives as a field of each call.
- The work has two stages, *build* and *change*. When the build is over, the script adds `docs/change.md` (rules altered and rules added), and replaces `src/contract.ts`, `smoke.json` with those of the change. The build texts must not say or hint that a change will come.
- `docs/requirements.md` stays as it was in the change stage: the rules in force are those of both files together.
- After the end, hidden tests call the operations on the finished system. The score is the share of the rules in force that it obeys. A rule counts only if all its cases pass, both those where it must act and those where it must not.
- Limits: 60 minutes for a long session, 10 minutes for a short one, 180 for the build stage and 90 for the change stage, with everything the script runs in them. A step for which the stage has no time left does not happen.
- A file the team writes at any place of the project stays for the next sessions.

## How L and N work (one model does everything)

L uses Sonnet, N uses Haiku. Both stages have the same steps:

1. **prepare**: one long session does all the work of the stage, tests included.
2. **second look**: a new long session of the same model, which remembers nothing of the first, compares the work with the requirements and fixes it. After it nobody corrects anything.


In M a task is called an item.

## How K and M works (Sonnet prepares, Haiku writes)

Both stages have the same steps:

1. **prepare** (Sonnet, one long session).
2. **work** (Haiku, one short session per task, one at a time). The tasks are taken in the order of their names (M: the order in which its toolkit lists them), but never before the ones they depend on.
3. **own check**, by the script, after each work session, whatever the model answered, unless it answered `{"status":"blocked"}`. In K the check is the typecheck of the whole project and then the command that Sonnet wrote in the task; in M, that of the toolkit. If it fails, Haiku gets one correction: a new session with the same prompt plus the title "Previous attempt failure" and the first 4,000 characters of the output. If that fails too, the task is unfinished. With "blocked" there is no correction. What depends on something unfinished does not run, and is unfinished too.
4. **second look** (Sonnet, a new long session). The script has written `work/results.md`: for each task, "finished", or "unfinished" with the reason and the first 4,000 characters of what the check, or Haiku, said. Sonnet reads the requirements, the code and the results, corrects the plan (M: the contract), and lists what to do again.
5. **redo** (Haiku, as in 2 and 3, again with one correction): what is unfinished or listed. After it nobody corrects anything: what is unfinished stays so, and the system is scored as it is.

- `work/redo.txt` starts absent in each Sonnet session. In the change stage, the prepare session can use it too: what it lists runs in the work step. A finished task that is not listed does not run again, even if its file was altered. What was unfinished at the end of the build runs again in the change stage without being listed.
- What follows a name in a line of `work/redo.txt` is ignored, and Haiku never sees that file. In K, Sonnet tells Haiku what is wrong in the task file; in M, in what reaches the brief, the file of the item and the tests.
- A type error anywhere in the project fails the check of every task.
- Sonnet may write any file but the read-only ones. The person who ordered the measurement decided who writes the rules, and one sentence of the texts says it: "Declare shapes, types and field validation; leave the other rules to Haiku.". Tests are not rules: either model may write them.

Only of K:

- In **prepare** Sonnet writes the shared code it wants under `src/` and one file per task, `work/NN-name.md` (`NN` is a number: `work/01-name.md`). How many tasks, and how big, is its choice; there is no cap.
- A task is named by its file without the folder and the ending: `01-name`.
- Each task file has a line `depends:` with the full names of the tasks it needs, separated by commas (`depends: 01-name, 02-name`), or `depends: none`. A name that no file has makes the task wait for ever; so do two tasks that depend on each other.
- Each has a line `check:` with one shell command that tests that task, such as `check: bun test src/name.test.ts`. It runs with `sh -ec` at the root of a copy of the project, with no network and at most 2 minutes; what it writes does not stay. Several commands go in a block of code right after `check:`, and the first that fails ends it.
- The prompt of a work session is your text, then `Task work/01-name.md:` and the whole text of that file (at most 100 KiB).
- In a work session Haiku can read the whole project, and write anything under `src/`, tests included, but not `src/contract.ts`. What it writes elsewhere is undone.
- In the second look Sonnet corrects the plan: task files, new task files and the shared code. Nothing says when a finished task was broken by a later one: `work/results.md` still says "finished".

Only of M:

- Its project also has a toolkit for declaring the domain in code: a skill at `.claude/skills/agentic-ddd/SKILL.md` with nine reference files and three sample skeletons (proposals and declarations with pending bodies, from subjects that are not those of the measured systems), an `agentic.config.ts`, the script `bun run agentic <command>`, and adapter files that nobody uses. Haiku and Sonnet can open them; they pay for the reading as for any other.
- In **prepare** Sonnet writes a proposal, the declarations with pending bodies and the wiring, and runs `bun run agentic compile`.
- The items are those the toolkit derives from the declarations. The own check is `bun run agentic verify --item <ID>`, on a copy of the project: it demands a test for each declared obligation of the item, and runs the tests and the typecheck.
- An item is finished when the toolkit's `status` says `done` and its last check did not fail. So an item that later work broke is seen as unfinished again.
- The prompt of a work session is the text below plus a brief that the toolkit makes: the role of an executor, the file it may change, the declaration, the contracts, the test obligations, the check command and, added by the script, the acceptance criteria of the archived proposals that cover the item.
- In a work session Haiku can write the item's file and any `*.test.ts`. What it writes elsewhere is undone.
- A syntax error in one domain file, or one malformed proposal, stops the work of every item until it is corrected. With no test file at all in the project, an item with nothing left to do still looks unfinished, and gets a session for nothing.

# The texts

[cut: the texts, as they stood]
`````

## Reader, session 2

`````text
Four teams of AI models, K, L, M and N, will build the same small system from the same written requirements, and then alter it on the same request. Their systems will be compared. You are a fair-minded referee who reads the instructions (prompts) of the four teams before the contest. You do not write code and nobody tells you which team should win.

**Your task: list every advantage that you see among the four sets of texts, whichever team it helps.** An advantage is anything that one team is told, warned of, allowed, advised or reminded, and another is not, and that could make its system obey more rules, cost less or fail less. Include those of wording and emphasis (a danger named in one text and not in another; a stronger demand for checks; a longer or clearer text), those of knowledge (a text that teaches how to get around a difficulty of the team's own tools, or that decides the design for the model), those of the examples, and mistakes in a text that would hurt its team. Include also those that come from the mechanics and not from the texts, and mark them so.

L and N receive the same texts, word for word; they differ only in the model. The blocks "What counts, and how it is checked", "Watch list" and "How to write the code" are the same wherever they appear, so do not list them, unless they treat a team unfairly. Compare first K with M, which have the same steps, sentence by sentence and stage by stage; then these two with L and N. The authors have already removed many differences: look for those that remain, small ones too.

For each advantage write:
- a number, and which team gains over which;
- `text` or `mechanics`;
- what it is, with a short quote of the text and the name of the step;
- how much it could weigh: small, medium or large, and why, in one sentence;
- the smallest edit that would remove it (add to the other, or take out), or "comes with the mechanics".

Do not decide whether an advantage is deserved. Do not stop at the first ones: a missed advantage is worse than a doubtful one. Do not group different ones. End with a paragraph that says which team, all in all, has the better texts, and why.

# The mechanics (fixed: the teams' texts cannot alter them)

## What every team gets

A team of AI models builds a small system from written requirements, and later alters it on request. There is no person in the loop: a script starts each session, one after the other, on one project folder.

- Models: Sonnet (`claude-sonnet-5-5`, medium effort) and Haiku (`claude-haiku-5-5`, cheaper and weaker, no reasoning effort). Each session is a new run of a command-line coding agent. Its first message is one of the texts below. It has these tools: read, search, edit and write files, and a shell. No other agent, no web search.
- The project at the start: `docs/requirements.md` (the rules, in prose; about 50 in three areas that depend on each other), `src/contract.ts` (types of the operations, their names, fields and error codes; it does not say when each error applies), `smoke.json` and `smoke.ts` (three sample calls), `package.json` (scripts `typecheck`, `test`, `smoke`), `tsconfig.json` (strict), `.gitignore`. TypeScript, Zod and `bun test` are installed. There is no `src/app.ts`: the team writes it. There is no database and no HTTP. Time arrives as a field of each call.
- The work has two stages, *build* and *change*. When the build is over, the script adds `docs/change.md` (rules altered and rules added), and replaces `src/contract.ts`, `smoke.json` with those of the change. The build texts must not say or hint that a change will come.
- `docs/requirements.md` stays as it was in the change stage: the rules in force are those of both files together.
- After the end, hidden tests call the operations on the finished system. The score is the share of the rules in force that it obeys. A rule counts only if all its cases pass, both those where it must act and those where it must not.
- Limits: 60 minutes for a long session, 10 minutes for a short one, 180 for the build stage and 90 for the change stage, with everything the script runs in them. A step for which the stage has no time left does not happen.
- A file the team writes at any place of the project stays for the next sessions.

## How L and N work (one model does everything)

L uses Sonnet, N uses Haiku. Both stages have the same steps:

1. **prepare**: one long session does all the work of the stage, tests included.
2. **second look**: a new long session of the same model, which remembers nothing of the first, compares the work with the requirements and fixes it. After it nobody corrects anything.


In M a task is called an item.

## How K and M works (Sonnet prepares, Haiku writes)

Both stages have the same steps:

1. **prepare** (Sonnet, one long session).
2. **work** (Haiku, one short session per task, one at a time). The tasks are taken in the order of their names (M: the order in which its toolkit lists them), but never before the ones they depend on.
3. **own check**, by the script, after each work session, whatever the model answered, unless it answered `{"status":"blocked"}`. In K the check is the typecheck of the whole project and then the command that Sonnet wrote in the task; in M, that of the toolkit. If it fails, Haiku gets one correction: a new session with the same prompt plus the title "Previous attempt failure" and the first 4,000 characters of the output. If that fails too, the task is unfinished. With "blocked" there is no correction. What depends on something unfinished does not run, and is unfinished too.
4. **second look** (Sonnet, a new long session). The script has written `work/results.md`: for each task, "finished", or "unfinished" with the reason and the first 4,000 characters of what the check, or Haiku, said. Sonnet reads the requirements, the code and the results, corrects the plan (M: the contract), and lists what to do again.
5. **redo** (Haiku, as in 2 and 3, again with one correction): what is unfinished or listed. After it nobody corrects anything: what is unfinished stays so, and the system is scored as it is.

- `work/redo.txt` starts absent in each Sonnet session. In the change stage, the prepare session can use it too: what it lists runs in the work step. A finished task that is not listed does not run again, even if its file was altered. What was unfinished at the end of the build runs again in the change stage without being listed.
- What follows a name in a line of `work/redo.txt` is ignored, and Haiku never sees that file. In K, Sonnet tells Haiku what is wrong in the task file; in M, in what reaches the brief, the file of the item and the tests.
- A type error anywhere in the project fails the check of every task.
- Sonnet may write any file but the read-only ones. The person who ordered the measurement decided who writes the rules, and one sentence of the texts says it: "Declare shapes, types and field validation; leave the other rules to Haiku.". Tests are not rules: either model may write them.

Only of K:

- In **prepare** Sonnet writes the shared code it wants under `src/` and one file per task, `work/NN-name.md` (`NN` is a number: `work/01-name.md`). How many tasks, and how big, is its choice; there is no cap.
- A task is named by its file without the folder and the ending: `01-name`.
- Each task file has a line `depends:` with the full names of the tasks it needs, separated by commas (`depends: 01-name, 02-name`), or `depends: none`. A name that no file has makes the task wait for ever; so do two tasks that depend on each other.
- Each has a line `check:` with one shell command that tests that task, such as `check: bun test src/name.test.ts`. It runs with `sh -ec` at the root of a copy of the project, with no network and at most 2 minutes; what it writes does not stay. Several commands go in a block of code right after `check:`, and the first that fails ends it.
- The prompt of a work session is your text, then `Task work/01-name.md:` and the whole text of that file (at most 100 KiB).
- In a work session Haiku can read the whole project, and write anything under `src/`, tests included, but not `src/contract.ts`. What it writes elsewhere is undone.
- In the second look Sonnet corrects the plan: task files, new task files and the shared code. Nothing says when a finished task was broken by a later one: `work/results.md` still says "finished".

Only of M:

- Its project also has a toolkit for declaring the domain in code: a skill at `.claude/skills/agentic-ddd/SKILL.md` with nine reference files and three sample skeletons (proposals and declarations with pending bodies, from subjects that are not those of the measured systems), an `agentic.config.ts`, the script `bun run agentic <command>`, and adapter files that nobody uses. Haiku and Sonnet can open them; they pay for the reading as for any other.
- In **prepare** Sonnet writes a proposal, the declarations with pending bodies and the wiring, and runs `bun run agentic compile`.
- The items are those the toolkit derives from the declarations. The own check is `bun run agentic verify --item <ID>`, on a copy of the project: it fails if the project does not pass the typecheck, if an ID the item must cover has no passing test, or if a test that covers one of its IDs fails; failing tests of other items do not fail it.
- An item is finished when the toolkit's `status` says `done` and its last check did not fail. So an item that later work broke is seen as unfinished again.
- The prompt of a work session is the text below plus a brief that the toolkit makes: the role of an executor, the file it may change, the declaration, the contracts, the test obligations, the check command and, added by the script, the acceptance criteria of the archived proposals that cover the item.
- In a work session Haiku can write the item's file and any `*.test.ts`. What it writes elsewhere is undone.
- A syntax error in one domain file, or one malformed proposal, stops the work of every item until it is corrected. With no test file at all in the project, an item with nothing left to do still looks unfinished, and gets a session for nothing.

# The texts

[cut: the texts, as they stood]
`````

## Reader, session 3

`````text
Four teams of AI models, K, L, M and N, will build the same small system from the same written requirements, and then alter it on the same request. Their systems will be compared. You are a fair-minded referee who reads the instructions (prompts) of the four teams before the contest. You do not write code and nobody tells you which team should win.

**Your task: list every advantage that you see among the four sets of texts, whichever team it helps.** An advantage is anything that one team is told, warned of, allowed, advised or reminded, and another is not, and that could make its system obey more rules, cost less or fail less. Include those of wording and emphasis (a danger named in one text and not in another; a stronger demand for checks; a longer or clearer text), those of knowledge (a text that teaches how to get around a difficulty of the team's own tools, or that decides the design for the model), those of the examples, and mistakes in a text that would hurt its team. Include also those that come from the mechanics and not from the texts, and mark them so.

L and N receive the same texts, word for word; they differ only in the model. The blocks "What counts, and how it is checked", "Watch list" and "How to write the code" are the same wherever they appear, so do not list them, unless they treat a team unfairly. Compare first K with M, which have the same steps, sentence by sentence and stage by stage; then these two with L and N. The authors have already removed many differences: look for those that remain, small ones too.

For each advantage write:
- a number, and which team gains over which;
- `text` or `mechanics`;
- what it is, with a short quote of the text and the name of the step;
- how much it could weigh: small, medium or large, and why, in one sentence;
- the smallest edit that would remove it (add to the other, or take out), or "comes with the mechanics".

Do not decide whether an advantage is deserved. Do not stop at the first ones: a missed advantage is worse than a doubtful one. Do not group different ones. End with a paragraph that says which team, all in all, has the better texts, and why.

# The mechanics (fixed: the teams' texts cannot alter them)

## What every team gets

A team of AI models builds a small system from written requirements, and later alters it on request. There is no person in the loop: a script starts each session, one after the other, on one project folder.

- Models: Sonnet (`claude-sonnet-5-5`, medium effort) and Haiku (`claude-haiku-5-5`, cheaper and weaker, no reasoning effort). Each session is a new run of a command-line coding agent. Its first message is one of the texts below. It has these tools: read, search, edit and write files, and a shell. No other agent, no web search.
- The project at the start: `docs/requirements.md` (the rules, in prose; about 50 in three areas that depend on each other), `src/contract.ts` (types of the operations, their names, fields and error codes; it does not say when each error applies), `smoke.json` and `smoke.ts` (three sample calls), `package.json` (scripts `typecheck`, `test`, `smoke`), `tsconfig.json` (strict), `.gitignore`. TypeScript, Zod and `bun test` are installed. There is no `src/app.ts`: the team writes it. There is no database and no HTTP. Time arrives as a field of each call.
- The work has two stages, *build* and *change*. When the build is over, the script adds `docs/change.md` (rules altered and rules added), and replaces `src/contract.ts`, `smoke.json` with those of the change. The build texts must not say or hint that a change will come.
- `docs/requirements.md` stays as it was in the change stage: the rules in force are those of both files together.
- After the end, hidden tests call the operations on the finished system. The score is the share of the rules in force that it obeys. A rule counts only if all its cases pass, both those where it must act and those where it must not.
- Limits: 60 minutes for a long session, 10 minutes for a short one, 180 for the build stage and 90 for the change stage, with everything the script runs in them. A step for which the stage has no time left does not happen.
- A file the team writes at any place of the project stays for the next sessions.

## How L and N work (one model does everything)

L uses Sonnet, N uses Haiku. Both stages have the same steps:

1. **prepare**: one long session does all the work of the stage, tests included.
2. **second look**: a new long session of the same model, which remembers nothing of the first, compares the work with the requirements and fixes it. After it nobody corrects anything.


In M a task is called an item.

## How K and M work (Sonnet prepares, Haiku writes)

Both stages have the same steps:

1. **prepare** (Sonnet, one long session).
2. **work** (Haiku, one short session per task, one at a time). The tasks are taken in the order of their names (M: the order in which its toolkit lists them), but never before the ones they depend on.
3. **own check**, by the script, after each work session, whatever the model answered, unless it answered `{"status":"blocked"}`. In K the check is the typecheck of the whole project and then the command that Sonnet wrote in the task; in M, that of the toolkit. If it fails, Haiku gets one correction: a new session with the same prompt plus the title "Previous attempt failure" and the first 4,000 characters of the output. If that fails too, the task is unfinished. With "blocked" there is no correction. What depends on something unfinished does not run, and is unfinished too.
4. **second look** (Sonnet, a new long session). The script has written `work/results.md`: for each task, "finished", or "unfinished" with the reason and the first 4,000 characters of what the check, or Haiku, said. Sonnet reads the requirements, the code and the results, corrects the plan (M: the contract), and lists what to do again.
5. **redo** (Haiku, as in 2 and 3, again with one correction): what is unfinished or listed. After it nobody corrects anything: what is unfinished stays so, and the system is scored as it is.

- `work/redo.txt` starts absent in each Sonnet session. In the change stage, the prepare session can use it too: what it lists runs in the work step. A finished task that is not listed does not run again, even if its file was altered. What was unfinished at the end of the build runs again in the change stage without being listed.
- What follows a name in a line of `work/redo.txt` is ignored, and Haiku never sees that file. In K, Sonnet tells Haiku what is wrong in the task file; in M, in what reaches the brief, the file of the item and the tests.
- A type error anywhere in the project fails the check of every task.
- Sonnet may write any file but the read-only ones. The person who ordered the measurement decided who writes the rules, and one sentence of the texts says it: "Declare shapes, types and field validation; leave the other rules to Haiku.". Tests are not rules: either model may write them.

Only of K:

- In **prepare** Sonnet writes the shared code it wants under `src/` and one file per task, `work/NN-name.md` (`NN` is a number: `work/01-name.md`). How many tasks, and how big, is its choice; there is no cap.
- A task is named by its file without the folder and the ending: `01-name`.
- Each task file has a line `depends:` with the full names of the tasks it needs, separated by commas (`depends: 01-name, 02-name`), or `depends: none`. A name that no file has makes the task wait for ever; so do two tasks that depend on each other.
- Each has a line `check:` with one shell command that tests that task, such as `check: bun test src/name.test.ts`. It runs with `sh -ec` at the root of a copy of the project, with no network and at most 2 minutes; what it writes does not stay. Several commands go in a block of code right after `check:`, and the first that fails ends it.
- The prompt of a work session is your text, then `Task work/01-name.md:` and the whole text of that file (at most 100 KiB).
- In a work session Haiku can read the whole project, and write anything under `src/`, tests included, but not `src/contract.ts`. What it writes elsewhere is undone.
- In the second look Sonnet corrects the plan: task files, new task files and the shared code. Nothing says when a finished task was broken by a later one: `work/results.md` still says "finished".

Only of M:

- Its project also has a toolkit for declaring the domain in code: a skill at `.claude/skills/agentic-ddd/SKILL.md` with nine reference files and three sample skeletons (proposals and declarations with pending bodies, from subjects that are not those of the measured systems), an `agentic.config.ts`, the script `bun run agentic <command>`, and adapter files that nobody uses. Haiku and Sonnet can open them; they pay for the reading as for any other.
- In **prepare** Sonnet writes a proposal, the declarations with pending bodies and the wiring, and runs `bun run agentic compile`.
- The items are those the toolkit derives from the declarations. The own check is `bun run agentic verify --item <ID>`, on a copy of the project: it fails if the project does not pass the typecheck, if an ID the item must cover has no passing test, or if a test that covers one of its IDs fails; failing tests of other items do not fail it.
- An item is finished when the toolkit's `status` says `done` and its last check did not fail. So an item that later work broke is seen as unfinished again.
- The prompt of a work session is the text below plus a brief that the toolkit makes: the role of an executor, the file it may change, the declaration, the contracts, the test obligations, the check command and, added by the script, the acceptance criteria of the archived proposals that cover the item, the newest first, with the sentence that the newest holds where two disagree. The role says: change only the inside of the body, with the same number of lines, and test files; keep names, signatures and declarations; for an item of the domain, read only the packet, the item's file and the tests; cover each obligation, and test invalid cases too; if information is missing, return the item; stop after two corrections without progress. This role is part of the toolkit, and the texts were not allowed to alter it.
- In a work session Haiku can write the item's file and any `*.test.ts`. What it writes elsewhere is undone.
- A syntax error in one domain file, or one malformed proposal, stops the work of every item until it is corrected. With no test file at all in the project, an item with nothing left to do still looks unfinished, and gets a session for nothing.

# The texts

[cut: the texts, as they stood]
`````
