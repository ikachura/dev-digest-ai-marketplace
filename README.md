# dev-digest-ai-marketplace

A [Claude Code](https://code.claude.com/docs) plugin marketplace for spec-driven development (SDD): you describe a feature, agents ask what is unclear, write a spec and a plan for you to approve, build it, review it and check every acceptance criterion. It works in your own repository and follows your project's rules.

Browse the plugins in the **[catalog site](https://ikachura.github.io/dev-digest-ai-marketplace/)**.

## The four plugins

| Plugin | What you get |
|---|---|
| [`sdd-engineering`](plugins/sdd-engineering/README.md) | The workflow: agents for spec, plan, code and verification; skills that run a plan, ask another model to review it, record insights and report what a session cost |
| [`architecture-review`](plugins/architecture-review/README.md) | A read-only agent that checks a change against the architecture rules written in your repository |
| [`research-tools`](plugins/research-tools/README.md) | A read-only agent that answers questions about your repository and public libraries, with sources |
| [`engineering-paved-path`](plugins/engineering-paved-path/README.md) | 12 engineering skills for TypeScript web projects (React, Next.js, Fastify, Drizzle, PostgreSQL, Zod, security and more) |

## Install

Run these in the root of your project:

```bash
claude plugin marketplace add ikachura/dev-digest-ai-marketplace --scope project
claude plugin install sdd-engineering@dev-digest-ai-marketplace --scope project
claude plugin list --json
```

The first command adds the marketplace, the second installs `sdd-engineering` and the three plugins it depends on, the third shows the installed versions and any errors. Then start a new Claude Code session. The choice is saved in `.claude/settings.json` of the project.

You need Claude Code (tested with 2.1.352), Git and, for `sdd-engineering`, Node.js 22 or newer. Details: `COMPATIBILITY.md` in each plugin.

Then ask in your own words, for example: "Write a spec: support tickets need a priority." A full example is in the [`sdd-engineering` README](plugins/sdd-engineering/README.md#example).

## Dependencies

```mermaid
graph TD
  sdd[sdd-engineering] -->|^1.0.0| arch[architecture-review]
  sdd -->|^1.0.0| research[research-tools]
  sdd -->|^1.0.0| path[engineering-paved-path]
  arch -->|^1.0.0| path
```

An arrow means "depends on". Each plugin can also be installed alone, together with what it depends on.

## Update

An update has three steps: refresh the catalog, update the plugin, start a new session.

```bash
claude plugin marketplace update dev-digest-ai-marketplace
claude plugin update sdd-engineering@dev-digest-ai-marketplace --scope project
claude plugin list --json
```

## Return to stable

There are two channels. **Latest** (`dev-digest-ai-marketplace`) is the `main` branch. **Stable** (`dev-digest-ai-marketplace-stable`) is the `stable` branch with exact, verified versions; it is created with the first release. To switch a project from latest to stable:

```bash
claude plugin uninstall sdd-engineering@dev-digest-ai-marketplace --scope project
claude plugin prune --scope project -y
claude plugin marketplace add ikachura/dev-digest-ai-marketplace#stable --scope project
claude plugin install sdd-engineering@dev-digest-ai-marketplace-stable --scope project
claude plugin list --json
```

Start a new session afterwards. Your specs, plans, code and other project files stay as they are. How to go back to latest, and what a return does not undo: [docs/RELEASES.md](docs/RELEASES.md).

## Before you trust it

A plugin runs with your permissions. [docs/SECURITY.md](docs/SECURITY.md) lists every hook, script and agent tool of each plugin. The guards on the read-only agents limit mistakes; they are not a sandbox.

## Documentation

- [Releases, channels, update and return](docs/RELEASES.md)
- [Security](docs/SECURITY.md)
- [Cost: method and results](docs/COST-BASELINE.md)
- [Contributing](CONTRIBUTING.md) and [plugin guidelines](docs/PLUGIN-GUIDELINES.md)

Questions and problems: [GitHub Issues](https://github.com/ikachura/dev-digest-ai-marketplace/issues).

## Licence

[MIT](LICENSE). Some skills come from other authors: see [THIRD-PARTY-NOTICES.md](plugins/engineering-paved-path/THIRD-PARTY-NOTICES.md). One of them, `next-best-practices`, has no licence stated upstream, and the licence of this repository does not cover it.
