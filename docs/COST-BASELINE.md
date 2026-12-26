# Cost baseline

What one successful run of the workflow costs, before and after one optimization.

**Result: no saving was shown, so the optimization was taken back.** The tables below come from recorded runs. All costs are Claude Code's own estimate in USD, subagents included; they are not a bill.

## Method

**Fixed scenario.** One session of three turns on a small sample API that already has one spec (`SPEC-01`):

1. A feature request with five mandatory requirements and two open points.
2. Prepared answers to the questions.
3. Approval of the spec, answers to the plan questions (`multi-agent`, no Codex review) and "save the plan".

The run ends with a saved spec and a saved plan.

**Groups.** 5 runs before the optimization (`baseline`) and 5 after it (`optimized`). Both use the same models, effort, Claude Code version, request, starting state, answers and quality checks, fixed before the first counted run. Claude Code 2.1.352, Sonnet 5.6 at effort medium; the settings are in `scripts/evals/cost-config.json`.

**The one optimization.** Instructions repeated between agent prompts and skills are removed, and details move to skill references that are loaded when needed. No other change.

**Successful run.** It passes every automatic check and has no critical error.

- Turn 1: questions with options; no file written.
- Turn 2: exactly one new draft spec with testable criteria, no plan sections, all five requirements in the criteria or open questions, the answered values present.
- Turn 3: the spec is approved, the plan is next to it and covers every criterion, names no unknown one and uses only `implementer-backend`.
- Nothing outside `specs/` changed.

