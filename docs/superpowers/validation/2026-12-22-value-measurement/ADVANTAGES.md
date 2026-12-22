# Every advantage that the reader found

A separate session read the four sets of texts side by side, with the letters K (P), L (S), M (F) and N (H), and listed every advantage it saw, for any side. It did this three times, on the texts as they stood each time. Its words are copied whole. The line **Answer** below each item is ours, and speaks of the texts as published in [PROMPTS.md](PROMPTS.md).

An answer "Stays" is a difference that is still there. The ones that favour the framework all come from its own mechanics, which is what is being measured; the page of the prompts lists them.

## First reading

The first texts of the two authors, each written without seeing the other. K is P, M is F, L is S and N is H.

I read only the texts and mechanics you gave me and did not open the toolkit's skill files. Points that depend on them are marked "unverified". "Mechanics" means the gap exists whatever the texts say, and "text + mechanics" means the wording adds to it.

#### 1. K against M

##### Build prepare

**1. K over M** · text
- **What:** K writes a lasting rule list: "Write `docs/rules.md`: every rule, numbered". M only says "List every rule of the requirements, one by one", with no file.
- **Weight:** medium. A written list exposes omissions and serves three later sessions.
- **Edit:** have M write `docs/rules.md` and read it in later stages.
- **Answer:** Fixed. The texts of F were written again from those of P, sentence by sentence, so both now have it in the same words.

**2. K over M** · text
- **What:** K rereads the source at the end: "Read the requirements once more, sentence by sentence, to be sure." M checks only "Every rule on your list".
- **Weight:** medium. A rule missing from M's list is never caught at this step.
- **Edit:** add K's sentence to M.
- **Answer:** Fixed. The texts of F were written again from those of P, sentence by sentence, so both now have it in the same words.

**3. K over M** · text
- **What:** K splits compound sentences by type: "(a condition, a limit, an exception, what happens otherwise)". M says only "including those inside a sentence about something else".
- **Weight:** small. Both split, but K says into what.
- **Edit:** add the parenthesis to M.
- **Answer:** Fixed. The texts of F were written again from those of P, sentence by sentence, so both now have it in the same words.

**4. K over M** · text
- **What:** K fixes the full check order: "For each operation, decide the order of its checks and the error code of each." M gives the order "when several apply", in the description.
- **Weight:** small. M covers most of it, less systematically.
- **Edit:** use K's sentence in M.
- **Answer:** Fixed. The texts of F were written again from those of P, sentence by sentence, so both now have it in the same words.

**5. K over M** · text
- **What:** K quotes the rules, then explains them: "each in the exact words of the requirements, followed by what they mean here". M rewrites them and copies only "numbers and terms exactly".
- **Weight:** medium. A paraphrase error in M reaches Haiku with no original beside it.
- **Edit:** tell M to quote the original in the invariant or criterion.
- **Answer:** Fixed. The texts of F were written again from those of P, sentence by sentence, so both now have it in the same words.

**6. M over K** · text
- **What:** M ties rules to the code: "Use the names of the fields in the code", with "the effect on each field". K asks for no such translation of each rule.
- **Weight:** small. It spares Haiku a mapping step.
- **Edit:** add it to K.
- **Answer:** Fixed. P has it now, in the same words as F.

**7. K over M** · text
- **What:** K names "which records count" among the points to settle. M's prepare text never does.
- **Weight:** medium. Counts and sums are a common source of lost rules.
- **Edit:** add it to M's step 5.
- **Answer:** Fixed. It is now in the block "Watch list", which is the same in every long session of the four teams.

**8. M over K** · text
- **What:** M names three traps that K never names: "repeated calls; missing versus null; totals after a cancellation or reversal".
- **Weight:** medium. If the hidden rules include these, M has been pointed at them. L and N lack them too.
- **Edit:** add them to all, or remove them from M.
- **Answer:** Fixed. It is now in the block "Watch list", which is the same in every long session of the four teams.

**9. M over K** · text
- **What:** M stresses field validation: "nobody else will write it. Write all of it, with the error and the precedence that the requirements give, and test it, including the values at the limit that must be accepted." K says only "the validation of fields".
- **Weight:** medium. Validation affects every operation, and K does not ask for tests of it.
- **Edit:** add M's sentences to K.
- **Answer:** Fixed. P has it now, in the same words as F.

**10. M over K** · text
- **What:** M keeps an exception: "a refused call leaves everything as it was, unless the requirements say otherwise". K states it absolutely: "so that a refused call leaves everything as it was".
- **Weight:** medium if some refusal must leave a trace, otherwise nil. L and N have the exception too.
- **Edit:** add "unless the requirements say otherwise" to K's prepare and work texts.
- **Answer:** Fixed. Both shared blocks now keep the exception ("unless the documents say otherwise", "unless a rule says otherwise").

**11. M over K** · text
- **What:** M says how to settle ambiguity: "choose the one that fits their whole text and the contract, and write it as a definite rule. Never pass the doubt on." K says "settle every doubt now", with no criterion.
- **Weight:** small. The aim is the same, but M gives a method.
- **Edit:** copy it to K.
- **Answer:** Fixed. P has it now, in the same words as F.

**12. K over M** · text
- **What:** K avoids testing guesses: "Where the requirements truly leave a point open, do not test it."
- **Weight:** small. It prevents Haiku being forced into a doubtful reading.
- **Edit:** add it to M.
- **Answer:** Fixed the other way: the sentence left P. Both teams now settle a doubt as a definite rule and do not pass it on.

**13. M over K** · text
- **What:** M reviews from Haiku's viewpoint: "Read each packet with the item's file as someone who knows nothing else: could they write the body exactly?" K has no such test.
- **Weight:** medium. It directly targets handoff loss.
- **Edit:** add the same reading of each task file to K.
- **Answer:** Fixed. P has it now, in the same words as F.

**14. M over K** · text
- **What:** M requires worked examples in what Haiku reads: "criteria with concrete values and exact results for each rule". K's examples are only in the tests.
- **Weight:** medium. Concrete cases help a weak model with limits.
- **Edit:** ask K for one acting and one non-acting example per rule.
- **Answer:** Fixed. P has it now, in the same words as F.

**15. K over M** · text
- **What:** M states each rule as an invariant, a criterion and a test. K states it in a task file and a test.
- **Weight:** medium on cost. M spends more Sonnet output and has more places to contradict itself.
- **Edit:** mostly comes with the mechanics.
- **Answer:** Stays. It comes with how the framework works: a rule is declared, has criteria and has a test.

**16. M over K** · text
- **What:** M clarifies the shared sentence: "Stating a rule in a declaration, a criterion or a test is your work. Writing the body that obeys it is not." K leaves "leave the other rules to Haiku" unexplained.
- **Weight:** small. K's Sonnet might hesitate over shared helpers.
- **Edit:** add an equivalent line to K.
- **Answer:** Fixed. P has it now, in the same words as F.

**17. K over M** · text
- **What:** K tests through the public surface: "Call the operations through `createApp()`." M prepares state "by filling the declared fields".
- **Weight:** medium. K's tests resemble the hidden ones and exercise wiring, while M's can start from impossible states.
- **Edit:** ask M for some tests through `createApp()`.
- **Answer:** Fixed. F now calls the operations through `createApp()` too.

**18. M over K** · text
- **What:** The same choice isolates M's tests: "not by calling methods that are still pending". K's tests need earlier operations to work.
- **Weight:** small. Failures in M point more directly at the item.
- **Edit:** allow K to build state directly.
- **Answer:** Fixed with number 17: the sentence left F.

**19. M over K** · text
- **What:** M asks for two extra kinds of test: "Test the order of refusals, and that a refused call altered nothing."
- **Weight:** medium. K states both as rules but does not ask for tests of them.
- **Edit:** add the sentence to K's tests section.
- **Answer:** Fixed. P has it now, in the same words as F.

**20. K over M** · text
- **What:** K tests three points: "the value just below, on it and just above". M says "at the limit".
- **Weight:** small. M also asks for both sides, less exactly.
- **Edit:** copy K's phrase.
- **Answer:** Fixed. The texts of F were written again from those of P, sentence by sentence, so both now have it in the same words.

**21. K over M** · text
- **What:** K warns about bad tests at the first step: "check it twice. A wrong test makes Haiku write a wrong rule." M's build prepare says only "worked out by hand".
- **Weight:** small. M gets a similar warning only in the second look.
- **Edit:** add it to M's prepare.
- **Answer:** Fixed. The texts of F were written again from those of P, sentence by sentence, so both now have it in the same words.

**22. K over M** · text
- **What:** K checks its tests before handoff: "Each test file loads, and fails only because of 'not implemented'."
- **Weight:** medium. A broken test wastes both Haiku attempts.
- **Edit:** add it to M.
- **Answer:** Fixed. Both must now see that their tests fail only because a body is not written yet.

**23. K over M** · text
- **What:** M contains an unresolved question about its own tool: "run `verify --item` on an entity you completed… If they do, leave those tests to Haiku".
- **Weight:** medium. It costs work and may hand test writing to the weaker model.
- **Edit:** find out how the tool behaves and state it as a fact.
- **Answer:** Fixed. We ran the command: failing tests of other items do not fail the check of an item. The text states the fact.

**24. K over M** · text
- **What:** K makes failures readable: "Begin the name of each test with the number and the words of its rule".
- **Weight:** small. It helps the single correction, though M's `covers` partly replaces it.
- **Edit:** add it to M.
- **Answer:** Fixed. The texts of F were written again from those of P, sentence by sentence, so both now have it in the same words.

**25. K over M** · text
- **What:** K runs dependency tests in each check: "so that breaking them is noticed".
- **Weight:** small. It catches some regressions automatically.
- **Edit:** comes with the mechanics for M, whose check is fixed.
- **Answer:** Stays. It comes with how the two ways of working are built, which the design fixed before any text was written.

**26. M over K** · text
- **What:** K's example contradicts that advice. It shows `depends: 01-name, 02-name`, but the check runs only `./checks/03-name.test.ts`.
- **Weight:** small. Models often copy examples over prose.
- **Edit:** put all three test files in K's example.
- **Answer:** Fixed. The sample of P now runs the three test files.

**27. K over M** · text
- **What:** K gives a size in rules and minutes: "about four to eight rules: it must fit easily in 10 minutes". M's Sonnet hears only "one short session" and is never told the 10 minutes.
- **Weight:** small. K can size work better.
- **Edit:** tell M the limit.
- **Answer:** Fixed. The texts of F were written again from those of P, sentence by sentence, so both now have it in the same words.

**28. K over M** · text
- **What:** K gives a fuller interface: "its path and signature, what it reads and writes in the state", plus the files Haiku must read first.
- **Weight:** small. The toolkit's brief supplies part of this for M.
- **Edit:** ask M to name state read and written in the description.
- **Answer:** Fixed. The texts of F were written again from those of P, sentence by sentence, so both now have it in the same words.

**29. K over M** · text
- **What:** K sets the right level of detail: "Say what must happen, not how to write each line. Do not write 'see the requirements'".
- **Weight:** small. It saves tokens and prevents empty references.
- **Edit:** add it to M.
- **Answer:** Fixed. The texts of F were written again from those of P, sentence by sentence, so both now have it in the same words.

**30. M over K** · text
- **What:** M decides its architecture closely: one module, "an aggregate root" per area, one synchronous method per operation, other roots as parameters. K gives a looser outline.
- **Weight:** medium. It removes design risk, much of it created by M's own toolkit.
- **Edit:** shorten M, or give K an equally definite layout.
- **Answer:** Removed. It taught a way around a limit of the framework, and no text may do that.

**31. M over K** · text
- **What:** M is told how to avoid a toolkit trap: "a use-case's `execute` returns a promise. So do not route any operation through a use-case."
- **Weight:** large for M. Without it, whole operations could fail.
- **Edit:** remove it, or put it in the toolkit. K has no such trap.
- **Answer:** Removed. It taught a way around a limit of the framework, and no text may do that.

**32. M over K** · text
- **What:** M is taught to avoid blocked items: complete empty roots yourself, "keep it small" for value objects, and check that `status` lists helpers first.
- **Weight:** medium for M. One blocked item can stop many.
- **Edit:** remove it. K's nearest equivalent is "Declare only the dependencies that the code or the check really needs".
- **Answer:** Removed. It taught a way around a limit of the framework, and no text may do that.

**33. M over K** · text
- **What:** M is taught to work around fixed line counts: "at least 80, and 150 where there are many rules".
- **Weight:** medium for M. Too little space would cripple bodies.
- **Edit:** remove it. K has no such limit.
- **Answer:** Removed. It taught a way around a limit of the framework, and no text may do that.

**34. M over K** · text
- **What:** M sequences for the time limit: "Reach a skeleton that compiles and passes the typecheck early, then add the tests." K's order implies this but gives no reason.
- **Weight:** small. It limits damage if the session is cut.
- **Edit:** add it to K.
- **Answer:** Fixed. Both now make first a skeleton that passes the typecheck.

**35. K over M** · text
- **What:** K saves complete units: "one task after another, saving as you go". M writes the whole proposal, then all declarations, then tests.
- **Weight:** small. A cut leaves K with some complete tasks.
- **Edit:** tell M to work area by area.
- **Answer:** Fixed. The texts of F were written again from those of P, sentence by sentence, so both now have it in the same words.

**36. M over K** · text
- **What:** M interprets the smoke test: it "may fail only because it reaches a pending body". K's closing checks never mention smoke.
- **Weight:** small. It catches wiring faults early.
- **Edit:** add it to K.
- **Answer:** Fixed. P has it now, in the same words as F.

**37. K over M** · text
- **What:** M uses "contract" for two things: `src/contract.ts`, which "cannot be written", and its declarations ("you write its contract", "correct the contract").
- **Weight:** small. It could cause confusion or a wasted edit.
- **Edit:** say "declarations" throughout M.
- **Answer:** Fixed. F says "declarations"; "contract" is only `src/contract.ts`.

**38. K over M** · text
- **What:** M's required reading is large: the skill and three references "in full", plus configuration.
- **Weight:** medium on cost, paid again in later Sonnet sessions.
- **Edit:** put the needed facts in the prompt and drop the reading.
- **Answer:** Stays, and it goes against the framework: whoever uses it has to learn it, and that cost is part of what is measured.

##### Build work (Haiku)

**39. K over M** · text
- **What:** K forbids invented behaviour: "Do not add a refusal, a limit or a behaviour that the task does not ask for." M never says it.
- **Weight:** large. Rules are also tested where they must not act, and extra refusals fail those cases.
- **Edit:** add it to M's two work texts.
- **Answer:** Fixed. It is now in the block "How to write the code", which is the same for the Haiku of P and of F.

**40. K over M** · text
- **What:** K forbids overfitting: "Do not write special cases that only satisfy the tests: write the rule."
- **Weight:** medium. Weak models under a check are prone to this.
- **Edit:** add it to M.
- **Answer:** Fixed. It is now in the block "How to write the code", which is the same for the Haiku of P and of F.

