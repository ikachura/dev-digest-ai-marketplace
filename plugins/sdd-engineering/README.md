# sdd-engineering

Spec-driven development for any repository: request → spec → plan → code → reviews → verification → retro. You approve the spec
and the plan; the agents do the rest within their rights.

## Install

```bash
claude plugin marketplace add ikachura/dev-digest-ai-marketplace --scope project
claude plugin install sdd-engineering@dev-digest-ai-marketplace --scope project
```

The three plugins it depends on are installed with it. Start a new session afterwards.

## What is in it

| Agent | Does | May change |
|---|---|---|
| `sdd-engineering:spec-creator` | asks questions, then writes one spec with testable criteria and a list of which criteria cover each of your requirements | draft specs in the spec folder |
| `sdd-engineering:implementation-planner` | checks the approved spec against the code, asks, returns a plan; no plan while a mandatory requirement has no criterion | nothing; the main session saves the plan |
| `sdd-engineering:implementer-backend` | one unit without a user interface: server, data, library, CLI, script | the files of its unit |
| `sdd-engineering:implementer-frontend` | one unit whose main result is a user interface | the files of its unit |
| `sdd-engineering:plan-verifier` | gives every criterion its own verdict with evidence | nothing |

| Skill | Does |
|---|---|
| `/sdd-engineering:run-plan` | runs an approved plan: units, two reviews, fixes, verification |
| `/sdd-engineering:cross-model-review` | optional: your own Codex CLI reviews the plan, only with your consent |
| `/sdd-engineering:workflow-retro` | what the session cost, by agent, and what to change; only when you type it |
| `/sdd-engineering:engineering-insights` | records a non-obvious lesson in the nearest `INSIGHTS.md` |

It also uses `research-tools:researcher`, `architecture-review:architecture-reviewer` and the skills of `engineering-paved-path`.

## Where files are saved

| File | Place |
|---|---|
| Spec | `specs/SPEC-NN-<slug>.md` |
| Plan | next to its spec: `specs/SPEC-NN-<slug>.plan.md` |
| Retro | `retros/` (it quotes your messages: add the line `/retros/` to `.gitignore`) |
| Retro ledger | one row per retro in `docs/retros/ledger.md` |

For another spec folder inside the project, write this line in the root `CLAUDE.md` or `AGENTS.md`:

```
SDD specs folder: docs/specs
```

## What your project should say

The agents read the root `CLAUDE.md` and `AGENTS.md`. Name there the test and typecheck commands and your architecture rules. Your
instructions win over those of the plugin, except for the guards and the consent rules (sending a plan to another model, commits).

## Permissions

- File edits: Claude Code asks for them as usual, or start the session with `--permission-mode acceptEdits`.
- Bash: the implementers run the test and typecheck commands of your project. To avoid questions, allow them in your settings,
  for example `Bash(npm test *)` and `Bash(npm run typecheck *)`.
- Commits happen only if you allow them for the run. Nothing is ever pushed.
- Two guards work right after the installation: `plan-verifier` can run only Git read commands and your test, typecheck and lint
  scripts; `spec-creator` can write only drafts in the spec folder. They limit mistakes; they are not a sandbox, because a test
  script runs your project's code.

## Example

1. "Write a spec: support tickets need a priority." → `spec-creator` returns questions, for example which priorities there are and
   what old tickets get. You answer.
2. It saves `specs/SPEC-02-ticket-priority.md` as a draft. You read it and say "I approve the spec".
3. `implementation-planner` checks it against the code and asks how to run the work. You choose `single-thread` or `multi-agent`. The plan
   is saved as `specs/SPEC-02-ticket-priority.plan.md`.
4. You decide about the Codex review, read the plan and say "I approve the plan, commits allowed".
5. `/sdd-engineering:run-plan specs/SPEC-02-ticket-priority.plan.md` builds the units, runs the architecture review and a bug review,
   fixes what they find, and lets `plan-verifier` check every criterion.
6. You read the matrix, push the branch yourself and, if you like, type `/sdd-engineering:workflow-retro`.

## Help

[Issues](https://github.com/ikachura/dev-digest-ai-marketplace/issues) · [COMPATIBILITY.md](COMPATIBILITY.md) · [CHANGELOG.md](CHANGELOG.md)
