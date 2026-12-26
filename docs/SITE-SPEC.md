# Catalog site

The [catalog site](https://ikachura.github.io/dev-digest-ai-marketplace/) is a static React site in `site/`. It has no backend: everything it shows is made from this repository when the site is built. This page says what the site does. The code is the source of truth.

## Screens

| Address | Screen |
|---|---|
| `#/` | Home: search field, numbers of plugins, skills and agents (each opens a filtered search), the first six plugins by name, the three newest releases |
| `#/search` | Search with filters and cards |
| `#/plugin/<name>` | One plugin |
| `#/artifact/<id>` | One skill or agent. The ID is `skill:<plugin>:<name>` or `agent:<plugin>:<name>` |
| `#/whats-new` | Every version section of every changelog |
| `#/getting-started` | Five commands with copy buttons |

Any other address, or a name that is not in the catalog, shows "Not found" with a link to search.

- **Top bar:** site name (home), Search, What's new, Getting started, quick search, theme switch.
- **Bottom:** repository link, short commit and build date (when the index is loaded; a local build with uncommitted changes says so in place of the commit), "Licences" (`site/public/licences.txt`).
- **Theme:** dark on the first visit, whatever the system says. The choice is kept in the browser; `site/public/theme-init.js` applies it before the first frame.
- **Texts:** every interface text is in `site/src/strings.ts`.

## Data

```mermaid
graph LR
  repo[marketplace.json, plugin files, git tags] --> script[scripts/build-index.mjs]
  script --> data["site/public: index.json, releases.json, stats.json, bodies/"]
  data --> vite[vite build] --> dist[site/dist]
```

Only plugins listed in `.claude-plugin/marketplace.json` appear. The shapes are in `site/src/types.ts`. Every file carries the same `buildId`.

### `index.json`

Top level: `buildId`, `schemaVersion`, `builtAt`, `commit` (`sha`, `short`, `local`), `repoUrl`, `marketplace`, `entries`.

| Entry | Fields |
|---|---|
| All | `type`, `id`, `name`, `plugin`, `description`, `text` (plain text for search), `path`, `body` (file with the documentation) |
| Plugin | `version`, `tagged`, `status`, `keywords`, `owner`, `supportChannel`, `lastEval`, `networkAccess`, `secrets`, `deprecation`, `dependencies` (`name`, `range`, `inCatalog`), `installCommand`, `contents` (`skills`, `agents`, `hooks`, `commands`, `mcpServers`) |
| Skill | `files`, `userOnly` |
| Agent | `model`, `tools`, `disallowedTools` |

| Value | Source |
|---|---|
| Name, version, description, keywords, dependencies | `.claude-plugin/plugin.json` of the plugin |
| Status, support channel, last eval, network access, secrets, deprecation | `catalog.json` of the plugin |
| Owner | `CODEOWNERS`, else the author in the manifest |
| Skills, agents | `skills/<name>/SKILL.md`, `agents/<name>.md` |
| Hooks, commands, MCP servers | `hooks/hooks.json`, `commands/`, `.mcp.json` |

### Other files

- `releases.json`: `items`, each with `plugin`, `version`, `date`, `tagged`, `markdown`, `path`. A section is a `## <version>` heading with a SemVer version; its date is a `YYYY-MM-DD` later in the heading. Sections without a version, such as "Unreleased", are left out.
- `stats.json`: `plugins`, `skills`, `agents`.
- `bodies/`: one file per entry. A plugin has `readme`, `changelog`, `compatibility`; a skill or agent has `doc`.

### Release tags

A release tag is `<plugin>--v<version>`. While the build finds no tag for a version, the site shows "Not tagged yet" next to it everywhere the version is shown. A build made after the tag is there shows the version without the mark.

## Search

Search runs in the browser ([MiniSearch](https://github.com/lucaong/minisearch), `site/src/lib/search.ts`).

- **Fields:** name, keywords (plugins only), description, documentation text.
- **Matching:** letter case does not matter; a query word matches the beginning of a word; a word of five or more letters may have one wrong, missing or extra letter.
- **Words:** one matching word is enough. "a", "an", "the", "for", "to", "of", "in", "with", "i", "need" are ignored unless the query has nothing else.
- **Order:** an exact name first; then by the number of query words matched; then by the best field matched (name, keywords, description, text); then by score, type and name.
- **Empty query:** all entries: plugins, skills, agents, each by name.
- **Filters:** type, status, plugin, keyword. Values of one filter widen the result, different filters narrow it. A skill or agent takes the status and keywords of its plugin.
- **Address:** `q`, `type`, `status`, `plugin`, `keyword` (repeatable). Changes add no history step. Unknown values are ignored.
- **Results:** count, 50 cards, "Show more" for the next 50. With no match: the query and a button that clears query and filters.
- **Quick search** (Cmd+K or Ctrl+K, or the button): the same rules without filters, at most 8 entries and "All results". Arrows move, Enter opens, Escape closes.

## Page contents

**Card:** type, name, description, status, version, "Part of <plugin>" for a skill or agent, "Installs <plugin>", Copy install. Matches in name and description are highlighted.

**Plugin page:**

- top: name, marks (type, status, version), description, deprecation notice, install command;
- facts: owner, support, last eval (and a warning if it ran on another version), keywords, network access, secrets, link to the directory at the catalog commit;
- dependencies with version ranges; a dependency outside the catalog has no link;
- contents: skills, agents, hooks, commands, MCP servers; missing kinds are left out;
- README, compatibility, changelog.

**Skill or agent page:** the way to its plugin, name as `<plugin>:<name>`, description, the plugin's install command and deprecation notice, the file's text without frontmatter, plugin version and status, a link to the file. A skill also lists its other files and says if only the user can start it. An agent shows model, allowed and disallowed tools; without a list of allowed tools it says the agent is not limited to one.

A missing optional value or text reads "Not provided". Copy install always copies `/plugin install <plugin>@dev-digest-ai-marketplace`. If the browser refuses the clipboard, the command is shown to copy by hand.

**What's new:** newest date first, then plugin name, then higher version; no date last. 50 items, then "Show more".

**Getting started:** add the marketplace, install a plugin for one project, reload plugins, update the catalog, update the plugin; then the difference between the two updates and a link to [RELEASES.md](RELEASES.md).

**Markdown** from the repository is rendered, then sanitised. HTML tags show as text, comments are hidden, images become links, relative links open on GitHub at the catalog commit.

**States:** placeholders while loading; Retry if the index or a text fails to load; "The catalog was updated" with Reload if page code and data come from different builds; "The catalog is empty" with a link to `CONTRIBUTING.md`.

The site requests only files from its own address. The production page sets a Content Security Policy (`site/vite.config.ts`).

## Build and publishing

The site needs Node.js 24 or newer. The index needs a git checkout with full history.

```bash
npm run build:index        # in the root: writes the data to site/public/
cd site
npm ci
npm run dev                # builds the index again, then starts the dev server
npm run typecheck
npm test
npm run build              # writes site/dist/
npm run preview            # serves site/dist/
```

The build stops, with the file and reason, if a required file or field is wrong. A missing optional one only prints a warning. In CI it also stops on uncommitted changes. The generated data and `site/dist/` are not committed.

| Workflow | Runs on | Does |
|---|---|---|
| `.github/workflows/site-build.yml` | pull requests | checks the lockfile registry, tests the index script and the site, builds; publishes nothing |
| `.github/workflows/pages.yml` | push to `main`, push of a `*--v*` tag, manual start | builds the newest `main` and publishes to GitHub Pages; a run from another ref only starts a run on `main` |

Publishing runs on `main` go one at a time. A failed run leaves the published site as it was; start it again with "Re-run all jobs" or "Run workflow". Push release tags one at a time: GitHub sends no event when more than three arrive at once.

## Add a component

**A plugin, skill or agent:** add its files as [CONTRIBUTING.md](../CONTRIBUTING.md) says. A new plugin also needs its line in `.claude-plugin/marketplace.json`. The site needs no code change.

**A user interface component** (from the free part of [affectUI](https://github.com/flohoeller/affectui)):

1. Copy the `-clean.tsx` file of the commit named in `site/public/licences.txt` into `site/src/components/ui/`.
2. Start it with a comment: origin, commit and "Changed:". Import only `react`, use theme tokens from `site/src/styles/theme.css`, keep motion within 200 ms, pass texts as props.
3. Add it to `COMPONENTS` in `site/src/styles/design.guard.test.ts`, to `site/public/licences.txt` and to the table below.
4. Run `npm run typecheck` and `npm test` in `site/`.

## Roles and components

All copies are the "clean" variant and are in `site/src/components/ui/`.

| Role | Component |
|---|---|
| Copy install and other actions | `button` |
| Search field | `text-field` |
| Keyboard hint of the quick search | `kbd` |
| Quick search window and its list | `dialog`, `scroll-area` |
| Card of an entry | `card` |
| Type, status, "Not tagged yet" | `badge` |
| Filters | `filter-menu` |
| Theme switch | `segmented-control` |
| Way from a skill or agent to its plugin | `breadcrumb` |
| Install and Getting started commands | `code-block` |
| Loading | `skeleton` |
| Nothing found, empty catalog, not found, load error | `empty-state` |
| Line between groups of facts | `separator` |

No role in this table needed an element of our own. The "Skip to content" button, which shows on keyboard focus and is not one of these roles, is a plain `button` element.
