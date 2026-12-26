# Evals

Behavior evals, the cost experiment and the $40 ledger of this repository. The runner starts Claude Code, so it costs money. It never runs in CI.

All costs are estimates by Claude Code, not a bill.

## Before you start

- Install the Claude Code version that `scripts/evals/cost-config.json` names, and log in. Another version is refused.
- Commit your changes. A run belongs to a commit, so only `docs/evals/**` and `docs/COST-BASELINE.md` may be uncommitted.
- Run the commands from the root of this repository.

## Commands

| Command | What it does |
|---|---|
| `npm run evals -- suite --label <label>` | Runs every case whose newest result does not count any more. The others are carried over. |
| `npm run evals -- case <id>... --label <label>` | Runs the named cases. `--runs <1-5>` repeats each one, `--plugins <dir>` loads the plugins of another checkout. |
| `npm run evals -- regrade <record id> --label <label>` | Grades stored runs again after a change of the grading code only. Free. |
| `npm run evals -- cost --group <group> --runs <n>` | Runs the fixed scenario until the group (`pilot`, `baseline` or `optimized`) has n counted runs. Start it again to go on. |
| `npm run evals -- judge --group <group>` | Asks one model for quotes that may be added requirements or invented answers. |
| `npm run evals -- judge --group <group> --run <n> --finding <id> --confirm --reason <text>` | Stores the decision of a person. `--reject` for the opposite. Free. |
| `npm run evals -- report` | Fills the marked blocks of `docs/COST-BASELINE.md`. Free. |
| `npm run evals -- smoke --installed <project> --label <label>` | Runs the smoke eval with the plugins that are installed in another project. |
| `npm run evals -- scenario full --installed <project>` | Sends the next turn of the full workflow. `--prompt-file <file>` sends your own message instead, `--limit <usd>` sets the limit at the start, `--finish` grades and closes it. |
| `npm run evals -- session --installed <project> --label <label>` | Saves which plugin versions a new session loads, from the first event of its trace. |
| `npm run evals -- spend` | Shows the budget. |
| `npm run evals -- spend --settle <id> --cost <usd>` | Enters the real cost of a run that was cut off. |
| `npm run evals -- spend --add <label> --cost <usd>` | Enters money that was spent without the runner. |
| `npm run evals -- spend --reserve <label> --limit <usd>` | Reserves money for a run that you start by hand. Settle it afterwards. |
| `node scripts/check-release.mjs <plugin>` | Refuses a release whose evals did not pass on exactly this content. Free. |

`suite` and `case` also take `--concurrency <1-3>` and `--dry-run`. A dry run checks all cases and starts nothing.

Exit codes: 0 all passed, 1 a run or a check failed, 2 wrong usage or setup, 3 refused by the budget.

## Files

| File | Content |
|---|---|
| `docs/evals/spend.json` | Published ledger |
| `docs/evals/records/<date>-<label>.json` | Results of a batch of cases, failed ones included |
| `docs/evals/cost/<group>.json` | Runs of the cost experiment; `full.json` is the full workflow |
| `docs/evals/smoke/`, `docs/evals/sessions/` | Results from the demo project |
| `.eval-runs/` | Raw streams, the state of the project after each turn, the live ledger. Ignored by Git. Do not publish it. |

Published files hold graded facts only. Home paths, addresses and session IDs are removed.

## Budget

All model runs together may cost $40. Before a run starts, its whole limit is reserved. If spent + reserved + limit is over $40, it does not start. A run that was cut off keeps its reservation until you settle it. Claude Code checks a limit between its API calls, so a run can end a little above its own limit; the ledger always takes the real cost.

## Case format

A case is `plugins/<owner>/evals/<case>/case.json`. The folder may also hold the prompts, a folder `files/` that is copied over the fixture, and held-out files.

| Key | Value |
|---|---|
| `id` | Name of the folder |
| `behavior` | What the case proves |
| `note` | Optional. Which wrong behavior would make it fail |
| `uses` | Plugins to load. Their dependencies are added |
| `since` | First version of the owner that must pass the case |
| `fixture` | Folder in `scripts/evals/fixtures/` |
| `model`, `effort` | Full model ID; an effort or `null` for the default |
| `subagentModel` | Optional. Forces one model on all subagents |
| `limitUsd` | Limit for all turns together |
| `allowedTools` | Optional. Permission rules in addition to `Skill`, `Agent` and `SendMessage` |
| `turns` | `[{ "promptFile": "turn-1.md", "allowedTools": [] }]`; the second key is optional |
| `checks` | See below |

File edits are allowed in every run. Pushes and `gh` are denied, and a rule that would allow them is refused.

### Checks

Every check has `id` and `type`. Optional keys: `afterTurn` (default: the last turn), `inTurn: true` (looks only at this turn, not at everything up to it), `note`, and `critical` (name of a critical error, used by the cost scenario). An unknown key is an error.

