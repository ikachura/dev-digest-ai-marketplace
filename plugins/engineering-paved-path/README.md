# engineering-paved-path

Twelve skills with engineering guidance for TypeScript web projects. Claude loads a skill when your task matches its description. The plugin has no agents, hooks, MCP servers or dependencies.

Your project's own rules (`CLAUDE.md`, `AGENTS.md`) come before the skills.

## Install

```bash
claude plugin marketplace add ikachura/dev-digest-ai-marketplace
claude plugin install engineering-paved-path@dev-digest-ai-marketplace
```

Start a new session afterwards. To load a skill yourself, use its full name, for example `/engineering-paved-path:zod`. `next-best-practices` is loaded only by Claude, not by a command.

## Skills

| Skill | Use it for |
|---|---|
| `onion-architecture` | backend layers by role, import directions, where a rule, a query or an external call belongs |
| `frontend-architecture` | placing components, hooks, helpers and data access; splitting components |
| `react-best-practices` | React components, state and hooks |
| `react-testing-library` | component and hook tests with Vitest |
| `next-best-practices` | Next.js App Router, server and client components, data and assets |
| `fastify-best-practices` | Fastify routes, plugins, schemas, hooks and deployment |
| `drizzle-orm-patterns` | Drizzle schemas, relations, queries, transactions and migrations |
| `postgresql-table-design` | PostgreSQL tables, types, constraints and indexes |
| `zod` | Zod schemas, parsing, errors and type inference |
| `typescript-expert` | types, compiler performance, migrations and tooling |
| `security` | reviewing and writing code against the OWASP Top 10:2025 |
| `mermaid-diagram` | Mermaid diagrams in Markdown |

## Good to know

- **Context:** the descriptions of the skills are part of every session in which the plugin is enabled. The full text is loaded only when a skill is used.
- **Permissions:** no skill of this plugin grants tools by itself; your own permission settings apply. The upstream `drizzle-orm-patterns` did (`allowed-tools` with `Bash`), and that line is removed here.
- **Script:** `typescript-expert` contains one diagnostic script that you can run yourself. It runs `tsc` and `grep` in your project. See [COMPATIBILITY.md](COMPATIBILITY.md).
- **References to other tools:** `typescript-expert` names expert agents, and `zod` and `next-best-practices` name other skills, that are not part of this plugin.

## Licence and origin

The marketplace repository is under the MIT licence. Ten skills come from other authors: [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md) gives the source, author, licence and changes of each. `next-best-practices` has no licence stated upstream, and the licence of this repository does not cover it.

Changes: [CHANGELOG.md](CHANGELOG.md). Questions and problems: [GitHub Issues](https://github.com/ikachura/dev-digest-ai-marketplace/issues).
