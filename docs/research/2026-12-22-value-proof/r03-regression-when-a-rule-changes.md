# R03: how to measure regression when a rule changes meaning (#377)

Part of #359. Read on 2026-12-22 at `main` `cb765da`. Nothing here was run against a model. No sealed project was opened. The `FV-NN` items the research backlog mentions are not in this repository, so nothing here relies on them.

## Question

A change request alters some rules. A system fails one rule at the end: did it **break** something that worked, or **not deliver** something new? Does this need a new sealed manifest?

## Short answer

For one build and one change, no. The judge's marks already separate the two, as long as the author marked `both` exactly what stays the same. The convention is already written in the code; what is left is to confirm it was followed. What is missing is a **denominator** in the report, and a confirmation about how the sealed rules were written.

## Sources

- `scripts/evals/value-judge.ts`: `rule`, `ruleList`, `parseRules`, `inForce` (at `cb765da`). The comment on `rule.stage` (line 40) states the convention: "A rule the change alters is two rules: one `build`, one `final`".
- `scripts/evals/value-reading.ts`: `readValue`, `team` (`obeyedAfterBuildBrokenAtEnd`, `everyRuleRight`) (at `cb765da`).
- [Design](../../superpowers/specs/2026-12-22-value-measurement-design.md) sections 2 to 4, and #377, #385 (case T13), accessed 2026-12-22.
- [SWE-bench, arXiv 2310.06770v3](https://arxiv.org/html/2310.06770v3), accessed 2026-12-22: it keeps tests that must go from failing to passing apart from tests that already pass and must keep passing ("Fail-to-Pass" and "Pass-to-Pass").
- [Semantic Versioning 2.0.0](https://semver.org/spec/v2.0.0.html), rule 8, accessed 2026-12-22: an incompatible change gets a new major number.

## Premises

- **Evidence:** a judge rule has one `id` and one `stage` (`build`, `final`, `both`). `parseRules` refuses a repeated id. So the judge cannot hold "the same id with two meanings".
- **Evidence:** the ids in force at both stages are therefore exactly the `both` ids, and `obeyedAfterBuildBrokenAtEnd` counts a `both` rule obeyed after the build and not at the end.
- **Evidence:** the design's sentence "a changed rule that keeps its ID" is about the `@Invariant` ids inside the measured system (and `next`), not about judge ids. #377 reads it as if it applied to the judge.
- **Evidence:** `readValue` receives only lists of ids per stage. It trusts them. An input built by other means than `inForce` could reuse an id, and the change would be counted as a regression (experiment B).
- **Hypothesis:** the campaign driver (task 7, not on `main` at `cb765da`) builds those lists with `inForce(parseRules(...))`.
- **Evidence:** case T13 of #385 (a kept rule and an altered rule fail, "same id across versions"; expected: one regression and one altered requirement not met) cannot be written as stated. `parseRules` refuses the reused id, and `readValue` fed with reused id lists counts both as regressions. With two ids for the altered rule it gives the expected result. #385 should write T13 that way.
- **Evidence (design, "the judge is ready"):** both references must obey every rule in force. So a `both` rule's cases pass on the reference before and after the change. **This says nothing about behaviour its cases do not probe.**

## What the marks already solve, and what they do not

**Evidence** for every row the experiment runs (section A; a stale system is also the sample's `build` reference losing `R5` and `R6`). The rows about removed rules follow from `inForce` alone (**evidence**, by reading).

| Situation                                               | How it is written                                  | What is counted                                    | Distinguished?                                                                                 |
| ------------------------------------------------------- | -------------------------------------------------- | -------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Kept rule that breaks                                   | one `both` rule                                    | regression                                         | yes                                                                                            |
| Altered rule, new meaning missing                       | `build` + `final`, two ids                         | unmet final rule, no regression                    | yes                                                                                            |
| Stale system still doing the old meaning                | same                                               | unmet final rule, no regression                    | yes                                                                                            |
| Preserved part of an altered rule breaks                | only if the author wrote it as its own `both` rule | regression if apart, else just an unmet final rule | **only if apart**                                                                              |
| Renamed, same meaning, two ids                          | `build` + `final`                                  | no regression even if it broke                     | **no** (write it as one `both` rule)                                                           |
| Removed rule (the design's change only alters and adds) | `build` only                                       | nothing                                            | **no**: a system that keeps doing it is not seen, unless a `final` rule checks that it stopped |
| Added rule                                              | `final` only                                       | unmet final rule                                   | yes                                                                                            |
| `build` only: removed, or old half of an altered one?   | same                                               | same                                               | no, and no number needs it                                                                     |

## Alternatives

1. **Marks only (today).** No new file.
2. **Marks plus an authoring check:** a person who holds the projects answers two yes/no questions (below).
3. **Sealed manifest** beside the cases, with the relation of every rule:

```json
{
  "schemaVersion": 1,
  "requirements": { "build": 1, "final": 2 },
  "rules": [
    { "relation": "kept", "id": "K" },
    { "relation": "kept", "from": "N", "to": "N2" },
    { "relation": "altered", "from": "A", "to": "A2", "preserved": ["P"] },
    { "relation": "removed", "from": "D" },
    { "relation": "added", "to": "W" }
  ]
}
```

`requirements` is the version of the requirement set: it is Semantic Versioning's major number, because a change request that alters a rule is an incompatible change. `altered` marks which rule carries the incompatibility. The preserved part lives in separate `both` rules (`P`) with their own stable cases. It is sealed like the cases: its SHA-256 goes in the pre-registration and `checkFingerprints` compares it. The sketch refuses a manifest that disagrees with the marks (a `both` rule not listed as kept, a `preserved` id that is not `both`).

**Policy for a missing mapping (proposed):** refuse the reading. Never guess "added" or "removed": guessing turns a kept rule that was forgotten into two rules that cannot regress.

## Implication: every final rule right implies every kept rule right

Let `B` and `F` be the ids in force at the build and at the end. Kept ids are `K = B ∩ F`, so `K ⊆ F`. If a run obeys every id of `F`, it obeys every id of `K`, so no id of `K` is obeyed after the build and broken at the end. Therefore **`everyRuleRight` implies zero regressions**, for what the judge covers. The converse is false.

- **What a complete build adds:** `everyRuleRight` ignores the build. A run can fail rules after the build and recover at the change (#385, T12). "Right at both stages" is a different and stronger claim: what a client who accepted the first delivery got.
- **What counting regressions in runs with some final rule wrong adds:** regressions can only happen in those runs, so this is where the number carries information. It separates "did not finish the new work" from "damaged the old work".

## Counterexample to today's number

`obeyedAfterBuildBrokenAtEnd` is a bare count. An arm that builds 10 kept rules and breaks 2 scores 2. An arm that builds none scores 0 and looks better (experiment D). A run with a confirmed finding is zeroed at both stages, so in the official view it also has 0 regressions (experiment E; the view without findings keeps them).

## Offline experiment

```
bun run docs/research/2026-12-22-value-proof/r03/experiment.ts
```

`experiment.ts` builds one change of each kind with `parseRules`, reads it with `readValue`, and asserts every expected value; `manifest.ts` is a sketch of alternative 3. Output:

```
## A. One change of each kind, written with the marks
build: ["K","Kb","P","A","N","D"]
final: ["K","Kb","P","A2","N2","W"]
kept rule breaks: {"lost":"Kb","broken":1}
altered rule, new meaning not done: {"lost":"A2","broken":0}
preserved part (own `both` rule) breaks: {"lost":"P","broken":1}
renamed rule breaks (two ids): {"lost":"N2","broken":0}
new rule not done: {"lost":"W","broken":0}
removed rule: {"id":"D","inFinal":false}
## B. The same id for an altered rule
parseRules with A as build and as final: "refused"
readValue with id lists that reuse A: {"broken":1}
## C. Every final rule right implies every kept rule right
all pairs of scores: {"pairs":4096,"allFinalRight":64,"ofThoseBuildIncomplete":63,"brokenWithAllFinalRight":0,"incompleteWithoutRegression":1664}
## D. The count of broken rules needs its denominator
builds all 10, breaks 2: {"broken":2,"couldBreak":10}
builds none, so breaks none: {"broken":0,"couldBreak":0}
## E. A run with a confirmed finding
official / without findings: {"official":0,"withoutFindings":2}
## F. The proposed manifest
kept pairs: ["K>K","Kb>Kb","P>P","N>N2"]
renamed rule breaks, with the manifest: {"broken":1}
a rule with no mapping: "refused, never guessed"
```

Experiment C enumerates every pair of obeyed/not-obeyed results over the 6 build and 6 final rules of the example (4,096 pairs). It counts combinations, not probabilities.

The public sample on the real judge (needs Linux with bubblewrap):

```
bun run docs/research/2026-12-22-value-proof/r03/sample.ts
```

```
build reference, build rules: lost []
build reference, final rules: lost ["R5","R6"]
final reference, build rules: lost ["R4"]
final reference, final rules: lost []
```

The `both` rules hold on the two references. The old meaning (`R4`) does not hold on the final one, so it must not be compared across stages.

## Result

- **Evidence:** kept, altered and added rules are already told apart. No manifest is needed for that.
- **Evidence:** renamed, removed and preserved-part cases depend on how the author wrote the rules, not on the reading.
- **Preference:** the report should give the regression count **next to the number of kept rules that were obeyed after the build**, per arm and per project.

## Recommendation (for R06 to decide)

**For this campaign (preference):**

1. Do not add a manifest and do not change the judge.
2. Before the signature, get a yes or no to the questions below from whoever holds the projects.
3. Report `broken / could break` per arm and project, where "could break" is the number of `both` rules obeyed after the build. It is a secondary number with no threshold. This is a small later change to `team`, not made here.
4. Have the campaign driver derive `rules` from `inForce`, with one test.

**Only later:** the manifest, if a project gets a third requirement version, if rules are written by more than one author, or if a removed rule must be reported by itself.

## The case for rejecting this recommendation

Without a manifest, nothing a machine checks stops an author from writing a kept rule as `build` + `final`, or from leaving the preserved part of an altered rule inside the new `final` rule. Both hide regressions in silence, and the person answering the questions is checking their own work. A manifest makes each relation explicit and reviewable before the signature, at the cost of one short file per project. It still cannot prove that two rules mean the same, and it does not create a missing `both` rule: it only records what someone claims.

## Pending decisions

Yes or no, answerable without showing any content of the projects:

1. In both projects, is every rule that the change request does not alter written as a single `both` rule?
2. For every altered rule, does each part that stays have its own `both` rule?

If an answer is "no" or "not sure": the author adds the missing `both` rule before the signature, or the report says that the regression count is a lower bound.

And for the owner: add the denominator (recommendation 3) to the secondary numbers, or leave the bare count?

## Limits

- Proven on ids and marks only. Whether a rule's **meaning** is the same cannot be checked by this code.
- The sealed projects were not opened. The convention is in `value-judge.ts`; whether they follow it, and where they put a preserved part, was not checked.
- `manifest.ts` is a sketch, with no tests beyond the assertions of the experiment.
- Regression here means "one change made right after the build", as the design's section 9 says.

## Properties another person can check

1. `parseRules` throws on one id used as `build` and `final`.
2. For any rule list it accepts, the ids in both `inForce(rules, 'build')` and `inForce(rules, 'final')` are the `both` ids.
3. A run with every final score `true` adds 0 to `obeyedAfterBuildBrokenAtEnd`.
4. Losing a `build`/`final` pair at the end adds 0; losing a `both` rule obeyed after the build adds 1.
5. A run with a confirmed finding adds 0 in `official` and its count in `withoutFindings`.
6. On the public sample, each reference loses no rule of its own stage.