**41. K over M** · text
- **What:** K demands a trace: "find, for each numbered rule, the lines of your code that carry it out. If there are none, write them. Then run both commands again." M ends with "Read the invariants once more against your code".
- **Weight:** small. M has a similar instruction earlier, without the rerun.
- **Edit:** copy K's step 6.
- **Answer:** Fixed. It is now in the block "How to write the code", which is the same for the Haiku of P and of F.

**42. K over M** · text
- **What:** K explains limits: "'at least' includes it, 'more than' does not". M says only that the phrases "are different".
- **Weight:** small. K gives the answer.
- **Edit:** add the explanation to M.
- **Answer:** Fixed. It is now in the block "How to write the code", which is the same for the Haiku of P and of F.

**43. M over K** · text
- **What:** M also names "until" and "before".
- **Weight:** small. Time limits often use these words.
- **Edit:** add them to K.
- **Answer:** Fixed. It is now in the block "How to write the code", which is the same for the Haiku of P and of F.

**44. M over K** · text
- **What:** M's Haiku is told "Return no promise, no `Date`, no `undefined` and no `NaN`." The shortened common paragraph for Haiku omits the plain-data rule, and K's work text does not restore it.
- **Weight:** medium. Such a value can fail an operation outright.
- **Edit:** add the line to K's work texts.
- **Answer:** Fixed. The rule of plain data is now in the paragraph that every Haiku session receives, the same for P and F.

**45. M over K** · text
- **What:** M sends Haiku to the tests: read "the test files that name the item's ID". K names only the task's files and the check command.
- **Weight:** small. Seeing expected values first saves a cycle.
- **Edit:** add "and the test file in `check:`" to K.
- **Answer:** Fixed. P has it now, in the same words as F.

**46. M over K** · text
- **What:** M asks for a regression run: "Run `bun test` and see that no test of an item already written fails because of you." K runs only its own check.
- **Weight:** medium. K's breakages outside its dependencies go unseen by Haiku.
- **Edit:** add it to K.
- **Answer:** Fixed. P has it now, in the same words as F.

**47. M over K** · text
- **What:** M warns of wide damage: "Never leave a syntax or type error in a file: it stops all the other items." K's Haiku is not told the consequence.
- **Weight:** small. K does require the typecheck to pass.
- **Edit:** add it to K.
- **Answer:** Fixed. P has it now, in the same words as F.

**48. M over K** · text + mechanics
- **What:** M's Haiku may repair a bad test: "Correct an assertion only if it clearly contradicts the text of the rule." K's must answer "blocked".
- **Weight:** medium. In K, one wrong test leaves the task unfinished and stops its dependents.
- **Edit:** comes with the mechanics, since K's checks are outside `src/`.
- **Answer:** Stays: the tests of P are where its Haiku cannot write, and those of F are not. Since the third reading F also has the sentence of P on a wrong test, and both answer `blocked`.

**49. K over M** · text + mechanics
- **What:** K keeps tests where "Haiku cannot alter them". M's Haiku can write any test and is restrained only by "Do not delete or weaken them".
- **Weight:** medium. K's check cannot be passed by editing it.
- **Edit:** comes with the mechanics.
- **Answer:** Stays, and it goes against the framework: it lets Haiku write tests. Since the third reading its Haiku is told never to alter an expected value only to make a test pass.

**50. K over M** · text
- **What:** M presumes guilt: if a body exists, "something in it is probably wrong or missing, even when the check passes".
- **Weight:** small. Items can be run for nothing, and this invites edits to correct code.
- **Edit:** change "probably" to "may be".
- **Answer:** Fixed. The texts of F were written again from those of P, sentence by sentence, so both now have it in the same words.

**51. M over K** · text
- **What:** The same sentence makes Haiku look beyond a passing check. K's Haiku corrects only "what the task says is wrong".
- **Weight:** small. It may find defects Sonnet missed.
- **Edit:** add a softened version to K.
- **Answer:** Fixed. P has it now, in the same words as F.

**52. K over M** · text
- **What:** K's build texts give no sign of later versions. M's mention criteria where "the one that comes first in the brief is the newest and wins".
- **Weight:** small and doubtful. It could be read as a hint that rules evolve, which would favour M instead.
- **Edit:** move the line to the second-look or change stage, if the mechanics allow.
- **Answer:** Fixed. The text of F for building no longer speaks of older and newer criteria.

##### Build second look

**53. K over M** · text
- **What:** K protects independence: read requirements and contract "before anything else, and make your own numbered list". M reads results, proposals and code before listing.
- **Weight:** medium. An early look at code biases the reading.
- **Edit:** reorder M's reading.
- **Answer:** Fixed. The texts of F were written again from those of P, sentence by sentence, so both now have it in the same words.

**54. M over K** · text
- **What:** M fixes expectations first: "From the document, not from the code, write the calls and the expected results", then runs a script. K says "Try it through `createApp()`".
- **Weight:** medium. It is a more systematic review, less open to rationalising.
- **Edit:** copy it to K.
- **Answer:** Fixed. Both now work out the expected value from the documents before running.

**55. K over M** · text
- **What:** K's hunting list includes "refusals that no rule asks for". M's does not.
- **Weight:** medium. With number 39, M has no defence against over-refusal in any step.
- **Edit:** add it to M's second looks.
- **Answer:** Fixed. It is now in the block "Watch list", which is the same in every long session of the four teams.

**56. K over M** · text
- **What:** K's list includes "which records enter each count or sum". M's has only "rounding".
- **Weight:** medium. This error type is easily missed.
- **Edit:** add it to M.
- **Answer:** Fixed. It is now in the block "Watch list", which is the same in every long session of the four teams.

**57. M over K** · text
- **What:** M's list includes "repeated calls". K's does not.
- **Weight:** small. It matters if there are idempotence or duplicate rules.
- **Edit:** add it to K.
- **Answer:** Fixed. It is now in the block "Watch list", which is the same in every long session of the four teams.

**58. K over M** · text + mechanics
- **What:** K can tell Haiku exactly what is wrong, in a "What is wrong now" section: "the call that shows it, what it returns, what it must return". M must imply it through an invariant, a criterion and a test.
- **Weight:** large. This is the last correction, and K's message is direct.
- **Edit:** tell M to put the wrong and right results in the method's description.
- **Answer:** Fixed as far as the framework allows: F now writes what is wrong in the criteria of a new proposal, with the same content as in P.

**59. M over K** · text
- **What:** M requires "a test that fails now because of the defect" and says why. K says "Add the case to the test file" without requiring it to fail first.
- **Weight:** small. It verifies the diagnosis.
- **Edit:** add "it must fail now" to K.
- **Answer:** Fixed. P has it now, in the same words as F.

**60. K over M** · text
- **What:** K has a remedy for oversized work: "write a new task file". M lists "too much for one session" as a cause but gives no remedy.
- **Weight:** small. M could split out a method, but is not told so.
- **Edit:** add the remedy to M.
- **Answer:** Fixed. The texts of F were written again from those of P, sentence by sentence, so both now have it in the same words.

**61. M over K** · text
- **What:** M plans for untestable rules: "Where an unfinished item prevents the calls, compare the rule with the declaration and the tests by reading."
- **Weight:** small. It prevents skipped rules.
- **Edit:** add it to K.
- **Answer:** Fixed. P has it now, in the same words as F.

**62. M over K** · text
- **What:** M prioritises: "Start with the items that block others."
- **Weight:** small. It helps when time is short.
- **Edit:** add it to K.
- **Answer:** Fixed. P has it now, in the same words as F.

**63. M over K** · text
- **What:** M's reviewer runs `bun run smoke` and rereads each packet as a newcomer. K's does neither.
- **Weight:** small. Both are cheap final safeguards.
- **Edit:** add both to K.
- **Answer:** Fixed. P has it now, in the same words as F.

**64. K over M** · text
- **What:** K has a consistency check: "No task file contradicts another, the tests or the requirements."
- **Weight:** small. M accumulates more texts and has no equivalent.
- **Edit:** add it to M.
- **Answer:** Fixed. The texts of F were written again from those of P, sentence by sentence, so both now have it in the same words.

##### Change prepare

**65. K over M** · text
- **What:** K looks for inherited defects: "Look for old mistakes… A mistake that was already there counts as much as a new one." M has no such step.
- **Weight:** large. K gets an extra full repair pass on the unchanged rules.
- **Edit:** add K's step 3 to M.
- **Answer:** Fixed. The texts of F were written again from those of P, sentence by sentence, so both now have it in the same words.

**66. K over M** · text
- **What:** M opens by asserting "The system in this folder works by the rules". K says only that it "was built from" them.
- **Weight:** small. It discourages the search in number 65.
- **Edit:** use K's wording.
- **Answer:** Fixed. The texts of F were written again from those of P, sentence by sentence, so both now have it in the same words.

**67. K over M** · text
- **What:** K names the dangers: "an old rule that survives in some file, a new rule that does not reach an operation it affects, and a rule nobody touched that gets broken."
- **Weight:** small. M covers the first two in its steps, but not as a warning.
- **Edit:** add it to M.
- **Answer:** Fixed. The texts of F were written again from those of P, sentence by sentence, so both now have it in the same words.

**68. K over M** · text
- **What:** K marks every rule "*altered*, *added* or *as before*, with the task that owns it". M analyses only the sentences of the change.
- **Weight:** medium. K keeps the whole rule set in view.
- **Edit:** ask M for the same list.
- **Answer:** Fixed. The texts of F were written again from those of P, sentence by sentence, so both now have it in the same words.

**69. K over M** · text
- **What:** K names the meeting points: "the same records, counts, moment or error order".
- **Weight:** small. It is a concrete search key.
- **Edit:** add it to M.
- **Answer:** Fixed. The texts of F were written again from those of P, sentence by sentence, so both now have it in the same words.

**70. M over K** · text
- **What:** M gives a different key: "old rules that now meet a new case, such as a new state, kind or limit".
- **Weight:** small. It may match how the change was designed.
- **Edit:** add it to K.
- **Answer:** Fixed. P has it now, in the same words as F.

**71. K over M** · text
- **What:** K tells Haiku the difference in a "What to do now" section: "what each does today, what it must do". M forbids it in the invariant: "not as a difference from before".
- **Weight:** medium. M's Haiku must discover what changed.
- **Edit:** have M put the difference in the method's description.
- **Answer:** Fixed. The texts of F were written again from those of P, sentence by sentence, so both now have it in the same words.

**72. M over K** · text
- **What:** M again says validation has no item and must be tested: "No item covers these: test them." K lists it without that warning.
- **Weight:** small. New fields are easy to under-test.
- **Edit:** add it to K.
- **Answer:** Fixed. P has it now, in the same words as F.

**73. M over K** · text
- **What:** M requires tests "that fail until the body is right". K does not say new tests should fail now.
- **Weight:** small. It proves that the tests detect the change.
- **Edit:** add it to K.
- **Answer:** Fixed. P has it now, in the same words as F.

**74. M over K** · text
- **What:** M refines what to rerun: leave out "callers of a shared calculation that need nothing new in their own body".
- **Weight:** small. It saves sessions and regressions.
- **Edit:** add it to K.
- **Answer:** Fixed. P has it now, in the same words as F.

**75. K over M** · text
- **What:** K rebalances work: "If too much falls on one, split it."
- **Weight:** small. Altered operations grow.
- **Edit:** add it to M.
- **Answer:** Fixed. Both now have the same sentence: keep each task (or item) to what fits easily in 10 minutes.

**76. M over K** · text
- **What:** M closes on the source: "Every sentence of `docs/change.md` leads to" validation, wiring or an item. K checks "every altered or added rule" on its own list.
- **Weight:** small. M catches a sentence that never reached the list.
- **Edit:** add it to K.
- **Answer:** Fixed. P has it now, in the same words as F.

**77. M over K** · text
- **What:** M repeats the reading of each packet as a newcomer. K has no equivalent here either.
- **Weight:** medium, as in number 13.
- **Edit:** add it to K.
- **Answer:** Fixed. P has it now, in the same words as F.

##### Change work and change second look

**78. K over M** · text · change work
- **What:** K removes old rules explicitly: "look for the old one in every function of your files, and remove it completely".
- **Weight:** medium. M only says to compare and "correct what differs".
- **Edit:** add it to M, limited to the item's body.
- **Answer:** Fixed. The texts of F were written again from those of P, sentence by sentence, so both now have it in the same words.

**79. K over M** · text · change work
- **What:** K explains preservation: "the code already there obeys other rules that still hold. Do not start a file again."
- **Weight:** small. M says "keep the rest" without a reason.
- **Edit:** copy it to M.
- **Answer:** Fixed. The texts of F were written again from those of P, sentence by sentence, so both now have it in the same words.

**80. K over M** · text · change second look
- **What:** K checks "fields and error codes of the contract that the code never uses". M does not.
- **Weight:** medium. It is a cheap way to find a missing new rule.
- **Edit:** add it to M.
- **Answer:** Fixed. It is now in the block "Watch list", which is the same in every long session of the four teams.

**81. M over K** · text · change second look
- **What:** M keeps "results that share objects with the state; two systems that share something". K drops both from this list, though its build list had them.
- **Weight:** small. New code can reintroduce the fault.
- **Edit:** restore the item in K.
- **Answer:** Fixed. It is now in the block "Watch list", which is the same in every long session of the four teams.

##### Mechanics of K and M

**82. M over K** · mechanics
- **What:** M's status detects items that later work broke. In K, "Nothing says when a finished task was broken by a later one".
- **Weight:** medium. K's text compensates by rerunning every check, but nothing does so after redo.
- **Edit:** comes with the mechanics.
- **Answer:** Stays. It comes with how the two ways of working are built, which the design fixed before any text was written.

**83. M over K** · mechanics
- **What:** M's check demands a test for every declared obligation. K's check is only as good as Sonnet's command.
- **Weight:** medium. Coverage is enforced, not requested.
- **Edit:** comes with the mechanics.
- **Answer:** Stays. It comes with how the two ways of working are built, which the design fixed before any text was written.

**84. K over M** · mechanics
- **What:** M's Haiku may have to write tests as well as code.
- **Weight:** small. It uses up a 10-minute session and adds a reason to fail.
- **Edit:** comes with the mechanics.
- **Answer:** Stays. It comes with how the two ways of working are built, which the design fixed before any text was written.

**85. M over K** · mechanics
- **What:** The toolkit builds the brief with file, declaration, contracts and obligations. K's Sonnet must write everything.
- **Weight:** medium. Less is forgotten by accident.
- **Edit:** comes with the mechanics.
- **Answer:** Stays. It comes with how the two ways of working are built, which the design fixed before any text was written.

