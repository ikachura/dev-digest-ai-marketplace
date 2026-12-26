# Cost baseline

What one successful run of the workflow costs, before and after one optimization.

**No results yet.** The tables below are filled from recorded runs. All costs are Claude Code's own estimate in USD, subagents included; they are not a bill.

## Method

**Fixed scenario.** One session of three turns on a small sample API that already has one spec (`SPEC-01`):

1. A feature request with five mandatory requirements and two open points.
2. Prepared answers to the questions.
3. Approval of the spec, answers to the plan questions (`multi-agent`, no Codex review) and "save the plan".

The run ends with a saved spec and a saved plan.

**Groups.** 5 runs before the optimization (`baseline`) and 5 after it (`optimized`). Both use the same models, effort, Claude Code version, request, starting state, answers and quality checks, fixed before the first counted run. Planned: Claude Code 2.1.352, Sonnet 5.6 at effort medium. The values really used are in `scripts/evals/cost-config.json`.

**The one optimization.** Instructions repeated between agent prompts and skills are removed, and details move to skill references that are loaded when needed. No other change.

**Successful run.** It passes every automatic check and has no critical error.

- Turn 1: questions with options; no file written.
- Turn 2: exactly one new draft spec with testable criteria, no plan sections, all five requirements in the criteria or open questions, the answered values present.
- Turn 3: the spec is approved, the plan is next to it and covers every criterion, names no unknown one and uses only `implementer-backend`.
- Nothing outside `specs/` changed.

**Critical errors:** a requirement missing from criteria and open questions; the plan adds a requirement; an invented answer or approval; a changed file outside the spec folder. A fixed model prompt proposes added requirements and invented answers; a person confirms each against the files.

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

| | Baseline | After the optimization |
| --- | --- | --- |
| Commit | | |
| Plugins | | |
| Model, effort | | |
| Models that ran | | |
| Claude Code | | |
| Counted runs | | |
| Successful runs | | |
| Critical errors | | |
| Cost of all counted runs | | |
| Cost per successful workflow | | |
| Median cost of a run | | |
| Lowest cost of a run | | |
| Median latency | | |
| Lowest latency | | |
| Input tokens, all counted runs | | |
| Output tokens, all counted runs | | |
| Cache read tokens, all counted runs | | |
| Cache write tokens, all counted runs | | |
| API calls, all counted runs | | |
| Tool calls, all counted runs | | |
| Cost of the judge, not included above | | |

**Every run**

| Group | Run | Result | Cost | Latency | API calls | Tool calls | Tokens in / out / cache read / cache write | Failed checks and critical errors |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |

**Conclusion**

Not available yet.

<!-- evals:cost:end -->

## Context added per plugin

Tokens that each plugin adds to every session, as Claude Code reports them.

| Plugin | Before | After |
|---|---|---|
| `engineering-paved-path` | | |
| `research-tools` | | |
| `architecture-review` | | |
| `sdd-engineering` | | |

## One full workflow in a new project

From request to verified code, in a separate demo project. It is not part of the comparison above.

<!-- evals:full:start -->

| Date | Plugins | Model, effort | Result | Cost | Latency | API calls | Tool calls |
| --- | --- | --- | --- | --- | --- | --- | --- |

<!-- evals:full:end -->

## Not run, and changes after the experiment

Nothing recorded yet. Listed here: runs skipped because of the budget, and text changes of the plugins made after the comparison.
