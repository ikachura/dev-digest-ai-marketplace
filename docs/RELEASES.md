# Releases

## Versions

- Each plugin has its own version `x.y.z` in `plugins/<name>/.claude-plugin/plugin.json`, and only there.
- Any change of plugin content needs a higher version. `catalog.json` and `evals/` are not content.
- Patch: a fix that keeps behavior. Minor: new behavior that existing use survives. Major: a change that breaks existing use; plugins that depend on it then need a new range.
- A release tag is `<plugin>--v<version>`, for example `sdd-engineering--v1.0.0`. It points to a commit of `main` with green CI.
- A published tag is never moved or deleted. A repository ruleset prevents it. The one exception is [removal of copied text](SECURITY.md#removal-of-copied-text).

A direct install from `main` gets the version that is in `main`, tagged or not. So **tag right after the merge**.

## Channels

| Channel | Marketplace name | Source | Versions |
|---|---|---|---|
| latest | `dev-digest-ai-marketplace` | `main` | newest; dependencies by range `^x.y.z` |
| stable | `dev-digest-ai-marketplace-stable` | `stable` | verified; dependencies pinned to exact versions |

Stable pins exact versions because a range pulls the newest matching tag, even from the stable branch.

## Release order

Dependencies go first: `engineering-paved-path`, `research-tools`, `architecture-review`, `sdd-engineering`.

Run from the repository root.

1. On a release branch, set the changelog dates. With a clean tree, run the evals (this costs money):
   ```bash
   npm run evals -- suite --label 1.0.0
   ```
2. Update `lastEval` in the `catalog.json` files, open a pull request, wait for CI, merge.
3. On the merge commit, check that CI is green, then check, tag and push one plugin at a time:
   ```bash
   git switch main && git pull --ff-only
   gh run list --repo ikachura/dev-digest-ai-marketplace --commit "$(git rev-parse HEAD)" --workflow validate.yml
   for p in engineering-paved-path research-tools architecture-review sdd-engineering; do
     node scripts/check-release.mjs $p && claude plugin tag plugins/$p --dry-run && claude plugin tag plugins/$p --push || break
   done
   ```
   Do not use `git push --tags`: GitHub creates no event when more than three tags are pushed at once.

`check-release.mjs` refuses a release unless every eval case that uses the plugin passed on exactly this content, for the plugin and its dependencies.

In a later release, tag only the plugins whose version changed, for example `claude plugin tag plugins/sdd-engineering --push`.

## Move stable

Create the channel after the first release:

```bash
git switch -c stable sdd-engineering--v1.0.0 && node scripts/make-stable.mjs && npm run validate -- --claude \
  && git commit -am "chore: stable channel at 1.0.0" && node scripts/check-stable.mjs && git push -u origin stable
```

`stable` is protected against deletion and force-push.

To move it to a newer release later, first use that release for real and be satisfied with it. Then, on the `stable` branch, bring in the commit of its release tag with a normal commit (no force-push), run `node scripts/make-stable.mjs`, `npm run validate -- --claude`, commit, run `node scripts/check-stable.mjs` and push. `check-stable.mjs` fails if a plugin differs from its tag in anything but the dependency versions.

## Update a project

Three steps, because the catalog, the installed plugin and the running session are separate things.

1. **Catalog:** learn what is new. The installed version does not change yet.
   ```bash
   claude plugin marketplace update dev-digest-ai-marketplace
   claude plugin list --json
   ```
2. **Plugin:** install the new version.
   ```bash
   claude plugin update sdd-engineering@dev-digest-ai-marketplace --scope project
   claude plugin list --json
   ```
3. **Session:** start a new Claude Code session. A running one keeps the old version.

If a release changed a dependency too, run the update command with that plugin's name and check the list again.

## Return to stable

```bash
claude plugin uninstall sdd-engineering@dev-digest-ai-marketplace --scope project
claude plugin prune --scope project -y
claude plugin marketplace add ikachura/dev-digest-ai-marketplace#stable --scope project
claude plugin install sdd-engineering@dev-digest-ai-marketplace-stable --scope project
claude plugin list --json
```

All four plugins should show the stable versions, without errors. Start a new session.

Back to latest:

```bash
claude plugin uninstall sdd-engineering@dev-digest-ai-marketplace-stable --scope project
claude plugin prune --scope project -y
claude plugin install sdd-engineering@dev-digest-ai-marketplace --scope project
```

Both marketplaces stay registered. Only one copy of each plugin should be enabled; `claude plugin list --json` shows it.

## What a return does not undo

- Specs, plans, code, retros and `INSIGHTS.md` entries that the newer version wrote stay as they are. The plugins keep no user data outside your project.
- Commits you allowed stay in Git.
- `.claude/settings.json` keeps the marketplace entries.
- Data already sent to a web search or to another model cannot be taken back.
- Anything a bad version changed outside its own files must be checked and reverted by hand: [SECURITY.md](SECURITY.md#after-a-dangerous-release).

## The whole path from an empty state

Get 1.0.0, update, and return. Start in a project without these plugins:

```bash
claude plugin marketplace add ikachura/dev-digest-ai-marketplace#sdd-engineering--v1.0.0 --scope project
claude plugin install sdd-engineering@dev-digest-ai-marketplace --scope project
claude plugin marketplace add ikachura/dev-digest-ai-marketplace --scope project
claude plugin update sdd-engineering@dev-digest-ai-marketplace --scope project
```

After the second command `sdd-engineering` is 1.0.0; its dependencies are the newest tagged 1.x versions. The third switches the source of the same marketplace and keeps 1.0.0 installed. The fourth brings 1.1.0. Then use [Return to stable](#return-to-stable). Check each state with `claude plugin list --json` and start a new session.

These steps were run on the released versions on 2026-12-26, from an empty Claude Code configuration. The states of the demo project are in [Installed versions](evals/INSTALLED.md).

## Release notes on the evals

A case that failed and passed later on the same plugin content is named here.

| Release | Case | What happened |
|---|---|---|
| all four at 1.0.0 | `run-plan-gates` | Failed in record `2026-12-26-1.0.0`: the agent wrote the fix with a shell script, and the check saw only Edit and Write. The check was corrected and the same stored output was graded again: passed. |
| `sdd-engineering` 1.1.0 | `requirement-coverage` | Failed in record `2026-12-26-1.1.0`: the agent linked the open requirement to its criteria and wrote that its length is open, which its prompt allows. The check accepted only "no criterion". It was corrected, and the case ran again on both versions: failed on 1.0.0, passed on 1.1.0. |