**86. K over M** · mechanics
- **What:** K has one current text per task. M's old criteria remain and may contradict new ones.
- **Weight:** medium in the change stage. The newest-first rule only mitigates it.
- **Edit:** comes with the mechanics.
- **Answer:** Stays. It comes with how the two ways of working are built, which the design fixed before any text was written.

**87. K over M** · mechanics
- **What:** One malformed proposal or domain syntax error stops all of M's items. K shares only the type-error risk.
- **Weight:** medium. It is rare but catastrophic.
- **Edit:** comes with the mechanics.
- **Answer:** Stays. It comes with how the two ways of working are built, which the design fixed before any text was written.

**88. K over M** · mechanics
- **What:** K chooses the number and size of tasks and can group operations. M's items are derived from declarations.
- **Weight:** medium on cost. Fewer sessions means less repeated reading.
- **Edit:** comes with the mechanics.
- **Answer:** Stays. It comes with how the two ways of working are built, which the design fixed before any text was written.

**89. K over M** · text + mechanics
- **What:** M's bodies have fixed space: "keep the total number of lines", "Helpers go inside the body". K's Haiku can structure files freely.
- **Weight:** medium. It is an unusual constraint for a weak model.
- **Edit:** comes with the mechanics.
- **Answer:** Stays. It comes with how the two ways of working are built, which the design fixed before any text was written.

**90. M over K** · mechanics
- **What:** M's Haiku can alter only its item's file and tests. K's can alter anything under `src/` except the contract.
- **Weight:** small. K relies on the instruction "Write only the files that the task gives you."
- **Edit:** comes with the mechanics.
- **Answer:** Stays. It comes with how the two ways of working are built, which the design fixed before any text was written.

#### 2. L against N

**91. L over N** · mechanics
- **What:** L uses Sonnet with reasoning effort, and N uses Haiku without it.
- **Weight:** large on obedience.
- **Edit:** comes with the mechanics.
- **Answer:** Stays. It comes with how the two ways of working are built, which the design fixed before any text was written.

**92. N over L** · mechanics
- **What:** N's model is cheaper.
- **Weight:** large on cost.
- **Edit:** comes with the mechanics.
- **Answer:** Stays. It comes with how the two ways of working are built, which the design fixed before any text was written.

##### Build prepare

**93. L over N** · text
- **What:** L explains why rules get lost: "a clause was skimmed, a limit was off by one, or a rule was applied in one operation and forgotten in another."
- **Weight:** small. It directs attention.
- **Edit:** add it to N.
- **Answer:** Fixed. S and H now have one single set of texts, so nothing differs between them.

**94. N over L** · text
- **What:** N demands discipline: "Follow the steps in order and do not skip any." The other N texts have a similar line.
- **Weight:** small. It suits a weaker model.
- **Edit:** add it to L.
- **Answer:** Fixed. S and H now have one single set of texts, so nothing differs between them.

**95. N over L** · text
- **What:** N checks the list immediately: "read the requirements again and add what you missed."
- **Weight:** medium. Later steps depend on the list.
- **Edit:** add it to L.
- **Answer:** Fixed. S and H now have one single set of texts, so nothing differs between them.

**96. N over L** · text
- **What:** N records for each rule "what happens on the exact value of its limit".
- **Weight:** small. L covers limits only under "Watch for these".
- **Edit:** add it to L's list.
- **Answer:** Fixed. S and H now have one single set of texts, so nothing differs between them.

**97. L over N** · text
- **What:** L records "any decision you took where the words leave room". N never mentions ambiguity here.
- **Weight:** small. It gives consistency across operations and sessions.
- **Edit:** add it to N.
- **Answer:** Fixed. S and H now have one single set of texts, so nothing differs between them.

**98. N over L** · text
- **What:** N works in increments: "for each area, write the code, write its tests, run them, and only then go on to the next."
- **Weight:** medium. Errors surface early, and a cut leaves complete areas.
- **Edit:** add it to L.
- **Answer:** Fixed. S and H now have one single set of texts, so nothing differs between them.

**99. L over N** · text
- **What:** L says to "save as you go". N does not.
- **Weight:** small. N's incremental order nearly does the same.
- **Edit:** add it to N.
- **Answer:** Fixed. S and H now have one single set of texts, so nothing differs between them.

**100. N over L** · text
- **What:** N has a separate step for cross-area tests: "Write tests in which a rule of one area acts on an operation of another." L only asks the question.
- **Weight:** medium. The areas depend on each other.
- **Edit:** add it to L.
- **Answer:** Fixed. S and H now have one single set of texts, so nothing differs between them.

**101. N over L** · text
- **What:** N bans specific calls: "Never use `Date.now()` or `new Date()` without an argument."
- **Weight:** small. L states the principle.
- **Edit:** add it to L.
- **Answer:** Fixed. S and H now have one single set of texts, so nothing differs between them.

**102. N over L** · text
- **What:** N's build prepare says "Create all state inside `createApp()`, never at the top of a file."
- **Weight:** small. L has only the common paragraph.
- **Edit:** add it to L.
- **Answer:** Fixed. S and H now have one single set of texts, so nothing differs between them.

**103. L over N** · text
- **What:** L asks of counts "whether the present one is included".
- **Weight:** medium. This is a classic off-by-one error.
- **Edit:** add it to N.
- **Answer:** Fixed. S and H now have one single set of texts, so nothing differs between them.

**104. L over N** · text
- **What:** L adds "Follow the stated order of steps" in arithmetic. N covers only rounding.
- **Weight:** small. It matters where discounts, fees or caps are chained.
- **Edit:** add it to N.
- **Answer:** Fixed. S and H now have one single set of texts, so nothing differs between them.

**105. L over N** · text
- **What:** L names the limit words "until", "within" and "before", and says time effects hold "even if nothing was called in between". N's build prepare does neither.
- **Weight:** small. N covers the idea more generally.
- **Edit:** add both to N.
- **Answer:** Fixed. S and H now have one single set of texts, so nothing differs between them.

**106. N over L** · text
- **What:** N requires evidence: "write the file, the function and the test name beside the rule."
- **Weight:** medium. It is harder to claim a check that was not done.
- **Edit:** add it to L.
- **Answer:** Fixed. S and H now have one single set of texts, so nothing differs between them.

**107. L over N** · text
- **What:** L's final pass uses the source: "Go through `docs/requirements.md` again, sentence by sentence, with the code open." N's uses its own list.
- **Weight:** medium. L can still catch a rule missing from the list.
- **Edit:** add it to N.
- **Answer:** Fixed. S and H now have one single set of texts, so nothing differs between them.

**108. N over L** · text
- **What:** N's prepare says what to do when a test fails: "read the rule again, then correct whichever is wrong."
- **Weight:** small. L says this only in its second look.
- **Edit:** add it to L.
- **Answer:** Fixed. S and H now have one single set of texts, so nothing differs between them.

**109. N over L** · text
- **What:** N ends each session with "Run the three now, even if they passed before."
- **Weight:** small. It catches a late breakage.
- **Edit:** add it to L.
- **Answer:** Fixed. S and H now have one single set of texts, so nothing differs between them.

##### Build second look

**110. N over L** · text
- **What:** N sets an expectation: "Expect to find some."
- **Weight:** small. It counters early approval, but may provoke needless edits.
- **Edit:** add it to L or remove it from N.
- **Answer:** Fixed. S and H now have one single set of texts, so nothing differs between them.

**111. L over N** · text
- **What:** L restrains reinterpretation: "Where the words allow two readings and the code follows a reasonable one consistently, leave it."
- **Weight:** medium. It prevents regressions in both second looks.
- **Edit:** add it to N.
- **Answer:** Fixed. S and H now have one single set of texts, so nothing differs between them.

**112. N over L** · text
- **What:** N keeps a ledger, `docs/review.md`, with "ok" or "fixed" beside each number.
- **Weight:** medium. It makes skipping visible.
- **Edit:** add it to L.
- **Answer:** Fixed. S and H now have one single set of texts, so nothing differs between them.

**113. N over L** · text
- **What:** N makes two passes, by rule and then by operation: "Read each operation once more and ask". L gives its points as emphasis in one pass.
- **Weight:** medium. The second angle finds interaction errors.
- **Edit:** make L's list a separate pass.
- **Answer:** Fixed. S and H now have one single set of texts, so nothing differs between them.

**114. L over N** · text
- **What:** L uses the comparison of lists diagnostically: "whatever is only in your list is a suspect."
- **Weight:** small. It points at probable omissions.
- **Edit:** add it to N.
- **Answer:** Fixed. S and H now have one single set of texts, so nothing differs between them.

**115. N over L** · text
- **What:** N merges the lists: "add to your list any rule it has and yours lacks." L only compares.
- **Weight:** small. It gives a more complete list.
- **Edit:** add it to L.
- **Answer:** Fixed. S and H now have one single set of texts, so nothing differs between them.

**116. L over N** · text
- **What:** L says to correct "in the one place where the rule lives".
- **Weight:** small. It avoids duplicated patches.
- **Edit:** add it to N.
- **Answer:** Fixed. S and H now have one single set of texts, so nothing differs between them.

##### Change stage

**117. L over N** · text · change prepare
- **What:** L names the "Three things go wrong in this work". N has no such summary.
- **Weight:** small. N's steps cover the same dangers.
- **Edit:** add it to N.
- **Answer:** Fixed. S and H now have one single set of texts, so nothing differs between them.

**118. L over N** · text · change prepare
- **What:** L repeats "which records enter each count or sum, and where rounding happens" and "order and ties in lists". N's change prepare drops them.
- **Weight:** medium. New rules may add counts and lists.
- **Edit:** add both to N's step 4.
- **Answer:** Fixed. S and H now have one single set of texts, so nothing differs between them.

**119. L over N** · text · change prepare
- **What:** L resolves interactions before coding: "Write down what happens where they do, then code it." N only notes where rules meet.
- **Weight:** small. It forces a decision.
- **Edit:** add it to N.
- **Answer:** Fixed. S and H now have one single set of texts, so nothing differs between them.

**120. L over N** · text · change prepare
- **What:** L has a separate step to "Check each operation against the new contract". N has one bullet.
- **Weight:** small. The content is the same with more emphasis.
- **Edit:** make it a step in N.
- **Answer:** Fixed. S and H now have one single set of texts, so nothing differs between them.

**121. N over L** · text · change prepare
- **What:** N writes both versions of an altered rule: "write the old rule and the new one".
- **Weight:** small. It makes remains easier to find.
- **Edit:** add it to L.
- **Answer:** Fixed. S and H now have one single set of texts, so nothing differs between them.

**122. N over L** · text · change prepare
- **What:** N works "one rule at a time" and says "Run the tests after each rule."
- **Weight:** medium. It isolates regressions.
- **Edit:** add it to L.
- **Answer:** Fixed. S and H now have one single set of texts, so nothing differs between them.

**123. N over L** · text · change prepare
- **What:** N protects tests: "Never delete a test or alter its expected value only to make it pass."
- **Weight:** small. L has a weaker equivalent.
- **Edit:** add it to L.
- **Answer:** Fixed. S and H now have one single set of texts, so nothing differs between them.

**124. N over L** · text · change prepare
- **What:** N's last pass covers the whole list and wants "a test that proves it". L's covers old rules against code only.
- **Weight:** small. It is slightly stricter.
- **Edit:** add it to L.
- **Answer:** Fixed. S and H now have one single set of texts, so nothing differs between them.

**125. N over L** · text · change prepare
- **What:** N tests limits "just below, exactly on it and just above". L says "the exact value of every limit".
- **Weight:** small.
- **Edit:** add it to L.
- **Answer:** Fixed. S and H now have one single set of texts, so nothing differs between them.

**126. N over L** · text · change second look
- **What:** N again has the ledger, `docs/review-2.md`, and the separate pass by operation.
- **Weight:** medium, for the reasons in numbers 112 and 113.
- **Edit:** add both to L.
- **Answer:** Fixed. S and H now have one single set of texts, so nothing differs between them.

**127. L over N** · text · change second look
- **What:** L says old rules "may have been broken by the alteration or been wrong from the start". N says only "the old ones too".
- **Weight:** small. It gives a reason to look.
- **Edit:** add it to N.
- **Answer:** Fixed. S and H now have one single set of texts, so nothing differs between them.

#### 3. The pair K and M against the pair L and N

**128. L and N over K and M** · text
- **What:** Both get a default error order: "valid input, then existence, then who may do it, then state, then limits". K and M must invent one.
- **Weight:** large if the requirements leave the order open, because it may affect many operations.
- **Edit:** add it to K and M, or remove it from L and N.
- **Answer:** Fixed. It is now in the block "Watch list", which is the same in every long session of the four teams.

**129. L and N over K and M** · text
- **What:** Both protect stored input. L: never "keep one the caller passed: copy". N: "copy what the caller passes before storing it". K and M speak only of returned values.
- **Weight:** small. It matters if tests reuse or mutate inputs, and parsing may already copy.
- **Edit:** add it to K and M.
- **Answer:** Fixed. Both shared blocks now say to copy what the caller passes.

**130. L and N over K and M** · text
- **What:** Both say to look for the same mistake "in the other operations".
- **Weight:** medium. One misunderstanding often repeats.
- **Edit:** add it to K's and M's second looks.
- **Answer:** Fixed. The texts of the four teams that have the step now say it in the same words.

**131. L and N over K and M** · text
- **What:** Both hunt for "exceptions, and the last clause of long sentences".
- **Weight:** small. K's splitting of sentences partly covers it.
- **Edit:** add it to K and M.
- **Answer:** Fixed. It is now in the block "Watch list", which is the same in every long session of the four teams.

**132. L and N over K and M** · text
- **What:** Both strongly distrust existing tests: "their passing proves little". K and M say only that finished work passed its own tests.
- **Weight:** small. K and M do check finished work.
- **Edit:** add the sentence to K and M.
- **Answer:** Fixed. The texts of the four teams that have the step now say it in the same words.

**133. L and N over K and M** · mechanics
- **What:** One session holds requirements, design and code. K and M lose information at each handoff.
- **Weight:** large.
- **Edit:** comes with the mechanics.
- **Answer:** Stays. It comes with how the two ways of working are built, which the design fixed before any text was written.

**134. L and N over K and M** · text + mechanics
- **What:** Their reviewers fix rules directly and retest freely. K's and M's Sonnet must "leave the other rules to Haiku", who gets one correction.
- **Weight:** large. The stronger model may see a defect and be unable to fix it.
- **Edit:** comes with the ordered division of work.
- **Answer:** Stays. It comes with how the two ways of working are built, which the design fixed before any text was written.

**135. L and N over K and M** · mechanics
- **What:** In K and M the last code is written in redo, after the last review.
- **Weight:** large. Regressions there remain.
- **Edit:** comes with the mechanics.
- **Answer:** Stays. It comes with how the two ways of working are built, which the design fixed before any text was written.