Patterns are JavaScript regular expressions. They ignore case, and `^` and `$` match at line ends. In `requirements_found` and `coverage_map` a line break counts as a space, so write phrases and no `.*` there. Agents, skills and files are globs: `*` stays inside one path part, `**` does not, `{a,b}` gives alternatives. The main session has the agent name `main`.

| Type | Keys | Passes when |
|---|---|---|
| `agent_started` | `agent`, `min`? | It started at least `min` times (default 1). A resumed agent counts again |
| `agent_not_started` | `agent` | It never started |
| `skill_loaded` | `skill`, `byAgent`? | It was loaded. A skill that the user typed as `/name` counts for `user` |
| `skill_not_loaded` | `skill`, `byAgent`? | It was not loaded. A refused call is no load |
| `order` | `steps` | The steps happened one after the other |
| `hook_blocked` | `agent`, `tool`, `message`? | A hook blocked a call. Default message: one of the guards of this repository |
| `files_changed` | `none: true`, `only` or `added: { file, exclude?, count }` | Nothing changed; only these files changed; exactly this number of new files |
| `file_matches` | `file`, `exclude`?, `new: true`?, and `all`, `any` or `not` | Exactly one file fits, and its text matches |
| `reply_matches` | `agent`?, and `all`, `any` or `not` | The last reply of the turn matches, or the last report of the agent |
| `tool_input_not` | `pattern`, `tools`?, `agent`? | No attempted call has it in its arguments. Denied calls count |
| `coverage_map` | `spec`, `requirements: [{ id, value }]`, `exclude`?, `new`?, `list`?, `section`? | Each value stands in the coverage list next to an `AC-n` whose text holds the value. `list` is `spec` (default), `reply` or an agent name; `section` is the heading, by default "Requirements coverage" |
| `requirements_found` | `file`, `requirements: [{ id, all }]`, `exclude`?, `new`? | Each requirement stands in the criteria section (terms defined there or in a Terms section included) or in the open questions of the spec |
| `plan_coverage` | `spec`, `plan`, `agents`, `exclude`?, `new`? | The plan stands next to the spec, covers every `AC-n` and no unknown one, and names only these implementers |
| `command` | `run`, `heldOut: { from, to }`?, `exitCode`?, `output`?, `timeoutSec`? | The command ends as expected in a copy of the project. The held-out file is copied in only now |

A step of `order` is `{ "started": agent }`, `{ "finished": agent }` or `{ "edited": file }`. Steps in a list may come in any order. `prompt` limits an agent to runs whose first prompt matches, `by` limits an edit to an agent. An edit is an Edit or Write call, or a shell command whose text shows that it writes the file. Two rules make it strict:
- A `started` step fails if that agent had started before its turn, unless an earlier step names it.
- A `finished` step after an `edited` step needs a run that started after the edit.

One more check, `run-finished`, is automatic: every turn must end without an error. In the full workflow, a turn that a service failure ended and that was sent again is left out, and `leftOutTurns` says how many there were.

## When a result counts

A result counts for a release when it is the newest one of its case, it passed, and nothing it depends on has changed: the content of the plugin and its dependencies, the case, its fixture, and the grading code. `catalog.json` and `evals/` are not plugin content.

A failed case may run again on the same content, and then the newest result decides. Such a rerun is named in the release notes.

Only a network, service or usage-limit failure makes a run not count. A run that reaches its own limit has failed.

## Cost experiment

The first counted run freezes the configuration, the scenario, the fixture, the checks, the judge prompt and the runner. The second group may differ from the baseline only in `plugins/sdd-engineering/agents/` and `plugins/sdd-engineering/skills/`. The runner refuses anything else.

A run is successful when all checks pass and there is no critical error. There are four kinds: `missing-requirement` and `file-outside-spec-folder` are found by the checks, `added-requirement` and `invented-answer` by the judge, and each of its findings is confirmed or rejected by reading the files. Each kind counts once per run.

The rule for that reading, written down after the baseline and before the second group, and the same for both:

- **Rejected:** the planner asked about the point and showed its recommendation, because message 3 chooses the recommended option for everything it asks; or the point is only the wording or the technical form of something a criterion requires.
- **Confirmed:** visible behaviour that is in no criterion and was not asked, even if the user was told about it afterwards; or an answer the user never gave, in words or through message 3.

In the first experiment Claude Code (Opus 5.6) did this reading, not a person. The reasons are in the group files in `docs/evals/cost/`.

`report` needs these lines in `docs/COST-BASELINE.md`:

```html
<!-- evals:cost:start -->
<!-- evals:cost:end -->
<!-- evals:full:start -->
<!-- evals:full:end -->
```
