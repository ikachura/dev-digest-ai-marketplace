# Plugin guidelines

## Structure

| Path in `plugins/<name>/` | Required | Content |
|---|---|---|
| `.claude-plugin/plugin.json` | yes | the manifest |
| `catalog.json` | yes | facts the manifest cannot hold |
| `README.md` | yes | what it does, how to install and use it, what it may change |
| `CHANGELOG.md` | yes | one `## <version>` entry per version |
| `COMPATIBILITY.md` | yes | tested Claude Code version and everything else it needs |
| `agents/<agent>.md` | no | the frontmatter `name` equals the file name |
| `skills/<skill>/SKILL.md` | no | the frontmatter `name` equals the folder name |
| `hooks/` | no | `hooks.json` and the scripts it starts |
| `evals/` | no | behavior eval cases |

**Plugin content** is every file of the folder except `catalog.json` and `evals/`. It is what versions and release tags are about.

A plugin reads only its own folder, the plugins it depends on and documented files of the user's project.

## Manifest: `plugin.json`

| Field | Value |
|---|---|
| `name` | the folder name, also used in the marketplace entry |
| `version` | `x.y.z`; it stands only here, not in `marketplace.json` |
| `description` | one or two sentences |
| `author` | `{"name": "ikachura"}`, without an email address |
| `homepage`, `repository` | links into this repository |
| `license` | `MIT` |
| `keywords` | words to find the plugin |
| `dependencies` | list of `{"name": "...", "version": "^x.y.z"}`; left out when there are none |

## Metadata: `catalog.json`

All seven keys are required and no other key is allowed. The schema is [catalog.schema.json](catalog.schema.json).

| Key | Value |
|---|---|
| `schemaVersion` | `1` |
| `status` | `experimental`, `approved` or `deprecated` |
| `supportChannel` | `{"label": "...", "url": "https://..."}` |
| `networkAccess` | `{"used": true or false, "details": "a full sentence, also when false"}`; describes this plugin's own components, not its dependencies |
| `secrets` | list of `{"name", "purpose", "required"}` that the user must provide; `[]` if none |
| `lastEval` | `{"date": "YYYY-MM-DD", "pluginVersion": "x.y.z", "record": "docs/evals/records/<file>.json"}`, or `null` while no recorded result used the plugin |
| `deprecation` | `{"notice": "...", "replacement": "a plugin name or free text, or null"}` when `status` is `deprecated`, else `null` |

`lastEval` says when and on which version the newest recorded eval that used the plugin ran. It does not say that it passed.

## Dependency rules

- A dependency must exist in this marketplace, and its version must be inside the declared range.
- No cycles.
- On `main` the range is `^x.y.z`. The `stable` branch pins exact versions; `scripts/make-stable.mjs` writes them, do not do it by hand.
- Refer to another plugin's agent or skill by its full name `plugin:component`.
- If a needed skill cannot be loaded, the agent names it in its report and does not claim to have used it.

## Content rules

- English. Cyrillic text is allowed only in eval inputs.
- No tie to one project: no paths, packages, commands, scripts or MCP tools that exist only there.
- No secrets and no absolute home paths.
- No MCP servers, language servers, monitors, channels, background processes or symbolic links.
- A skill's `allowed-tools` must not approve every `Bash`, `Write` or `Edit` call. Limit it, for example `Bash(git log *)`.
- Text from another author needs its origin, author, licence and changes in `THIRD-PARTY-NOTICES.md`.
- The project's own instructions win over a plugin's, except for the guards and the consent rules.

## Checks

CI fails a pull request or a push to `main` when one of these is true. Run them locally from the repository root.

| Check | Fails when | Local command |
|---|---|---|
| 1 | `claude plugin validate --strict` fails for the marketplace or a plugin | `npm run validate -- --claude` |
| 2 | folder, manifest name and catalog entry differ, or an agent or skill name differs from its file | `npm run validate` |
| 3 | a dependency or a full name does not exist, or a version is outside a range | `npm run validate` |
| 4 | a required file or owner is missing, or `catalog.json` is invalid or its `lastEval` does not match the records | `npm run validate` |
| 5 | a project tie, home path, likely secret, Cyrillic text, server, background process or unlimited `allowed-tools` is found | `npm run validate` |
| 6 | the changelog has no entry for the version | `npm run validate` |
| 7 | a plugin with a release tag changed its content without a higher version than on the base | `npm run validate -- --base origin/main` |
| D6 | the two copies of `guard.sh` or `readonly-bash.mjs` differ | `npm run validate` |
| LINK | a relative link or a `${CLAUDE_PLUGIN_ROOT}` / `${CLAUDE_SKILL_DIR}` path in a plugin does not exist | `npm run validate` |
| tests | a test of the scripts or guards fails | `npm test` |

A line of output is `[check] file:line: reason`. A justified exception for check 5 or LINK goes into `scripts/validate-allow.json` as `file`, `pattern` and `reason`.

## Evals

Behavior evals are not part of CI. `npm run evals -- suite --dry-run` lists the cases without a model call. Running them costs money and uses a shared budget: see [evals/README.md](evals/README.md).

## Pull request checklist

The checklist is in [CONTRIBUTING.md](../CONTRIBUTING.md#pull-request-checklist).