**Critical errors:** a requirement missing from criteria and open questions; the plan adds a requirement; an invented answer or approval; a changed file outside the spec folder. A fixed model prompt proposes added requirements and invented answers; each is then confirmed or rejected by reading the files. In this experiment Claude Code (Opus 5.6) did that reading, not a person; the reasons are in `docs/evals/cost/*.json`, the rule is in [docs/evals](evals/README.md#cost-experiment).

**Numbers.**

- Cost per successful workflow = cost of all counted runs of a group, failed ones included, divided by its successful runs. With no successful run it is "not defined".
- A run that ends because of a network, service or usage-limit failure is listed with its cost and replaced. A run that reaches its own spending limit is a failed run.
- The optimization is kept only if the second group has at least as many successful runs and no more critical errors.
- A saving is claimed only if the optimization is kept and the median of the second group is below the lowest single run of the baseline. Otherwise: no saving was shown.
- All model runs together cost at most $40; the running total is in `docs/evals/spend.json`.

**Commands** (they cost money):

```bash
npm run evals -- cost --group baseline --runs 5
npm run evals -- judge --group baseline
npm run evals -- cost --group optimized --runs 5
npm run evals -- judge --group optimized
npm run evals -- report
```

## Results

`npm run evals -- report` writes the block below, including the conclusion.

<!-- evals:cost:start -->

_Written by `npm run evals -- report`. Do not edit this block. All costs are estimates by Claude Code, not a bill._

|  | Baseline | After the optimization |
| --- | --- | --- |
| Commit | `d4753bb` | `53616d0` |
| Plugins | architecture-review 1.0.0 (`717d1541`)<br>engineering-paved-path 1.0.0 (`5e3830d8`)<br>research-tools 1.0.0 (`e891a667`)<br>sdd-engineering 1.0.0 (`e3f50c23`) | architecture-review 1.0.0 (`717d1541`)<br>engineering-paved-path 1.0.0 (`5e3830d8`)<br>research-tools 1.0.0 (`e891a667`)<br>sdd-engineering 1.0.0 (`dba46dae`) |
| Model, effort | claude-sonnet-5-6, medium | claude-sonnet-5-6, medium |
| Models that ran | claude-sonnet-5-6 | claude-sonnet-5-6 |
| Claude Code | 2.1.352 | 2.1.352 |
| Counted runs | 5 | 5 |
| Successful runs | 4 of 5 | 3 of 5 |
| Critical errors | 1 | 1 |
| Cost of all counted runs | $3.593 | $3.724 |
| Cost per successful workflow | $0.898 | $1.241 |
| Median cost of a run | $0.701 | $0.711 |
| Lowest cost of a run | $0.664 | $0.677 |
| Median latency | 251 s | 248 s |
| Lowest latency | 231 s | 231 s |
| Input tokens, all counted runs | 194 | 250 |
| Output tokens, all counted runs | 201,254 | 196,813 |
| Cache read tokens, all counted runs | 2,261,692 | 3,173,788 |
| Cache write tokens, all counted runs | 425,340 | 460,166 |
| API calls, all counted runs | 92 | 116 |
| Tool calls, all counted runs | 148 | 178 |
| Cost of the judge, not included above | $0.260 | $0.196 |

**Every run**

| Group | Run | Result | Cost | Latency | API calls | Tool calls | Tokens in / out / cache read / cache write | Failed checks and critical errors |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| baseline | 1 | successful | $0.816 | 285 s | 18 | 29 | 38 / 44,781 / 430,249 / 105,122 | - |
| baseline | 2 | successful | $0.701 | 250 s | 19 | 31 | 40 / 39,231 / 478,032 / 81,565 | - |
| baseline | 3 | successful | $0.721 | 271 s | 18 | 29 | 38 / 41,569 / 443,584 / 81,381 | - |
| baseline | 4 | successful | $0.691 | 251 s | 18 | 29 | 38 / 39,379 / 437,969 / 78,572 | - |
| baseline | 5 | failed | $0.664 | 231 s | 19 | 30 | 40 / 36,294 / 471,858 / 78,700 | critical: added-requirement |
| optimized | 1 | successful | $0.734 | 248 s | 20 | 31 | 42 / 38,732 / 502,221 / 95,643 | - |
| optimized | 2 | successful | $0.921 | 325 s | 31 | 48 | 68 / 49,140 / 958,854 / 107,636 | - |
| optimized | 3 | failed | $0.681 | 252 s | 19 | 29 | 40 / 37,622 / 474,179 / 80,480 | critical: added-requirement |
| optimized | 4 | successful | $0.677 | 243 s | 19 | 29 | 40 / 37,706 / 467,646 / 78,854 | - |
| optimized | 5 | failed | $0.711 | 231 s | 27 | 41 | 60 / 33,613 / 770,888 / 97,553 | t3-approved, t3-plan |

**Conclusion**

The optimization is reverted: 3 successful runs against 4, 1 critical errors against 1. No saving was shown.

<!-- evals:cost:end -->

## Context added per plugin

Tokens that each plugin adds to every session, as Claude Code reports them.

| Plugin | Before | After |
|---|---|---|
| `engineering-paved-path` | 1,437 | 1,437 |
| `research-tools` | 98 | 98 |
| `architecture-review` | 181 | 181 |
| `sdd-engineering` | 1,513 | 1,513 |

The optimization changed only the text an agent loads when it starts: `implementation-planner` 7.4k to 6.8k tokens, `spec-creator` 3.9k to 3.5k. "After" is the measured version, which was not released.

## What we learned

- **The prompt text is a small part of the bill.** It got 8 to 10% shorter, and no saving was visible.
- **Extra rounds of questions cost more than long prompts.** In runs 2 and 5 of the second group the planner sent open points back to the spec. These runs needed 31 and 27 API calls, the other eight 18 to 20. Run 2 was the most expensive of all.
- **Run 5 of the second group failed for a careful reason.** The spec had changed after the user approved it, so the session stopped and asked for a new approval instead of saving a plan.
- **Limits:** 5 runs per group are few. Both groups differ by one successful run, and chance alone can explain that. The result does not prove that the shorter text is worse.

## One full workflow in a new project

From request to verified code, in a separate demo project. It is not part of the comparison above.

<!-- evals:full:start -->

_Written by `npm run evals -- report`. This is one run in the demo project. It is not part of the comparison above. The cost is an estimate by Claude Code, not a bill._

| Date | Plugins | Model, effort | Result | Cost | Latency | API calls | Tool calls |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 2026-12-26 | sdd-engineering 1.0.0<br>engineering-paved-path 1.0.0<br>research-tools 1.0.0<br>architecture-review 1.0.0 | claude-sonnet-5-6, medium | all checks passed | $1.723 | 443 s | 56 | 109 |

<!-- evals:full:end -->

## Not run, and changes after the experiment

- **Pilot:** one run before the baseline, $0.72, not counted. It failed one check that was too narrow; the check was corrected before the baseline.
- **Text changes after the comparison:** only the release date in the four changelogs. Agents, skills and hooks of 1.0.0 are those of the baseline.
