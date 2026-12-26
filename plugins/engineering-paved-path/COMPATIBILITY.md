# Compatibility

| What | Status |
|---|---|
| Claude Code 2.1.352 | the version this plugin is tested with |
| Claude Code 2.1.110 | named as the minimum in the course lesson; **not verified** |

## What else is needed

- **To install and load the skills:** nothing. The plugin has no hooks, agents, MCP servers or dependencies, and does not need Node.js.
- **For one optional script:** `skills/typescript-expert/scripts/ts_diagnostic.py` needs Python 3, Node.js with `npx`, `grep` and a POSIX shell. Nothing starts it automatically. Install TypeScript in the project first: without it, `npx tsc` can download an unrelated package named `tsc`.
- **For rendering diagrams to files:** the Mermaid CLI (`mmdc`), if you want it. Markdown viewers such as GitHub render the diagrams without it.

## Versions the skills write about

The skills do not check your versions. Compare their advice with the documentation of the version you use.

- `next-best-practices`: Next.js 14 to 16. Upstream has retired it in favour of the Next.js documentation; see `THIRD-PARTY-NOTICES.md`.
- `react-best-practices`: React 19, with notes for React 18.
- `zod`: mostly the Zod 3 API, with notes on Zod 4.
- `security`: examples for React, Express, MongoDB and JWT; the general rules apply to other stacks.
