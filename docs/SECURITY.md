# Security

A plugin runs on your computer with your permissions. Read this before you install one.

## Rules for every plugin

- No secrets: no credentials, keys or tokens.
- No absolute paths, such as a path into someone's home folder.
- No MCP server, background process or script that sends data over the network.
- Project content goes to another AI provider on one path only: the optional `cross-model-review` step, after your consent.

`npm run validate` checks parts of this (secret patterns, home paths, servers). It cannot find everything; review the text of a change as well.

## What each plugin runs and may do

| Plugin | Hooks | Scripts | Agents and their tools |
|---|---|---|---|
| `engineering-paved-path` | none | `skills/typescript-expert/scripts/ts_diagnostic.py` | no agents |
| `research-tools` | none | none | `researcher`: Read, Grep, Glob, WebSearch, WebFetch |
| `architecture-review` | `PreToolUse` on `Bash` | `hooks/guard.sh`, `hooks/readonly-bash.mjs` | `architecture-reviewer`: Read, Grep, Glob, Bash (guarded), Skill |
| `sdd-engineering` | `PreToolUse` on `Bash` and on `Edit`, `Write` | `hooks/guard.sh`, `hooks/readonly-bash.mjs`, `hooks/spec-write.mjs`, `skills/workflow-retro/scripts/collect.mjs` | `spec-creator`: Read, Grep, Glob, Edit and Write (guarded), Skill. `implementation-planner`: Read, Grep, Glob, Skill. `implementer-backend`, `implementer-frontend`: Read, Grep, Glob, Edit, Write, Bash, Skill. `plan-verifier`: Read, Grep, Glob, Bash (guarded), Skill |

### Notes on the scripts

- **`ts_diagnostic.py`** (Python 3): nothing starts it automatically. When run, it executes `npx tsc`, `node -v` and `grep` in the current project. Without TypeScript installed there, `npx` can download an unrelated package named `tsc`.
- **`guard.sh`**: the hooks start it on every matching tool call of your session. For a caller that is not the guarded agent it exits without a message. It starts Node only for the guarded agent.
- **`collect.mjs`**: runs only when you type `/sdd-engineering:workflow-retro`. It reads the local Claude Code transcripts of the chosen session, runs Git read commands, and writes its report into your project. The report quotes your messages.
- **Skills** can ask Claude to run commands, for example `run-plan` runs your tests and `cross-model-review` runs your Codex CLI. Your permission settings apply. The `allowed-tools` line of the upstream `drizzle-orm-patterns` skill, which approved every Bash command while the skill was active, was removed.
- **Network:** `researcher` sends search queries and page addresses to other servers; it is told to use public terms only, which is an instruction and not a technical block. Commands in skills, such as `npm` or `npx`, can download packages.

## Your project's test commands run your project's code

The implementers and `plan-verifier` run the test, typecheck and lint commands of your project. Those commands execute whatever your project (and its dependencies) put there, including `pre` and `post` scripts. Do not run the workflow on a repository whose code you do not trust.

## Guards

Two hooks limit three agents:

- `architecture-review:architecture-reviewer` may run only Git read commands.
- `sdd-engineering:plan-verifier` may also run your `test`, `typecheck`, `type-check` and `lint` scripts through npm, pnpm or yarn.
- `sdd-engineering:spec-creator` may write only draft specs, directly in the spec folder inside your project.

A guarded call is one command: no pipes, redirects, chaining or variables, and Git only for reading.

**The guards are not a sandbox.** They stop mistakes of an agent. They do not contain hostile code. Known limits:

- **Allowed scripts run your project's code**, which can do anything you can. A `lint` script that itself contains `--fix` will change files.
- **Cut-off input:** if the hook input is cut off before the field `agent_type`, it names no caller, and the call passes.
- **No Node.js:** the guarded agent's call is blocked. Without Node the hook cannot parse its input, so another caller would also be blocked if its input held that agent's `agent_type` pair unescaped in a nested field. `Bash`, `Edit` and `Write` inputs have no such field.
- **Your Git configuration:** Git read commands still start the programs you configured, such as an external diff, a text converter, a `clean` filter, a file system monitor or a signature check. In a partial clone they can also fetch missing objects from the remote.
- **Words after `npm test`:** a plain word or a folder is passed on as a test filter, but some tools read it as a task or a program: with `"test": "make test"`, `npm test deploy` also runs `make deploy`, and `node --test` starts the `index.js` of a folder.
- **`CDPATH`:** if you export this variable in bash, `cd <folder>` can lead to another folder than the one the guard checked. Do not export it.
- **The researcher** is only told not to send project content to the web. That is an instruction, not a technical block.
- **Absolute paths to npm or pnpm are blocked.** If the bare name does not work in the agent's shell, the main session runs the checks and hands the results to `plan-verifier`. The same applies to projects that use another tool.
- Other agents and the main session are not guarded at all.

If a guard cannot run its check, the call of the guarded agent is blocked. Use your Claude Code permission settings and, where it matters, a sandbox or a disposable machine.

## After a dangerous release

### If you use the plugins

1. Stop the session.
2. Remove the plugin and its dependencies:
   ```bash
   claude plugin uninstall sdd-engineering@dev-digest-ai-marketplace --scope project
   claude plugin prune --scope project -y
   ```
3. Or switch to the stable channel: [RELEASES.md](RELEASES.md#return-to-stable).
4. Check what the bad version did: `git status`, `git log` and `git diff` in your project, and files outside it. Removing the plugin does not undo changes, commits or data already sent.
5. Replace any credential that may have been exposed.

### If you maintain the marketplace

1. Open an issue that names the plugin and version and says what users must do. Do not put secrets into it.
2. Fix or revert on `main` through a pull request, with a **higher** version. Tag it right after the merge: [RELEASES.md](RELEASES.md#release-order). Do not move or delete the old tag.
3. If `stable` holds the bad version, move `stable` to a good one.
4. If nothing replaces it, set `status` to `deprecated` with a notice in `catalog.json`.

## Removal of copied text

Some skills were written by other people; each is listed in [THIRD-PARTY-NOTICES.md](../plugins/engineering-paved-path/THIRD-PARTY-NOTICES.md).

**Where to object:** open an issue at <https://github.com/ikachura/dev-digest-ai-marketplace/issues>.

The maintainer then removes the text everywhere it is published. This is the only case in which a release tag may be moved or deleted.

1. Remove the skill, or replace it with newly written text under the same name, on `main` through a pull request, with a higher version of the plugin.
2. Release that version.
3. Switch off the tag protection: repository Settings → Rules → Rulesets → `release-tags` → Enforcement status **Disabled**.
4. Delete every release tag whose commit holds the text. Where a dependency range or the stable channel still needs that version, create the tag again on a commit without the text.
5. Set the ruleset back to **Active** at once.
6. Update `stable` so that it holds no copy of the text.
7. Say in the changelog and the issue what was removed. Copies already installed keep the text until their owners reinstall the plugin.

These steps have not been rehearsed.

## Report a problem

Open a [GitHub Issue](https://github.com/ikachura/dev-digest-ai-marketplace/issues). It is public: leave out secrets and private code.