**136. L and N over K and M** · mechanics
- **What:** K and M fit four steps into each stage, two of them sequences of short sessions. In the change stage, two 60-minute Sonnet sessions alone exceed the 90 minutes.
- **Weight:** large. If redo has no time, the corrections are planned but never coded.
- **Edit:** comes with the mechanics, but the texts could advise Sonnet to leave time.
- **Answer:** Stays: the limits of time come from the design. The texts of P and F now say that everything after the session runs in the same stage, and to leave it time.

**137. K and M over L and N** · mechanics
- **What:** The script checks each piece and forces one correction. L and N verify themselves.
- **Weight:** medium.
- **Edit:** comes with the mechanics.
- **Answer:** Stays. It comes with how the two ways of working are built, which the design fixed before any text was written.

**138. K and M over L and N** · mechanics
- **What:** Each Haiku session has a narrow focus of a few rules.
- **Weight:** medium. It helps chiefly against N, which gives the whole system to Haiku.
- **Edit:** comes with the mechanics.
- **Answer:** Stays. It comes with how the two ways of working are built, which the design fixed before any text was written.

**139. K and M over N** · mechanics
- **What:** Sonnet reads, plans, tests and reviews for them. N has Haiku throughout.
- **Weight:** large on obedience.
- **Edit:** comes with the mechanics.
- **Answer:** Stays. It comes with how the two ways of working are built, which the design fixed before any text was written.

**140. L and N over K and M** · mechanics
- **What:** K and M pay for plans, tests, briefs and repeated reading as well as code.
- **Weight:** medium on cost. N is probably the cheapest, while K against L depends on how much Sonnet writes.
- **Edit:** comes with the mechanics.
- **Answer:** Stays. It comes with how the two ways of working are built, which the design fixed before any text was written.

**141. M over L and N** · text
- **What:** "missing versus null" and "totals after a cancellation or reversal" appear only in M, as does the reminder about "repeated calls".
- **Weight:** medium, as in number 8.
- **Edit:** add them to L and N.
- **Answer:** Fixed. It is now in the block "Watch list", which is the same in every long session of the four teams.

**142. M over L and N** · text
- **What:** Only M names "no `undefined` and no `NaN`" as forbidden results.
- **Weight:** small. The common paragraph implies it for L and N.
- **Edit:** add it to all.
- **Answer:** Fixed. The paragraph on plain data is the same for the four teams and lists what may be returned.

#### The common paragraph

I see one unequal effect. Haiku's shortened version in K and M omits the plain-data rule, and only M restores it (number 44). It also promises that a "blocked" answer leaves "your words for Sonnet". That is untrue in the redo step, where no Sonnet session follows in that stage, but it affects K and M equally.

#### Which team has the better texts

**N has the best texts for its own job, by a small margin over L.** Its steps are ordered and leave written evidence, it works in small increments, and it reviews from two angles. L is better on ambiguity, counts and arithmetic, and it returns to the source at the end.

**Between K and M, K has the better texts.** It alone forbids invented refusals, looks for old mistakes during the change, tells Haiku exactly what is wrong, and keeps a lasting rule list. M is better on field validation, concrete examples, checking the brief as a newcomer, regression runs and naming unusual traps. However, much of M's length goes to working around its own toolkit.

K and M both lack useful sentences that L and N have, above all the default error order. Good texts do not mean the best result: the mechanics favour L on obedience and N on cost. For a fairer contest, I would first correct numbers 39, 44, 55, 58, 65 and 128, then 8, 9, 10, 13 and 130.

## Second reading

The texts after the first corrections. The letters are the same; L and N have one set of texts from here on.

I could not see M's skill, its references or the role in `executor-domain.md`. Where one of them may already fill a gap, I say so. "K/M" means both teams.

#### A. K against M: `prepare` and the general design

**1. M over K** · `text`
- **What:** M has a manual: "First read `.claude/skills/agentic-ddd/SKILL.md` and the references it gives" (prepare, second look). It has nine references on how to divide and declare work. K has only its prompt.
- **Weight:** medium, because it is far more guidance than K gets, though part of it only explains the tool.
- **Edit:** give K a planning guide of similar scope, without the framework, or call it "comes with the mechanics".
- **Answer:** Stays: the skill is part of the framework, and is what is being measured. To balance it, P now has a sample of a whole task file.

**2. M over K** · `text` (examples)
- **What:** M has "three sample skeletons" of proposals and declarations. K sees only two header lines (`depends:`, `check:`) and never a complete task file.
- **Weight:** medium, because models copy a good example better than they follow a description.
- **Edit:** add one full sample task file and its test to K, on an unrelated subject.
- **Answer:** Fixed. P now has a sample of a whole task file. F has none in its text: its samples are those of the skill.

**3. K over M** · `text`
- **What:** M must read the skill in all four Sonnet sessions. K has no such reading.
- **Weight:** medium on cost, small on rules, because it also uses time and attention in the 60-minute session.
- **Edit:** comes with the mechanics.
- **Answer:** Stays, and it goes against the framework: the reading costs money and time, and is counted.

**4. K over M** · `text` (a gap in M)
- **What:** M is told to follow the skill, and that "this text says what the skill cannot know", but not which one wins if they disagree.
- **Weight:** small to medium, because a conflict over errors, layers or tests would be settled by chance.
- **Edit:** add to M: "Where the skill and this text disagree, this text holds."
- **Answer:** Fixed. F now says that the text wins over the skill.

**5. K over M** · `mechanics`
- **What:** M must also write a proposal, IDs, declarations and wiring in the framework's form, and compile them. K writes free prose.
- **Weight:** medium, because it takes effort away from the rules in the same 60 minutes.
- **Edit:** comes with the mechanics.
- **Answer:** Stays. It comes with how the two ways of working are built, which the design fixed before any text was written.

**6. K over M** · `mechanics`
- **What:** K chooses the number and size of its tasks. M's items are derived from its declarations.
- **Weight:** medium, because many small items mean more sessions, more cost and more risk in the 90-minute change stage.
- **Edit:** comes with the mechanics.
- **Answer:** Stays. It comes with how the two ways of working are built, which the design fixed before any text was written.

**7. K over M** · `text`
- **What:** K is told what a good unit is: "A task is one operation, or a few that belong together" (build prepare, 2). M has only "Aim at about four to eight rules in an item".
- **Weight:** small, because the framework partly decides the unit for M.
- **Edit:** add to M: "An item is one operation, or a part of one that stands alone", or cut K's phrase.
- **Answer:** Stays, and it goes against the framework: it, and not the text, decides what an item is.

**8. K over M** · `text`
- **What:** K has "Each code file belongs to one task only" (build prepare, 2) and "Each code file keeps one owner" (change prepare, 5). M has neither.
- **Weight:** medium if M's items can share a file, because a later item may then damage an earlier one.
- **Edit:** add to M: "Give each item its own file where the framework allows it."
- **Answer:** Stays. Several items may share a file in the framework, and the sessions run one at a time.

**9. K over M** · `text`
- **What:** K has "Two tasks that write the same file must depend one on the other" (change prepare, both second looks). M has no equivalent.
- **Weight:** small, because tasks run one at a time and only the order is at stake.
- **Edit:** add the sentence to M, for items.
- **Answer:** Stays, for the reason of number 8: in F the dependencies come from the declarations.

**10. K over M** · `text`
- **What:** K's task must hold "The files Haiku writes, and those it must read first" (build and change prepare). M's list has no reading list.
- **Weight:** medium, because Haiku may otherwise miss the helpers and types it should use.
- **Edit:** add to M: "The files it must read first."
- **Answer:** Stays, and it goes against the framework. The role that the framework gives to its Haiku forbids it, and we did not write a way around the role.

**11. K over M** · `text`
- **What:** K asks for "Each function, with its path and signature". M asks only what each function reads, writes and calls.
- **Weight:** small, because M's packet already carries the declaration. The paths of called functions may still be missing.
- **Edit:** add to M: "with the path and signature of each function it must call".
- **Answer:** Fixed. F now asks for the paths and signatures of the functions that the item must call.

**12. K over M** · `text`
- **What:** K's sample check runs earlier tests too: `check: bun test ./checks/01-name.test.ts ./checks/02-name.test.ts ./checks/03-name.test.ts`. This teaches regression checks by example.
- **Weight:** medium, because Haiku gets a correction when it breaks a dependency. In M, "Failing tests of other items do not fail it."
- **Edit:** show only the task's own test in K's example.
- **Answer:** Stays. It comes with how the two ways of working are built, which the design fixed before any text was written.

**13. M over K** · `mechanics`
- **What:** the reverse side of 12. An M item cannot fail because of another item's bad test, but a K task with cumulative checks can.
- **Weight:** small, because a dependency must already have passed its own check.
- **Edit:** comes with the mechanics.
- **Answer:** Stays. It comes with how the two ways of working are built, which the design fixed before any text was written.

**14. M over K** · `mechanics`
- **What:** M's check fails "if an ID the item must cover has no passing test". In K, a rule with no test passes unnoticed.
- **Weight:** large, because it is an automatic guard against forgotten tests, for every rule that has an ID.
- **Edit:** comes with the mechanics. K could be told to list the test of each rule number in `docs/rules.md`.
- **Answer:** Stays. It comes with how the two ways of working are built, which the design fixed before any text was written.

**15. M over K** · `mechanics`
- **What:** M has a tool that validates its plan: "`bun run agentic status` reports no error". K must check names and circles by eye.
- **Weight:** small to medium, because one wrong name in K's `depends:` blocks a whole chain.
- **Edit:** comes with the mechanics, or give K a small script that checks the plan.
- **Answer:** Stays: it comes with the framework. P is told to check the names and the circles by reading.

**16. K over M** · `mechanics`
- **What:** one malformed proposal or a syntax error in a domain file "stops every item". K has only the type-error risk, which M shares.
- **Weight:** medium, because it is rare but would stop everything.
- **Edit:** comes with the mechanics.
- **Answer:** Stays. It comes with how the two ways of working are built, which the design fixed before any text was written.

**17. M over K** · `text`
- **What:** M is warned about traps in its tool: "With no test file at all in the project, `status` reports an error of collection" and "`agentic.config.ts` has `modules: []`: fill in the modules" (build prepare).
- **Weight:** small as a net gain, because K does not have these traps.
- **Edit:** move both to the skill, or fill in the configuration beforehand.
- **Answer:** Stays. These are facts of the tool, and each one is a danger that P does not have. The text gives no way around them.

**18. K over M** · `text`
- **What:** K knows the limits of its check: "without network, for at most 2 minutes". M is told no limit for `verify`.
- **Weight:** small, because these tests should be fast.
- **Edit:** state M's limit, if it has one.
- **Answer:** Fixed. F now has the same two limits.

**19. M over K** · `text` (a gap in K)
- **What:** K is never told that a task file may have at most 100 KiB.
- **Weight:** small, because few files would come near it.
- **Edit:** add the limit to K's "How the tasks run".
- **Answer:** Fixed. P now has the limit.

**20. K over M** · `text`
- **What:** K puts tests "in `checks/`, outside `src/`, so that Haiku cannot alter them". M is told only that Haiku can write "any `*.test.ts`", with no warning of what follows.
- **Weight:** medium, because M's Sonnet may trust tests that Haiku has weakened.
- **Edit:** add to M's second look: "Haiku may have altered tests: compare them with the requirements."
- **Answer:** Fixed in part: F now says, wherever it speaks of tests, that Haiku can also write in them.

**21. K over M** · `mechanics`
- **What:** the protection itself. K's Haiku cannot change the tests that judge it, and M's Haiku can.
- **Weight:** medium to large, because a weak model under a failing check may bend the test.
- **Edit:** comes with the mechanics, or undo M's changes to existing tests.
- **Answer:** Stays. It comes with how the two ways of working are built, which the design fixed before any text was written.

**22. M over K** · `mechanics`
- **What:** the reverse side of 21. M's Haiku can repair a wrong test or add a missing one, but K's cannot.
- **Weight:** small to medium, because it can save an item that would otherwise stay unfinished.
- **Edit:** comes with the mechanics.
- **Answer:** Stays. It comes with how the two ways of working are built, which the design fixed before any text was written.

**23. M over K** · `mechanics`
- **What:** M's Sonnet can preview most of the brief: "Read each item as Haiku will receive it (`bun run agentic packet <ID>`...)".
- **Weight:** small, because K's Sonnet can simply reread its own task file.
- **Edit:** comes with the mechanics.
- **Answer:** Stays. It comes with how the two ways of working are built, which the design fixed before any text was written.

**24. K over M** · `mechanics`
- **What:** K's Haiku gets one text by one author. M's gets a role, a packet and criteria from several sources, besides the prompt.
- **Weight:** small to medium, because repetition and conflict between parts confuse a weak model.
- **Edit:** comes with the mechanics.
- **Answer:** Stays. It comes with how the two ways of working are built, which the design fixed before any text was written.

**25. K over M** · `text`
- **What:** M mentions only the role "`references/executor-domain.md` (for the domain layer)" and says nothing of items in other layers.
- **Weight:** small, because Sonnet may wonder whether items outside the domain are allowed.
- **Edit:** say which role other layers get, or that every item must be in the domain.
- **Answer:** Fixed. F now says that items of other layers get a similar role.

**26. K over M** · `text`
- **What:** K says plainly that Haiku "can read the project". M says "That role says what it may read", so Sonnet must look it up.
- **Weight:** small, because a wrong guess leaves needed information out of an item.
- **Edit:** state in M what Haiku may read.
- **Answer:** Stays, and it goes against the framework: the role says what may be read, and the text sends to it.

**27. M over K** · `text`/`mechanics`
- **What:** M's build texts speak of "archived proposals", and its toolkit is made for specifications that evolve. This may hint that a change will come, which the build texts must not do.
- **Weight:** small, because the hint is indirect.
- **Edit:** say "the archived proposal" in build prepare, and check the skill for sections on change.
- **Answer:** Fixed in the first text of the building stage. The skill itself speaks of changing a system, and nobody may alter it: a hint may remain there.

**28. K over M** · `text`
- **What:** K names the marker for an unfinished body: 'a body that only throws "not implemented"'. M says "a pending body, as the skill says", but its Haiku is told to leave no "not implemented", which may not match the real marker.
- **Weight:** small, because the check would normally fail on a pending body.
- **Edit:** add "or pending body" to M's work text.
- **Answer:** Stays. The body that the framework leaves pending is a call to `notImplemented()`, and both Haikus are told to leave no "not implemented".

#### B. K against M: `work`

**29. K over M** · `text`
- **What:** K has "If the task leaves a point open, look it up in `docs/requirements.md`" (build work, 4). M has no such step.
- **Weight:** large, because it lets Haiku recover a rule that Sonnet stated badly, instead of guessing or answering "blocked".
- **Edit:** add the step to M, and make sure the role allows that reading.
- **Answer:** Stays, and it goes against the framework. The role that the framework gives to its Haiku forbids it, and we did not write a way around the role.

