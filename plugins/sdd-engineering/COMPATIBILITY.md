# Compatibility

| Needed | Version | Notes |
|---|---|---|
| Claude Code | tested with 2.1.352 | The minimum 2.1.110 named in the course lesson is **not verified**. |
| Node.js | 22 or newer | For the guards and for the script of `workflow-retro`. Without Node.js the guards block the Bash calls of `plan-verifier` and the file edits of `spec-creator`; nobody else is affected. |
| Git | any recent version | Reviews, `plan-verifier` and `run-plan` read the diff. |
| A POSIX shell (`sh`) | — | Starts the guards. Tested on macOS; Windows without a POSIX shell is not tested. |
| Codex CLI | optional | Only for `cross-model-review`. Without it the plan says that this review was not done, and the workflow goes on. |

- **Plugins:** `engineering-paved-path`, `research-tools` and `architecture-review` are installed as dependencies.
- **Project:** any language. `plan-verifier` can start only the scripts `test`, `typecheck`, `type-check` and `lint` through npm,
  pnpm or yarn. For other tools the main session runs the checks and hands over the results.
- **Specs written with 1.0.0:** they do not need the section "Requirements coverage", new in 1.1.0. But the planner now
  refuses a spec, also an older one, with a mandatory requirement that has no criterion. Let `spec-creator` add the criterion.
- **Skills by technology:** React, Next.js, Fastify, Drizzle, PostgreSQL, Zod and TypeScript. A project without them uses
  the workflow without these skills.
