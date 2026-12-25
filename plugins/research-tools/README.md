# research-tools

One read-only agent, `research-tools:researcher`. It answers a question from your repository, from public web pages, or from both, and returns a report with a source and a confidence for every finding. It says so when it could not find something.

The plugin has no skills, hooks, scripts, MCP servers or dependencies.

## Install

```bash
claude plugin marketplace add ikachura/dev-digest-ai-marketplace
claude plugin install research-tools@dev-digest-ai-marketplace
```

Start a new session afterwards.

## Use

Ask Claude in your own words, or name the agent:

> Use research-tools:researcher: does our Fastify version support `routeOptions.config`, and where do we use it?

The report has the sections Answer, Findings, Options / differing views, Not found, Open questions & next steps, and Sources.

## Rights and data

- **Tools:** Read, Grep, Glob, WebSearch, WebFetch. It cannot edit files or run commands.
- **Network:** search queries and page addresses go to other servers. The agent is told to write them only from public names, versions and general error texts, never from code, file content, internal names, issue text or credentials. This is an instruction, not a technical block. For a project where even a mistake is not acceptable, deny WebSearch and WebFetch in your permission settings; the agent then works on the repository only.
- **Model:** Sonnet.

Compatibility: [COMPATIBILITY.md](COMPATIBILITY.md). Changes: [CHANGELOG.md](CHANGELOG.md). Questions and problems: [GitHub Issues](https://github.com/ikachura/dev-digest-ai-marketplace/issues).