**30. K over M** · `text`
- **What:** the change version: "look in `docs/change.md` first, then in `docs/requirements.md`. Where they differ, `docs/change.md` holds" (change work, 6). M lacks it.
- **Weight:** medium to large, because old and new rules are easiest to confuse here.
- **Edit:** add the same step to M.
- **Answer:** Stays, and it goes against the framework. The role that the framework gives to its Haiku forbids it, and we did not write a way around the role.

**31. K over M** · `text`
- **What:** K's Haiku must read `src/contract.ts` before writing (work, 1). M's reads "the item's file, and the tests that cover the IDs".
- **Weight:** medium, because names, optional fields and error codes are there. The packet may carry part of them.
- **Edit:** add `src/contract.ts` to M's step 1.
- **Answer:** Stays, and it goes against the framework. The role that the framework gives to its Haiku forbids it, and we did not write a way around the role.

**32. K over M** · `text`
- **What:** K's Haiku is also told to read "the files the task names" (work, 1). M's is not sent to any neighbouring file.
- **Weight:** small to medium, because it affects the correct use of shared functions.
- **Edit:** add to M: "and the files of the functions it calls".
- **Answer:** Stays, and it goes against the framework. The role that the framework gives to its Haiku forbids it, and we did not write a way around the role.

**33. K over M** · `text`
- **What:** K has "Keep the names and signatures already there, because other files call them" (work, 2). M has no equivalent.
- **Weight:** medium, because a changed signature can cause a type error that fails every item.
- **Edit:** add the sentence to M, with "unless the item says otherwise" in the change text.
- **Answer:** Stays: the role of F already says it ("Keep imports, signatures, decorators").

**34. K over M** · `text`
- **What:** K orders "Write only the files that the task gives you". M only states that other writing "is undone".
- **Weight:** small, because the script enforces M's limit anyway.
- **Edit:** add the order to M.
- **Answer:** Stays: the brief of F already says which file may be altered, and the script undoes the rest.

**35. M over K** · `mechanics`
- **What:** M's Haiku cannot damage another domain file, because the script undoes it. K's can write almost anywhere under `src/`.
- **Weight:** small to medium, because it prevents silent damage to finished work.
- **Edit:** comes with the mechanics.
- **Answer:** Stays. It comes with how the two ways of working are built, which the design fixed before any text was written.

**36. K over M** · `mechanics`
- **What:** the reverse side of 35. K's Haiku is able to repair a small fault in shared code, though its text discourages it. M's cannot.
- **Weight:** small, because it needs Haiku to go against its text.
- **Edit:** comes with the mechanics.
- **Answer:** Stays. It comes with how the two ways of working are built, which the design fixed before any text was written.

**37. K over M** · `text`
- **What:** K has a full paragraph for wrong tests: "If a test plainly contradicts the words of a rule... Write the code as the rule says, then answer `{"status":"blocked"}`, naming the test and the rule" (both work texts). M has none.
- **Weight:** medium, because it keeps the right code and tells Sonnet which test is wrong. The role may cover this for M.
- **Edit:** add the paragraph to M.
- **Answer:** Fixed after the third reading: F has the paragraph now.

**38. M over K** · `text`
- **What:** the possible harm of that paragraph. A weak model may use it too early, and "blocked" gets no correction and stops dependent tasks.
- **Weight:** small, because the text warns "Never do this for a test that is only hard to pass."
- **Edit:** the same as 37.
- **Answer:** Equal since the third reading: both have the paragraph, with its last sentence against early use.

**39. K over M** · `text`
- **What:** K says "Correct the code until both pass". M adds "or until the brief tells you to stop" (work, checks step).
- **Weight:** small to medium, because M may give up earlier, although this can save money.
- **Edit:** remove the clause and the stop rule in the brief, or give K the same limit.
- **Answer:** Stays, and it goes against the framework. The role that the framework gives to its Haiku forbids it, and we did not write a way around the role.

**40. K over M** · `text`
- **What:** K's Haiku finds its tests in the `check:` line. M's must find "the tests that cover the IDs of the item".
- **Weight:** small, because it costs a search and may miss a file.
- **Edit:** have the brief print the test paths.
- **Answer:** Stays, and it goes against the framework: its Haiku has to look for the tests by their IDs.

**41. K over M** · `text`
- **What:** K looks for the old rule "in every function of your files". M looks "in all the code of your item" (change work, 4), which may be a single function.
- **Weight:** small to medium, because an old rule may survive elsewhere in the same file.
- **Edit:** write "in the whole file of your item" in M.
- **Answer:** Stays, and it goes against the framework. The role that the framework gives to its Haiku forbids it, and we did not write a way around the role.

**42. M over K** · `text`
- **What:** M's Haiku is told how to settle conflicting instructions: "The acceptance criteria come newest first: where two disagree, the newest holds" (change work, 4).
- **Weight:** small, because K's rewritten task files should hold no such conflict.
- **Edit:** comes with the mechanics.
- **Answer:** Stays. Only F can have old criteria beside new ones, so only F needs the sentence.

#### C. K against M: `second look`, `redo` and `change prepare`

**43. K over M** · `text` (a gap in M)
- **What:** M's build second look asks for corrections "with a new proposal", but does not say that criteria arrive newest first or that the newest holds. Only the change texts say it.
- **Weight:** small to medium, because Sonnet may not know how its correction will be read.
- **Edit:** copy the two sentences into M's build second look.
- **Answer:** Fixed. F now has the two sentences there.

**44. K over M** · `text` (a gap in M)
- **What:** M's build work text is used again in redo, when two proposals may disagree, but it does not tell Haiku that the newest holds.
- **Weight:** medium, because Haiku could follow the very criterion that was corrected.
- **Edit:** add the "newest holds" sentence to M's build work text.
- **Answer:** Already so: the script puts "Newest change first. Where two disagree, the newest holds." above those criteria.

**45. K over M** · `mechanics`
- **What:** M's archived criteria keep reaching Haiku with old rules or old defects in them. K rewrites its file, so that "No old rule remains in any task file".
- **Weight:** medium, because the survival of old rules is a named danger of the change stage.
- **Edit:** comes with the mechanics, or send only criteria still in force.
- **Answer:** Stays. It comes with how the two ways of working are built, which the design fixed before any text was written.

**46. K over M** · `text`
- **What:** K has one fixed place for a defect: 'Just under `depends:` and `check:`, write a section "What is wrong now"'. M offers "its declarations and criteria, with a new proposal, its tests, or a comment in its file".
- **Weight:** medium, because Haiku may overlook a defect in a scattered place.
- **Edit:** give M one fixed place, such as a comment above the function.
- **Answer:** Fixed after the third reading: the place is the criteria of a new proposal.

**47. K over M** · `text`
- **What:** the same in change prepare. K wants a section "What to do now" at the top of the task, and M wants it anywhere "In what reaches Haiku".
- **Weight:** small to medium, because the order to alter existing code is less visible in M.
- **Edit:** the same as 46.
- **Answer:** Fixed after the third reading, as number 46.

**48. M over K** · `text`
- **What:** M is taught a way around its own tool: use "a comment in its file" to pass on what a declaration cannot hold.
- **Weight:** small, because it only makes up for a limit that K does not have.
- **Edit:** comes with the mechanics.
- **Answer:** Reduced: a comment in the file is now only something that "may also help".

**49. M over K** · `mechanics`
- **What:** an M item broken by later work becomes unfinished again and reruns by itself. In K, `work/results.md` still says "finished".
- **Weight:** medium, because K's Sonnet must find the break and list it.
- **Edit:** comes with the mechanics, or have the script rerun K's checks before the second look.
- **Answer:** Stays. It comes with how the two ways of working are built, which the design fixed before any text was written.

**50. K over M** · `text`
- **What:** K is warned of this: "a later task may have broken it" (second look). M says only that the "check passes".
- **Weight:** small, because the warning makes up for 49.
- **Edit:** none needed. Remove it only if 49 is removed.
- **Answer:** Stays: it is the other side of number 49, a fact of P.

**51. M over K** · `mechanics`
- **What:** M sees the state of all items with `bun run agentic status`. K must run "the check of every task" one by one.
- **Weight:** small, because it costs some calls and invites skipping.
- **Edit:** comes with the mechanics, or tell K that `bun test` runs all the tests.
- **Answer:** Stays. It comes with how the two ways of working are built, which the design fixed before any text was written.

**52. K over M** · `mechanics`
- **What:** each M correction to a declaration needs a proposal and `bun run agentic compile`. K edits a text file.
- **Weight:** small to medium, because it adds a way to fail at the last chance to correct.
- **Edit:** comes with the mechanics.
- **Answer:** Stays. It comes with how the two ways of working are built, which the design fixed before any text was written.

**53. M over K** · `text`
- **What:** M's change texts give an extra warning: "A rule that is altered and keeps its ID leaves its item finished."
- **Weight:** small, because both teams already read that a finished task or item reruns only if `work/redo.txt` names it.
- **Edit:** comes with the mechanics.
- **Answer:** Stays: a fact of the framework, and a danger that P does not have in that form.

#### D. L and N against K and M

**54. L/N over K/M** · `mechanics`, repeated in the `text`
- **What:** the second look of L/N corrects code directly. K/M must "leave the other rules to Haiku", even for a one-line mistake.
- **Weight:** large, because every defect found must pass through another text and a weaker model.
- **Edit:** let Sonnet correct rules in the second look, or "comes with the mechanics".
- **Answer:** Stays. It comes with how the two ways of working are built, which the design fixed before any text was written.

**55. L/N over K/M** · `mechanics`
- **What:** the last session of L/N can run everything and fix it. In K/M, Haiku's redo is last and nobody checks the whole.
- **Weight:** medium to large, because late breakage stays.
- **Edit:** comes with the mechanics.
- **Answer:** Stays. It comes with how the two ways of working are built, which the design fixed before any text was written.

**56. L/N over K/M** · `mechanics`
- **What:** no handover. The model that reads the requirements writes the code, and nothing is lost through task texts.
- **Weight:** large for rules that cross areas.
- **Edit:** comes with the mechanics.
- **Answer:** Stays. It comes with how the two ways of working are built, which the design fixed before any text was written.

**57. L/N over K/M** · `mechanics`
- **What:** no unfinished tasks or blocked chains. In K/M, one failure stops everything that depends on it.
- **Weight:** medium, because a failure near the base can cost many rules.
- **Edit:** comes with the mechanics.
- **Answer:** Stays. It comes with how the two ways of working are built, which the design fixed before any text was written.

**58. L/N over K/M** · `text`
- **What:** "Expect to find some" (both second looks). K/M have no such expectation.
- **Weight:** small to medium, because it pushes the reviewer against easy approval.
- **Edit:** add it to K/M.
- **Answer:** Fixed. The texts of the four teams that have the step now say it in the same words.

**59. L/N over K/M** · `text`
- **What:** "Passing tests do not prove that a rule is obeyed. Only the words of the requirements decide" (second look). K/M say only that tests "may share the mistakes of the code".
- **Weight:** small, because the idea is there but weaker.
- **Edit:** add both sentences to K/M.
- **Answer:** Fixed. The texts of the four teams that have the step now say it in the same words.

**60. L/N over K/M** · `text`
- **What:** a second reading right after the list: "read the requirements again at once, against the list, and add what you missed" (all four texts). K/M never ask for it at that point.
- **Weight:** medium, because a rule missing from the list is missing from everything after it.
- **Edit:** add the sentence to K/M's four Sonnet texts.
- **Answer:** Fixed. The texts of the four teams that have the step now say it in the same words.

**61. L/N over K/M** · `text`
- **What:** a last pass in the second look: "Read `docs/requirements.md` a last time, sentence by sentence, with the code open." K/M's second looks have none.
- **Weight:** medium, because it is a separate net for forgotten rules.
- **Edit:** add this step to K/M's second looks.
- **Answer:** Fixed. The texts of the four teams that have the step now say it in the same words.

**62. L/N over K/M** · `text`
- **What:** in change prepare, L/N reread both documents at the end. K/M check only that "Every sentence of `docs/change.md` leads to something".
- **Weight:** small to medium, because old rules get less protection in K/M.
- **Edit:** add `docs/requirements.md` to K/M's final check.
- **Answer:** Fixed. The texts of the four teams that have the step now say it in the same words.

**63. L/N over K/M** · `text`
- **What:** how to use two lists: "A rule that only your list has is a suspect" and "Where the two understand a rule differently, read the sentence again and decide" (second look). K/M only say to read one against the other and to place lost rules.
- **Weight:** small to medium, because it exposes misreadings as well as gaps.
- **Edit:** add both sentences to K/M.
- **Answer:** Fixed. The texts of the four teams that have the step now say it in the same words.

**64. L/N over K/M** · `text`
- **What:** a fuller rule list. Each rule has its copied words, its error code and "what happens on the exact value of its limit" (build prepare, 1). K/M's list asks for less.
- **Weight:** small, because K/M ask for much of this later, in the task or item.
- **Edit:** add these points to K/M's step 1.
- **Answer:** Fixed. The texts of the four teams that have the step now say it in the same words.

**65. L/N over K/M** · `text`
- **What:** a step of its own for crossing areas: "Write tests in which a rule of one area acts on an operation of another" (build prepare, 4). K/M only say to test such a rule "in the last of them".
- **Weight:** medium, because the areas depend on each other.
- **Edit:** add an explicit cross-area test step to K/M.
- **Answer:** Fixed. The texts of the four teams that have the step now say it in the same words.

**66. L/N over K/M** · `text`
- **What:** a written trace: "write the file, the function and the test name beside the rule" (prepare). K/M only note the owning task or item, or "ok".
- **Weight:** small to medium, because having to name the lines exposes missing code.
- **Edit:** ask K/M's second look to note file, function and test.
- **Answer:** Fixed. The texts of the four teams that have the step now say it in the same words.

**67. L/N over K/M** · `text`
- **What:** a check of the finished code against the watch list inside prepare: "take each operation through the watch list above". K/M's Haiku never gets the watch list and has only the shorter coding list.
- **Weight:** small, because K/M's Sonnet does this in the second look.
- **Edit:** comes with the mechanics, or add the relevant lines to the work texts.
- **Answer:** Fixed after the third reading: the block "How to write the code" now has the points it lacked.

**68. L/N over K/M** · `text`
- **What:** review tests stay in `src/review.test.ts`. K/M use "a temporary script or test, which you delete at the end".
- **Weight:** medium, because K/M lose regression tests that would help in redo and in the change.
- **Edit:** tell K/M to keep the passing review tests.
- **Answer:** Fixed. The texts of the four teams that have the step now say it in the same words.

**69. L/N over K/M** · `text`
- **What:** "do not count on it to find what you missed" (prepare). K/M are told that a review follows, without this caution.
- **Weight:** small, because it affects only effort.
- **Edit:** add the clause to K/M.
- **Answer:** Fixed. The texts of the four teams that have the step now say it in the same words.

