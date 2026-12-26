# Contributing

The full rules are in [docs/PLUGIN-GUIDELINES.md](docs/PLUGIN-GUIDELINES.md). This page is the short path to a pull request.

## Setup

You need Node.js 22 or newer, Git and Claude Code 2.1.352. The repository has no dependencies, so there is nothing to install for the checks.

```bash
npm test
npm run validate -- --claude --base origin/main
```

`npm test` runs the tests of the scripts and guards. `validate` runs the checks of the marketplace and its plugins. Both are free: no model call, no key. CI runs the same on every pull request and every push to `main`.

## What a plugin consists of

```
plugins/<name>/
  .claude-plugin/plugin.json   manifest: name, version, description, author, homepage, repository, license, keywords, dependencies
  catalog.json                 metadata: schemaVersion, status, supportChannel, networkAccess, secrets, lastEval, deprecation
  README.md  CHANGELOG.md  COMPATIBILITY.md
  agents/  skills/  hooks/     what the plugin provides
  evals/                       behavior evals
```

A new plugin also needs an entry in `.claude-plugin/marketplace.json` and its own line in `CODEOWNERS`.

## Rules in short

- Everything is in English. Non-English samples are allowed only inside eval inputs.
- Nothing is tied to one project: no private paths, packages, commands or MCP servers.
- No secrets, no absolute paths, no MCP servers, no background processes, no scripts that send data over the network.
- A dependency is declared with a `^x.y.z` range. Another plugin's agent or skill is written with its full name, such as `research-tools:researcher`.
- A change of plugin content needs a higher version and a changelog entry.

## Pull request checklist

- [ ] `npm test` passes.
- [ ] `npm run validate -- --claude --base origin/main` passes.
- [ ] Plugin content changed: the version in `plugin.json` is higher and `CHANGELOG.md` has its entry.
- [ ] `README.md`, `COMPATIBILITY.md` and `catalog.json` of the plugin still tell the truth (network access, secrets, tools).
- [ ] A new or changed hook, script or agent tool is listed in [docs/SECURITY.md](docs/SECURITY.md).
- [ ] Copied text: origin, author, licence and changes are in `THIRD-PARTY-NOTICES.md`.
- [ ] A new guarantee about behavior has a test or an eval case that fails without it.

## Review

`main` accepts changes only through a pull request with green CI. No approval is required, because the repository has one owner and GitHub does not let an author approve their own pull request.

A team should also turn on **Require review from Code Owners** in the ruleset of `main` (Settings → Rules → Rulesets → `main` → Require a pull request before merging), with at least one required approval. Then the owner named in `CODEOWNERS` must approve.

## Releases

Behavior evals are run by the maintainer before a release, on their own machine, because they cost money. See [docs/RELEASES.md](docs/RELEASES.md).