**70. L/N over K/M** · `text`
- **What:** "Follow the steps in order and do not skip any" (prepare) and "Follow the steps in order" (second look). K/M's Sonnet texts lack both.
- **Weight:** small, because numbered steps already suggest order.
- **Edit:** add the sentence to K/M.
- **Answer:** Fixed. The texts of the four teams that have the step now say it in the same words.

**71. L/N over K/M** · `text`
- **What:** a stricter ending: "You are done only when..." and "Run the three now, even if they passed before." K/M have a "Before you finish" list, without the order to run everything again.
- **Weight:** small, because K/M's list is long and clear too.
- **Edit:** add "Run them now, even if they passed before" to K/M.
- **Answer:** Fixed. The texts of the four teams that have the step now say it in the same words.

**72. L/N over K/M** · `text`
- **What:** "If `docs/change.md` alters only part of a rule, the rest of that rule still holds" (change prepare, 2). K/M say only that the old rule holds where the change is silent.
- **Weight:** medium, because partly altered rules are easy to lose.
- **Edit:** add the sentence to K/M's change texts.
- **Answer:** Fixed. The texts of the four teams that have the step now say it in the same words.

**73. L/N over K/M** · `text`
- **What:** for each altered rule, "write the old rule and the new one" (change prepare, 2). K/M only mark it *altered*.
- **Weight:** small, because the pair makes the old rule easier to hunt.
- **Edit:** add it to K/M.
- **Answer:** Fixed. The texts of the four teams that have the step now say it in the same words.

**74. L/N over K/M** · `text`
- **What:** "search the whole of `src/` for the old one (constants, conditions, helpers, reads, tests) and replace it everywhere" (change prepare, 4). In K/M, prepare has no such search, and Haiku looks only in its own part.
- **Weight:** medium, because an old rule in a file with no listed task is found only in the second look.
- **Edit:** add this search to K/M's change prepare.
- **Answer:** Fixed. The texts of the four teams that have the step now say it in the same words.

**75. L/N over K/M** · `text`
- **What:** protection of old tests: "normally the code is wrong, not the test. Never delete a test or alter its expected value only to make it pass" (change prepare, 5).
- **Weight:** small for K and medium for M, whose Haiku can alter tests.
- **Edit:** add it to K/M's change prepare and to M's work texts.
- **Answer:** Fixed. The texts of the four teams that have the step now say it in the same words.

**76. L/N over K/M** · `text`
- **What:** "Never copy the code's answer into a test to make it pass" (build prepare and second looks). K/M say only to take values from the documents.
- **Weight:** small, because the positive form covers most of it.
- **Edit:** add the sentence to K/M.
- **Answer:** Fixed. The texts of the four teams that have the step now say it in the same words.

**77. K/M over L/N** · `text`
- **What:** the block "How to write the code" is absent from L/N. It teaches points that their watch list leaves open, such as '"at least" includes it, "more than" and "before" do not' and "Return errors, never throw them".
- **Weight:** small for L and medium for N, because Haiku writes N's code without this help.
- **Edit:** add the block to L/N's prepare texts.
- **Answer:** Fixed: the points that S and H lacked are now in the watch list and in their steps.

**78. K/M over L/N** · `text`
- **What:** a warning against cheating the tests: "Do not write special cases that only satisfy the tests: write the rule" (work). L/N have no such line for code.
- **Weight:** small, because L/N write their own tests.
- **Edit:** the same as 77.
- **Answer:** Fixed. The texts of S and H have it now, in the same words as P and F.

**79. K/M over L/N** · `text`
- **What:** strong emphasis on validation: "Write all of it, each check with its error and its place in the order... including the values at the limit that must be accepted" (prepare).
- **Weight:** small to medium, because validation can touch every operation, and L/N have only the "Bad input" line.
- **Edit:** add a validation step with these words to L/N.
- **Answer:** Fixed. The texts of S and H have it now, in the same words as P and F.

**80. K/M over L/N** · `text`
- **What:** examples before code: each rule has a case where it acts and one where it does not, "with concrete values and exact results".
- **Weight:** small to medium, because concrete results force a precise reading before coding.
- **Edit:** ask L/N for one worked example per rule in `docs/rules.md`.
- **Answer:** Fixed. The texts of S and H have it now, in the same words as P and F.

**81. K/M over L/N** · `text`/`mechanics`
- **What:** tests are written before the code, by another model. In L/N the same session writes the code and then its tests.
- **Weight:** medium, because a misreading by the coder can be caught.
- **Edit:** tell L/N to write each area's tests before its code. The second model comes with the mechanics.
- **Answer:** Fixed. The texts of S and H have it now, in the same words as P and F.

**82. K/M over L/N** · `mechanics`
- **What:** the script checks each piece and gives Haiku a correction with the output of the failure. L/N must police themselves.
- **Weight:** medium for N and small for L, because a weaker model more often stops too early.
- **Edit:** comes with the mechanics.
- **Answer:** Stays. It comes with how the two ways of working are built, which the design fixed before any text was written.

**83. K/M over L/N** · `mechanics`
- **What:** each piece of code gets a fresh, short session on a few rules. L/N hold about 50 rules in one long session.
- **Weight:** medium for N and small for L, because long work weakens Haiku's attention more.
- **Edit:** comes with the mechanics.
- **Answer:** Stays. It comes with how the two ways of working are built, which the design fixed before any text was written.

**84. K/M over L/N** · `text`
- **What:** a test of clarity: "as someone who knows nothing else. Could they write the code exactly?" L/N have no equivalent check on their rule list.
- **Weight:** small, because L/N write for themselves.
- **Edit:** comes with the mechanics.
- **Answer:** Stays: it checks a handover, and S and H have none.

**85. K/M over N** · `text`
- **What:** K/M's Haiku gets a text made for a small job. N's Haiku gets L's long text, with no adaptation.
- **Weight:** medium, because N must keep many passes and rules in view.
- **Edit:** comes with the mechanics, since L and N must have the same text.
- **Answer:** Stays: the design gives S and H the same text, so that only the model differs between them.

**86. L over N, and K/M over N** · `mechanics`
- **What:** Sonnet reads, plans and reviews in L, K and M. In N, Haiku does it all.
- **Weight:** large, because the first reading and the review decide which rules are noticed.
- **Edit:** comes with the mechanics.
- **Answer:** Stays. It comes with how the two ways of working are built, which the design fixed before any text was written.

**87. L over K/M** · `mechanics`
- **What:** Sonnet writes all of L's code. In K/M, Haiku writes most of the rules.
- **Weight:** large, because the stronger model handles the hard interactions.
- **Edit:** comes with the mechanics.
- **Answer:** Stays. It comes with how the two ways of working are built, which the design fixed before any text was written.

**88. N over L and K/M; K/M possibly over L** · `mechanics`
- **What:** price. N uses only the cheaper model. K/M move the code to it, but pay for planning, handover and many sessions.
- **Weight:** large for N on cost, and uncertain between K/M and L.
- **Edit:** comes with the mechanics.
- **Answer:** Stays. It comes with how the two ways of working are built, which the design fixed before any text was written.

**89. L/N over K/M** · `mechanics`
- **What:** L/N have two sessions per stage. K/M have two long ones and many short ones in the same 180 or 90 minutes.
- **Weight:** medium in the change stage, because K/M's redo is the step most likely to find no time left.
- **Edit:** comes with the mechanics, or reserve time for redo.
- **Answer:** Stays: it comes with the design. P and F are told to leave time for what comes after.

#### Which team has the better texts

All in all, **L and N have the better texts**. They reread the sources more often, hunt old rules more widely, keep their review tests, and state more firmly when the work is done (60, 61, 68, 72, 74). Their main lacks are the coding advice and the stress on validation (77, 79). N gains less than L, because the same long text asks more of a weaker model.

**Between K and M, K has the better texts**, mostly in the work step. Its Haiku is sent to the contract and the requirements, told to keep signatures, and told what to do with a wrong test (29, 30, 31, 33, 37). M has more teaching material and stronger automatic checks (1, 2, 14, 49), but the last two come from its toolkit and not from its prompts.

The most useful edits for fairness are 29, 30, 31, 33, 37 and 44 for M, and 60, 61, 68, 72 and 74 for both K and M. My judgement of M is the least certain, because its skill and executor role may already close some of these gaps. They should be read before editing.

## Third reading

The texts after the second corrections. What it found was corrected in the published texts, and no reader has read them again since: only the final reviewer of the pull request.

I compared the texts only. I have not seen the M skill, its reference files or the executor role, so points that rest on them rely on your description. "A > B" means A gains over B. Where a point is partly text and partly mechanics, the edit concerns the text part.

### A. K against M

#### Build, prepare

**1. K > M, `text`.** K gets a full form of the handoff.
- **What:** "This is the form of a whole file, here `work/03-name.md`" (How the tasks run), with files, functions, order of checks, and "Acts / Does not act". M's text has no filled form and points to the skill.
- **Weight:** medium, because the form makes omissions visible in the document on which everything depends.
- **Edit:** add to M an equal form of one item's declaration, criteria and test title.
- **Answer:** Stays, and it goes against the framework: its samples are those of the skill.

**2. M > K, `mechanics`.** M has a skill, nine references and three sample skeletons.
- **What:** "First read `.claude/skills/agentic-ddd/SKILL.md` and the references" (opening). K has no comparable teaching on dividing and declaring a domain.
- **Weight:** medium, because it teaches a design method and shows examples.
- **Edit:** comes with the mechanics.
- **Answer:** Stays. It comes with how the two ways of working are built, which the design fixed before any text was written.

**3. K > M, `mechanics`.** M pays for reading the skill in every Sonnet session.
- **What:** the same sentence opens all four of M's Sonnet texts.
- **Weight:** medium for cost and small for obedience, because it uses tokens and minutes four times.
- **Edit:** comes with the mechanics. Naming the exact references for each step would reduce it.
- **Answer:** Stays. It comes with how the two ways of working are built, which the design fixed before any text was written.

**4. M > K, `text`.** Only M is told not to run the workers.
- **What:** "The script runs the items: do not start executors yourself" (opening). K is not told this.
- **Weight:** small, because K's Sonnet could try to launch or imitate Haiku, though its text describes the script.
- **Edit:** add to K "The script runs the tasks: do not start Haiku yourself."
- **Answer:** Fixed. P now has the sentence.

**5. K > M, `text`.** M serves two authorities.
- **What:** "Where the skill and this text disagree, this text holds" (opening). M must notice and settle conflicts, while K has one source.
- **Weight:** small, because the priority is stated, but finding the conflicts takes attention.
- **Edit:** list the known disagreements in M's text.
- **Answer:** Stays: we know of no disagreement to list. The sentence is there in case one shows up.

**6. K > M, `text`.** K has a clearer unit of work.
- **What:** "A task is one operation, or a few that belong together" (step 3). M has only "Aim at about four to eight rules in an item."
- **Weight:** small, because grouping by operation helps keep the checks in order.
- **Edit:** add the phrase to M, adapted to what an item can be.
- **Answer:** Stays, and it goes against the framework: it, and not the text, decides what an item is.

**7. K > M, `text`.** K has a file ownership rule.
- **What:** "Each code file belongs to one task only" (step 3). M has no equivalent and is not told whether two items may share a file.
- **Weight:** small, because M's toolkit limits writing anyway.
- **Edit:** add to M one sentence on how items and files correspond.
- **Answer:** Stays, and it goes against the framework. Several items may share a file, and nothing in the text of F says so.

**8. K > M, `mechanics`.** K chooses the number and size of tasks freely.
- **What:** M's items are "those the toolkit derives from the declarations", yet its text asks for a size it only partly controls.
- **Weight:** medium, because many small items mean more sessions, cost and time.
- **Edit:** comes with the mechanics. M could be told how to merge or split items.
- **Answer:** Stays. It comes with how the two ways of working are built, which the design fixed before any text was written.

**9. K > M, `mechanics`.** K controls the running order through file names.
- **What:** "Tasks run in the order of their names", against M's "in the order of that list".
- **Weight:** small, because dependencies settle most of the order in both.
- **Edit:** comes with the mechanics.
- **Answer:** Stays. It comes with how the two ways of working are built, which the design fixed before any text was written.

**10. K > M, `text`.** M compiles last.
- **What:** "**9. Run `bun run agentic compile`.** It archives the proposal" comes after all the other work. K's task files are usable as soon as each is saved.
- **Weight:** medium to large, because a cut session may leave M's proposal unarchived, and declaration errors may surface late.
- **Edit:** tell M to compile after the first item and again after each group.
- **Answer:** Stays. The criteria of a proposal not yet archived already reach Haiku inside the packet, so a session cut before the last step does not lose them.

**11. K > M, `mechanics`.** One mistake can stop all of M.
- **What:** "A syntax error in one domain file, or one malformed proposal, stops every item." K shares only the typecheck danger.
- **Weight:** medium, because it is rare but total.
- **Edit:** comes with the mechanics. The warning is already there.
- **Answer:** Stays. It comes with how the two ways of working are built, which the design fixed before any text was written.

**12. M > K, `text`.** M's plan has a machine check before the end.
- **What:** "`bun run agentic status` reports no error" (Before you finish). K must see by eye that "Every name in `depends:` exists, there are no circles".
- **Weight:** small to medium, because a wrong name in K makes a task wait for ever.
- **Edit:** tell K to write and run a short script that checks names and circles.
- **Answer:** Stays. It comes with how the two ways of working are built, which the design fixed before any text was written.

**13. M > K, `text`.** K's build prepare does not ask it to run each `check:`.
- **What:** its finish says only "Run `bun run typecheck`, `bun test` and `bun run smoke`". K's later Sonnet texts add "the check of every task". M's check command is ready-made.
- **Weight:** medium, because a wrong path in a `check:` line fails a task whatever Haiku writes.
- **Edit:** add "and the check of every task" to K's build prepare.
- **Answer:** Fixed. P must now run the check of every task there.

**14. M > K, `mechanics`.** M's check is standard and K's is written by Sonnet.
- **What:** `verify --item <ID>` against "`check:` takes one shell command".
- **Weight:** small to medium, because K's check can be too weak or wrong.
- **Edit:** comes with the mechanics.
- **Answer:** Stays. It comes with how the two ways of working are built, which the design fixed before any text was written.

**15. M > K, `mechanics`.** The toolkit enforces test coverage.
- **What:** verify fails "if an ID the item must cover has no passing test". K relies on "so that a rule with no test shows".
- **Weight:** medium, because a declared rule cannot silently go untested.
- **Edit:** comes with the mechanics. K could check by script that each rule number appears in a test name.
- **Answer:** Stays. It comes with how the two ways of working are built, which the design fixed before any text was written.

**16. K > M, `text`.** K's sample check also runs the tests of earlier tasks.
- **What:** "`check: bun test ./checks/01-name.test.ts ./checks/02-name.test.ts ./checks/03-name.test.ts`" (form). In M, "Failing tests of other items do not fail it."
- **Weight:** medium, because a break in a dependency is caught at once.
- **Edit:** remove 01 and 02 from K's form. M's side comes with the mechanics.
- **Answer:** Stays: it is how the author of P chose to protect finished work, and the item itself says it has a price (number 17).

**17. M > K, `text`.** The same example can also hurt K.
- **What:** a wrong or failing test of task 01 can fail task 03, whose Haiku is told to write only its own files.
- **Weight:** small to medium, because one wrong test can spread to several tasks.
- **Edit:** the same as in 16, or tell K when to include dependency tests.
- **Answer:** Stays, as number 16.

**18. K > M, `mechanics`.** K's tests are protected.
- **What:** "in `checks/`, outside `src/`, so that Haiku cannot alter them", against "Haiku can also write in these files" (The tests).
- **Weight:** medium to large, because M's Haiku can weaken the test that judges it.
- **Edit:** comes with the mechanics. See 31 for the missing warning.
- **Answer:** Stays. It comes with how the two ways of working are built, which the design fixed before any text was written.

**19. M > K, `mechanics`.** M's Haiku can repair a wrong test or add one to its check.
- **What:** it can write "any `*.test.ts`". K's Haiku cannot touch `checks/`.
- **Weight:** small to medium, because one wrong test does not have to block the item.
- **Edit:** comes with the mechanics.
- **Answer:** Stays. It comes with how the two ways of working are built, which the design fixed before any text was written.

**20. K > M, `text`.** K has a stricter rule on black-box tests.
- **What:** "Call only the operations of `createApp()`" against M's "Call the operations through `createApp()`" (The tests, and both second looks).
- **Weight:** small, because M's version leaves more room for tests of internals.
- **Edit:** use the same sentence in both.
- **Answer:** Stays. In F an item needs a passing test for each of its IDs, and an ID is not always an operation of `createApp()`. The sentence of F is a little weaker for that reason.

**21. K > M, `text`.** K is told exactly where the tests go.
- **What:** "one file per task in `checks/`" against "Write one file per item", with no place given.
- **Weight:** small, because the skill may supply it.
- **Edit:** give M a folder and a naming pattern.
- **Answer:** Stays, and it goes against the framework: the skill says where tests go.

**22. K > M, `text`.** K must list what Haiku reads first.
- **What:** "The files Haiku writes, and those it must read first" (What each task file holds). M lists no such files, since its role limits reading.
- **Weight:** small to medium, because context reaches K's Haiku even when Sonnet describes it poorly.
- **Edit:** comes with the mechanics.
- **Answer:** Stays, and it goes against the framework. The role that the framework gives to its Haiku forbids it, and we did not write a way around the role.

**23. K > M, `text`.** M is not warned that Haiku may change only the inside of a body.
- **What:** M is told that Haiku "can write only the item's file", but not that the role forbids changes outside the body and asks for the same number of lines.
- **Weight:** medium, because a missing import, helper or type in the skeleton could leave Haiku stuck.
- **Edit:** add to M "Haiku may change only the inside of the body: put in the file every import, type and helper it needs."
- **Answer:** Fixed. F now states the fact, with no advice.

**24. K > M, `text`.** M's build text names fewer channels to Haiku.
- **What:** "In its declarations and its criteria, which reach Haiku" (What each item holds). M's change text adds "its tests, or a comment in its file".
- **Weight:** small, because M may not think of a comment for what fits nowhere else.
- **Edit:** use the longer list in M's build text.
- **Answer:** Fixed. F now has the longer list there too.

**25. K > M, `mechanics`.** K has a larger and simpler handoff limit.
- **What:** "at most 100 KiB" for the task file against "more than about 20,000 tokens" for M's whole brief.
- **Weight:** small, because either should be enough for four to eight rules.
- **Edit:** comes with the mechanics.
- **Answer:** Stays. It comes with how the two ways of working are built, which the design fixed before any text was written.

**26. M > K, `text`.** M can view the handoff as the toolkit makes it.
- **What:** "Read each item as Haiku will receive it (`bun run agentic packet <ID>`…)" (Before you finish). K rereads its own file and the files it names.
- **Weight:** small, because K's file already is the handoff.
- **Edit:** comes with the mechanics.
- **Answer:** Stays. It comes with how the two ways of working are built, which the design fixed before any text was written.

**27. K > M, `text`.** M has more set-up duties.
- **What:** "`agentic.config.ts` has `modules: []`: fill in the modules", plus the proposal, `covers`, compile and status.
- **Weight:** small to medium, because each is a possible error unrelated to the rules.
- **Edit:** comes with the mechanics. Filling in the configuration beforehand would remove one.
- **Answer:** Stays. It comes with how the two ways of working are built, which the design fixed before any text was written.

#### Build, work

**28. K > M, `text`.** K's Haiku may consult the source.
- **What:** "If the task leaves a point open, look it up in `docs/requirements.md`" (step 4). M has no such step, and its role says to return the item when information is missing.
- **Weight:** medium to large, because K's Haiku can recover from an omission by Sonnet.
- **Edit:** remove step 4 from K. Adding it to M would conflict with the fixed role.
- **Answer:** Stays, and it goes against the framework. The role that the framework gives to its Haiku forbids it, and we did not write a way around the role.

**29. K > M, `text`.** K's Haiku reads more before writing.
- **What:** "read `src/contract.ts`, the files the task names, the files you will write, and the tests" (step 1), against M's item file and tests.
- **Weight:** medium, because exact types and neighbouring code prevent mismatches.
- **Edit:** comes with the mechanics for domain items. For other layers, let M read the contract.
- **Answer:** Stays, and it goes against the framework. The role that the framework gives to its Haiku forbids it, and we did not write a way around the role.

**30. M > K, `mechanics`.** M's Haiku reads less.
- **What:** the role limits domain items to "the packet, the item's file and the tests".
- **Weight:** small for cost, because each session is shorter and more focused.
- **Edit:** comes with the mechanics.
- **Answer:** Stays. It comes with how the two ways of working are built, which the design fixed before any text was written.

**31. K > M, `text`.** M's Haiku is not warned against changing tests to pass.
- **What:** M's work texts say "Do not write special cases that only satisfy the tests", but not "do not alter an expected value". K's cannot alter Sonnet's tests.
- **Weight:** medium to large, because a weak model under a failing check may edit the test.
- **Edit:** add to M "Never alter an existing test to make it pass, unless it contradicts the words of the rule."
- **Answer:** Fixed. F now has "Never alter an expected value of a test that was already there only to make it pass."

**32. K > M, `text`.** K has a procedure for a wrong test.
- **What:** "If a test plainly contradicts the words of a rule… answer `{"status":"blocked"}`, naming the test and the rule" (last paragraph). M has nothing on the case.
- **Weight:** medium, because the right code survives and Sonnet gets a precise diagnosis.
- **Edit:** add to M "correct the test from the words of the rule and say so", or the same paragraph.
- **Answer:** Fixed. F now has the same paragraph.

**33. M > K, `text`.** That paragraph also gives K's Haiku a way to give up.
- **What:** "blocked" gets no correction and stops the dependent tasks.
- **Weight:** small, because the text forbids it for a test "that is only hard to pass".
- **Edit:** the same as in 32.
- **Answer:** Equal now: both have the paragraph.

**34. K > M, `text`.** K's Haiku is told to persist.
- **What:** "Correct the code until both pass" (step 5), against M's "or until the brief tells you to stop" (step 4), which the role sets at two corrections without progress.
- **Weight:** small to medium, because K may solve harder failures in the session.
- **Edit:** comes with the mechanics.
- **Answer:** Stays, and it goes against the framework. The role that the framework gives to its Haiku forbids it, and we did not write a way around the role.

**35. M > K, `mechanics`.** The same stop saves M money.
- **What:** "stop after two corrections without progress".
- **Weight:** small, because it cuts fruitless loops.
- **Edit:** comes with the mechanics.
- **Answer:** Stays. It comes with how the two ways of working are built, which the design fixed before any text was written.

**36. K > M, `mechanics`.** M's Haiku gets two sets of orders.
- **What:** the text plus the executor role, with no sentence saying which holds if they disagree. K's has the text and one task.
- **Weight:** small to medium, because a weak model handles overlapping orders poorly.
- **Edit:** add to M "Where this text and the role disagree, the role holds."
- **Answer:** Fixed. F now says that the role wins.

**37. K > M, `mechanics`.** K's Haiku has freedom inside its files.
- **What:** it can add helpers, imports and types anywhere under `src/`. M's may change only the inside of a body.
- **Weight:** medium, because some rules are awkward without a helper.
- **Edit:** comes with the mechanics.
- **Answer:** Stays. It comes with how the two ways of working are built, which the design fixed before any text was written.

**38. M > K, `mechanics`.** M's work is better isolated.
- **What:** M's Haiku can write only the item's file and tests. K's can write almost anything under `src/`, limited only by "Write only the files that the task gives you".
- **Weight:** small to medium, because K's Haiku can damage another task's code or the validation.
- **Edit:** comes with the mechanics.
- **Answer:** Stays. It comes with how the two ways of working are built, which the design fixed before any text was written.

**39. M > K, `mechanics`.** The role asks M's Haiku for tests.
- **What:** "cover each obligation, and test invalid cases too". K's text never asks its Haiku to write tests.
- **Weight:** small, because it adds checks but also cost, and Sonnet's tests exist already.
- **Edit:** add to K "Where a rule has no test, write one under `src/`."
- **Answer:** Stays. In P, Sonnet writes the tests, in a place that Haiku cannot alter. In F the role asks Haiku for tests.

**40. K > M, `text`.** K names the tests to read more directly.
- **What:** "the tests that the `check:` of the task runs" against "the tests that cover the IDs of the item".
- **Weight:** small, because M's Haiku may have to search for them.
- **Edit:** have M's Sonnet name the test file in the item.
- **Answer:** Stays, and it goes against the framework.

**41. K > M, `text`.** K gives a reason to keep signatures.
- **What:** "Keep the names and signatures already there, because other files call them" (step 2). M leaves this to the role.
- **Weight:** small, because both are forbidden to change them.
- **Edit:** add the clause to M.
- **Answer:** Stays: the role of F says to keep the signatures.

**42. K > M, `text`.** The placeholder words match in K.
- **What:** K's skeleton "only throws 'not implemented'", and Haiku is told "Leave no 'not implemented'". M's skeleton has "a pending body, as the skill says".
- **Weight:** small, because M's marker may be worded differently.
- **Edit:** write "Leave no pending body" in M's work texts.
- **Answer:** Stays: the pending body of the framework is a call to `notImplemented()`, which the sentence covers.

#### Build, second look

**43. M > K, `mechanics`.** M sees items broken by later work.
- **What:** for M, "'Finished' means only that its check passes". For K, "a later task may have broken it".
- **Weight:** medium to large, because M's broken items rerun without anyone noticing them, even after the last Sonnet session.
- **Edit:** comes with the mechanics. K's instruction to run every check compensates only while Sonnet is present.
- **Answer:** Stays: it comes with the framework, and it is one of the five known differences below. P is warned that a finished task may be broken, and runs every check in the second look.

**44. K > M, `text`.** K has one fixed place for a defect.
- **What:** "Just under `depends:` and `check:`, write a section 'What is wrong now'" (step 7). M chooses among "its declarations and criteria, with a new proposal, its tests, or a comment in its file".
- **Weight:** medium, because K's Haiku meets the defect first, while M's may find it scattered.
- **Edit:** prescribe for M one place, such as a comment at the top of the body.
- **Answer:** Fixed. The place is now the criteria of a new proposal.

**45. K > M, `mechanics`.** Correcting K's plan is cheaper.
- **What:** K edits a text file. M needs a new proposal, coherent declarations, `covers` and compile.
- **Weight:** medium, because this is the last session able to correct the plan.
- **Edit:** comes with the mechanics.
- **Answer:** Stays. It comes with how the two ways of working are built, which the design fixed before any text was written.

**46. K > M, `text`.** K is warned about two tasks on one file.
- **What:** "Two tasks that write the same file must depend one on the other" (step 7). M has no equivalent.
- **Weight:** small, because sessions run one at a time.
- **Edit:** add it to M if two items can share a file.
- **Answer:** Stays: the sessions run one at a time.

**47. K > M, `text`.** M's build second look lacks one warning.
- **What:** "A rule that is altered and keeps its ID leaves its item finished" is in both of M's Sonnet change texts, but not here, where M also rewrites declarations.
- **Weight:** small, because "runs again only if `work/redo.txt` names it" nearly says it.
- **Edit:** copy the sentence here.
- **Answer:** Fixed. F now has the sentence there.

**48. K > M, `text`.** Running every check is less direct for M.
- **What:** M must run "the check of every item", whose command needs `--spec-hash <hash>`, and the text does not say where the hash comes from. K's command is in the task file.
- **Weight:** small, because the packet or the skill probably gives it.
- **Edit:** add "the packet of each item gives the full command."
- **Answer:** Fixed. F now says that the packet gives the full command.

**49. K > M, `text`.** M compiles last here too.
- **What:** "**9. Run `bun run agentic compile`**" ends the second look.
- **Weight:** medium, because if time runs out the corrections may not reach Haiku, and no Sonnet session of the stage follows.
- **Edit:** tell M to compile after each corrected item.
- **Answer:** Stays, for the reason of number 10.

#### Change

**50. K > M, `text`.** K's change form has an order-of-work section.
- **What:** "## What to do now - `<function>` in `src/<file>.ts`: today it <does this>. It must <do this>." M gets the same content as a bullet, with four possible places.
- **Weight:** medium, because a "today / must" pair is what a weak model needs for an alteration.
- **Edit:** give M the same form and one place for it.
- **Answer:** Fixed. The content was the same; the place is now one, as in number 44.

**51. K > M, `mechanics`.** Old rules keep reaching M's Haiku.
- **What:** its brief holds the criteria of archived proposals, "the newest first". K's file is rewritten "so that it states only rules in force".
- **Weight:** medium, because old and new criteria appear together, although step 4 says "the newest holds".
- **Edit:** comes with the mechanics. M could be told to restate in the new proposal every criterion still in force.
- **Answer:** Stays. It comes with how the two ways of working are built, which the design fixed before any text was written.

**52. K > M, `mechanics`.** M's brief grows with each proposal.
- **What:** archived criteria pile up under the limit of about 20,000 tokens.
- **Weight:** small, because few items will come near it.
- **Edit:** comes with the mechanics.
- **Answer:** Stays. It comes with how the two ways of working are built, which the design fixed before any text was written.

**53. K > M, `text`.** K's Haiku has a source order for doubts.
- **What:** "look in `docs/change.md` first, then in `docs/requirements.md`. Where they differ, `docs/change.md` holds" (work, step 6). M's has only the order of its criteria.
- **Weight:** medium, because it can repair an incomplete task during a change.
- **Edit:** remove it from K. Adding it to M conflicts with the role.
- **Answer:** Stays, and it goes against the framework. The role that the framework gives to its Haiku forbids it, and we did not write a way around the role.

**54. K > M, `text`.** K may change signatures when needed.
- **What:** "Keep the names and signatures already there, unless the task says otherwise" (work, step 2). M's role says to keep them.
- **Weight:** small, because Sonnet can change M's signatures beforehand.
- **Edit:** comes with the mechanics.
- **Answer:** Stays. It comes with how the two ways of working are built, which the design fixed before any text was written.

**55. K > M, `text`.** K has more advice for organising the change.
- **What:** "Each code file keeps one owner", "with numbers after the existing ones", and the same-file dependency rule (prepare, step 6). M gets only "declare new items".
- **Weight:** small, because the toolkit covers part of it.
- **Edit:** add to M how new items relate to existing files and order.
- **Answer:** Stays, and it goes against the framework: the numbers and the owners of files are ways of P.

**56. K > M, `text`.** K's Haiku has a wider search for old rules.
- **What:** "in every function of your files" against "in all the code of your item" (work, step 4).
- **Weight:** small, because an old rule in a neighbouring helper escapes M's item.
- **Edit:** tell M's Haiku to report old rules it sees outside its body.
- **Answer:** Stays, and it goes against the framework. The role that the framework gives to its Haiku forbids it, and we did not write a way around the role.

**57. K > M, `text`.** The gaps in 20, 31 and 32 recur in the change stage.
- **What:** M's change work text again has no warning about altering tests and no wrong-test procedure.
- **Weight:** medium, because tests that still state an old rule are likelier here.
- **Edit:** make the edits of 31 and 32 in the change text too.
- **Answer:** Fixed, as numbers 31 and 32.

**58. K > M, `text`.** M's compile is last in both Sonnet change sessions.
- **What:** step 9 of prepare and step 10 of second look.
- **Weight:** medium, because this stage has 90 minutes, half that of the build.
- **Edit:** compile after each group of items.
- **Answer:** Stays, for the reason of number 10.

### B. L and N against K and M

**59. L, N > K, M, `mechanics`.** The second look corrects code directly.
- **What:** "find the rules it breaks or lacks, and fix them", against "leave the other rules to Haiku".
- **Weight:** large, because the one who finds the defect repairs and tests it at once.
- **Edit:** comes with the mechanics.
- **Answer:** Stays. It comes with how the two ways of working are built, which the design fixed before any text was written.

**60. L, N > K, M, `mechanics`.** Nothing is lost between planner and writer.
- **What:** K and M are warned that a rule not handed over "is lost". In L and N the writer has the full requirements.
- **Weight:** large, because every omission in a handoff can become a broken rule.
- **Edit:** comes with the mechanics.
- **Answer:** Stays. It comes with how the two ways of working are built, which the design fixed before any text was written.

**61. L, N > K, M, `mechanics`.** The writer has the whole system in view.
- **What:** one session writes all three areas. K and M divide them among short sessions.
- **Weight:** medium to large, because rules that cross areas are easier to place.
- **Edit:** comes with the mechanics.
- **Answer:** Stays. It comes with how the two ways of working are built, which the design fixed before any text was written.

**62. L, N > K, M, `text`.** The writer of the code has the watch list.
- **What:** K's and M's Haiku gets only "How to write the code", which omits "The same call twice", "Absent or null", "Counts and sums", "Totals after undoing", "Lists" and "Long sentences".
- **Weight:** small to medium, because Sonnet is told to pass these on, but may not.
- **Edit:** add the missing lines to the work texts of K and M.
- **Answer:** Fixed. The missing points are now in the block of P and F.

**63. K, M > L, N, `text`.** The writing block is absent from L and N.
- **What:** they lack "Use the types and functions that exist" and "Leave no 'not implemented'", for example.
- **Weight:** small, and mostly for N, because the watch list covers most of the rest.
- **Edit:** add the block to L's and N's prepare texts.
- **Answer:** Fixed: S and H now have the points that they lacked, inside their steps.

**64. L, N > K, M, `text`.** Each rule is traced to its code.
- **What:** "find the lines that carry it out, and write the file, the function and the test name beside the rule" (build, step 6). K's and M's Sonnet records only the task or item and the test when preparing.
- **Weight:** small to medium, because it is a full check of code against the list before the review.
- **Edit:** ask K's and M's Haiku to report the lines for each rule.
- **Answer:** Fixed in the change. In the building the code does not exist yet when Sonnet prepares, and the last line of the block tells Haiku to find the lines of each rule.

**65. L, N > K, M, `text`.** L and N work in steps with regression tests.
- **What:** "only when they pass go on to the next area" (build, step 4) and "Run the tests after each rule" (change, step 7). K's and M's Haiku runs `bun test` once, near the end.
- **Weight:** small to medium, because breaks are found next to their cause.
- **Edit:** tell K's and M's Haiku to run the check after each rule.
- **Answer:** Fixed. Both Haikus now write one rule at a time and run the check as they go.

**66. L, N > K, M, `text`.** L and N have a firmer finishing condition.
- **What:** "You are done only when every rule has its code and its tests noted, and… all pass". K's and M's Sonnet may finish with tests failing for pending work.
- **Weight:** small, because the difference follows from the division of work.
- **Edit:** comes with the mechanics.
- **Answer:** Stays. It comes with how the two ways of working are built, which the design fixed before any text was written.

**67. L, N > K, M, `text`.** L and N review old rules more fully in the change.
- **What:** "For every rule… those marked *as before* included, find the lines… and a test that proves it" (step 8). K and M have "Compare the rules marked *as before* with the code too" (step 4).
- **Weight:** small to medium, because old mistakes also cost score.
- **Edit:** ask K and M to note the file, function and test for each such rule.
- **Answer:** Fixed. P and F now note the file, the function and the test of each of those rules.

**68. L, N > K, M, `text`.** L and N write examples for every rule in force in the change.
- **What:** "For each rule, write one example where it acts and one where it does not" (step 2). K and M write them only for tasks or items that run.
- **Weight:** small, because it sharpens old rules but costs time.
- **Edit:** limit it to altered and added rules in L and N, or extend it in K and M.
- **Answer:** Stays. In P and F the old rules are covered by their tests, and an example in a task that does not run would reach nobody.

**69. K, M > L, N, `text`.** L and N are told that the system works.
- **What:** "A **working** system was built" opens L's and N's change prepare. K and M read "A system was built".
- **Weight:** small, because it may lower suspicion of old mistakes, though step 8 says "even if the mistake is old".
- **Edit:** delete "working".
- **Answer:** Fixed. The texts of S and H have it now, in the same words as P and F.

**70. K, M > L, N, `text`.** K and M get a stronger warning about wrong expected values.
- **What:** "check it twice: a wrong test makes Haiku write a wrong rule". L and N are told only to work it out before running.
- **Weight:** small to medium, because wrong tests mislead any writer.
- **Edit:** add "and check it twice" to L and N.
- **Answer:** Fixed. The texts of S and H have it now, in the same words as P and F.

**71. K, M > L, N, `text`.** Test names begin with the rule.
- **What:** "Begin the name of each test with the number and the words of its rule" (M: "the ID"). L and N have no such advice.
- **Weight:** small, because it eases diagnosis and tracing.
- **Edit:** add the sentence to L and N.
- **Answer:** Fixed. The texts of S and H have it now, in the same words as P and F.

**72. K, M > L, N, `text`.** K and M are given a design.
- **What:** "the types of the stored state, the function that creates it empty, and `src/app.ts` complete… passing each operation to its function" (step 4). L and N have "Create `src/app.ts` first" and shared functions.
- **Weight:** small, but more for N, because a weak model gains from a ready structure.
- **Edit:** add the same sentence to step 3 of L and N.
- **Answer:** Fixed. The texts of S and H have it now, in the same words as P and F.

**73. K, M > L, N, `text`.** K and M have an extra test of clarity.
- **What:** "as someone who knows nothing else. Could they write the code exactly?" (Before you finish).
- **Weight:** small, because it exposes vague rules, but mainly repairs a handoff that L and N do not have.
- **Edit:** ask L and N to reread `docs/rules.md` that way before coding.
- **Answer:** Stays: it checks a handover, and S and H have none.

**74. K, M > L, N, `text`.** The second look compares one more document.
- **What:** "Read your list against the task files too" (M: "the declarations"). L and N compare only with `docs/rules.md`.
- **Weight:** small, because it can reveal a rule lost after the first list.
- **Edit:** comes with the mechanics.
- **Answer:** Stays. It comes with how the two ways of working are built, which the design fixed before any text was written.

**75. K, M > L, N, `text`.** K and M are told to reuse good tests.
- **What:** "unless they are already there and right" (second look). L and N write cases for every rule in a new `src/review.test.ts`.
- **Weight:** small, because it saves cost and time.
- **Edit:** add the clause to L and N.
- **Answer:** Stays, with number 76: the reader gives the same sentence as an advantage to each side. In P and F the tests must live where the check of the task runs them.

**76. L, N > K, M, `text`.** L's and N's review tests are more independent.
- **What:** the same instruction in 75 makes L and N derive every case again. K and M may accept an existing test that looks right.
- **Weight:** small to medium, because fresh tests are likelier to expose a shared mistake.
- **Edit:** the same as in 75, or remove the clause from K and M.
- **Answer:** Stays, as number 75.

**77. K, M > L, N, `text`.** K's and M's change instructions for tests are fuller.
- **What:** "Rewrite those that state an old rule, **wherever they are**, and keep those of rules marked *as before*", and cases for "each old mistake". L and N have "Rewrite those that state an old rule" and cases for altered rules, added rules and meeting points.
- **Weight:** small, because step 8 of L and N recovers most of it.
- **Edit:** copy the two phrases into steps 5 and 6 of L and N.
- **Answer:** Fixed. The texts of S and H have it now, in the same words as P and F.

**78. L, N > K, M, `text`.** K and M may not say how to write the code.
- **What:** "Say what must happen, not how to write each line" (build prepare). Sonnet's knowledge of a difficult algorithm may not reach Haiku.
- **Weight:** small to medium, because arithmetic and time rules may need such guidance.
- **Edit:** allow a short method where a rule is hard to compute.
- **Answer:** Fixed. P and F now say to give the method where a rule is hard to compute.

**79. K, M > L, N, `mechanics`.** K and M have more attempts.
- **What:** each task or item can get a session and a correction, then both again after the second look. L and N have two sessions in all.
- **Weight:** medium, because local failures get several fresh starts.
- **Edit:** comes with the mechanics.
- **Answer:** Stays. It comes with how the two ways of working are built, which the design fixed before any text was written.

**80. L, N > K, M, `mechanics`.** The strongest reviewer acts last.
- **What:** in L and N the review's own fixes are tested in the same session. In K and M, Haiku's redo comes last and "nobody corrects anything after that".
- **Weight:** medium, because a redo can break something unseen, more so in K (see 43).
- **Edit:** comes with the mechanics.
- **Answer:** Stays. It comes with how the two ways of working are built, which the design fixed before any text was written.

**81. K, M > L, N, `mechanics`.** K and M can use more of the stage's time.
- **What:** they can fill up to 180 and 90 minutes. L and N have two sessions of at most 60.
- **Weight:** small to medium, because it matters only if L or N runs out of time.
- **Edit:** comes with the mechanics.
- **Answer:** Stays. It comes with how the two ways of working are built, which the design fixed before any text was written.

**82. L, N > K, M, `mechanics`.** L and N have fewer process failures.
- **What:** they have no names, dependencies, redo list, blocked answers or unfinished chains. In K and M, "whatever depends on it does not run".
- **Weight:** medium, because one failure can remove several operations.
- **Edit:** comes with the mechanics.
- **Answer:** Stays. It comes with how the two ways of working are built, which the design fixed before any text was written.

**83. K, M > L, `mechanics`.** The cheaper model writes the bodies.
- **What:** Haiku does the work sessions in K and M. Sonnet does everything in L.
- **Weight:** medium for cost, although plans, tests and repeated reading take back part of the saving.
- **Edit:** comes with the mechanics.
- **Answer:** Stays. It comes with how the two ways of working are built, which the design fixed before any text was written.

**84. N > L, K, M, `mechanics`.** N uses only the cheap model.
- **What:** both of N's sessions are Haiku.
- **Weight:** large for cost, because no Sonnet session is paid for.
- **Edit:** comes with the mechanics.
- **Answer:** Stays. It comes with how the two ways of working are built, which the design fixed before any text was written.

**85. K, M > N, `mechanics`.** Sonnet plans, validates and reviews for K and M.
- **What:** "Field validation is wholly yours", along with the rule list, tests and second look. In N, Haiku does them all.
- **Weight:** large, because reading rules and finding omissions need the stronger model.
- **Edit:** comes with the mechanics.
- **Answer:** Stays. It comes with how the two ways of working are built, which the design fixed before any text was written.

**86. L > N, `mechanics`.** L has the stronger model on the same text.
- **What:** Sonnet with medium effort against Haiku with no reasoning effort.
- **Weight:** large, because the text asks for long, careful work across the whole system.
- **Edit:** comes with the mechanics.
- **Answer:** Stays. It comes with how the two ways of working are built, which the design fixed before any text was written.

**87. L > N, `text`.** The shared text suits a strong model better.
- **What:** "Build the whole system… in this session" and then seven dense steps, nine in the change. K's and M's Haiku gets short tasks with ready rules.
- **Weight:** medium, because a weaker model is likelier to skip steps or tick them off without doing them.
- **Edit:** divide the steps into smaller ones for both, such as one area and one file of rules at a time.
- **Answer:** Stays: the design gives S and H the same text, so that only the model differs between them.

**88. L > K, M, `mechanics`.** L has the stronger model writing the rule bodies.
- **What:** Sonnet writes all of L's code, while Haiku writes the rule bodies in K and M.
- **Weight:** medium to large, because interacting rules are the hardest part of the code.
- **Edit:** comes with the mechanics.
- **Answer:** Stays. It comes with how the two ways of working are built, which the design fixed before any text was written.

### Overall

**K has the better texts, by a moderate margin over M.** K and M ask for nearly the same reasoning, but K's texts turn it into one complete form, with one place for each defect and one voice for Haiku. K's Haiku also has a way to settle doubts from the source and a procedure for wrong tests. M's texts carry more duties, rely on a skill and a role that partly overlap them, compile late, and do not tell Haiku to leave existing tests alone. M's best advantages come from its toolkit: enforced coverage, a standard check, and noticing items broken later. The most useful corrections for balance are 10, 13, 23, 31, 32, 44 and 50.

L's and N's texts are about as demanding as K's, and simpler. They trace rules to code better, but lack a few of K's and M's test instructions. Their main strengths over K and M, direct correction and no handoff, are mechanical. The same words serve L better than N. This is a judgement on the texts, not a prediction of the winner.
