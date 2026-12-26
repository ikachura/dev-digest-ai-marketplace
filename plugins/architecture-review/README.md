# architecture-review

One read-only agent, `architecture-review:architecture-reviewer`. It collects the architecture rules that your repository has written down, checks a change against them, and reports each break with the place of the rule and of the code.

It does not look for bugs and gives no general advice.

## Install

```bash
claude plugin marketplace add ikachura/dev-digest-ai-marketplace
claude plugin install architecture-review@dev-digest-ai-marketplace
```

This also installs `engineering-paved-path`. Start a new session afterwards.

## Use

> Use architecture-review:architecture-reviewer to check this branch against main.

| Verdict | Meaning |
|---|---|
| `PASS` | rules found, no blocker |
| `FAIL` | at least one blocker |
| `NO RULES` | the repository has no written architecture rules; the report lists the places searched |

## Where the rules come from

- `CLAUDE.md` and `AGENTS.md`, in the root and in the folders of the changed files;
- the files they import and the architecture documents they name;
- `ARCHITECTURE.md`, `docs/architecture*` and folders with architecture decision records.

The skills `engineering-paved-path:onion-architecture` and `engineering-paved-path:frontend-architecture` are used only if your project says that it follows that architecture, for example with this line in `CLAUDE.md`:

> The backend follows onion architecture.

## Rights and guard

- **Tools:** Read, Grep, Glob, Bash, Skill. It has no tool that edits files.
- **Guard:** a `PreToolUse` hook checks every Bash call of this agent before it runs and allows one Git read command: `status`, `diff`, `log`, `show`, `blame`, `merge-base`, `rev-parse`, `ls-files`, `branch --show-current`. Options that write a file or start a program, pipes, redirects and variables are blocked, and the agent is told why.
- **Everyone else:** the hook starts for each Bash call in your session, sees that the caller is not this agent, and ends without a message.
- **Without Node.js:** Bash calls of this agent are blocked with a reason. Nothing else is affected.
- **Limits:** the guard prevents mistakes, it is not a sandbox. `git diff` still uses an external diff program or text converter if your own Git configuration names one.
- **Model:** Sonnet.

Compatibility: [COMPATIBILITY.md](COMPATIBILITY.md). Changes: [CHANGELOG.md](CHANGELOG.md). Questions and problems: [GitHub Issues](https://github.com/ikachura/dev-digest-ai-marketplace/issues).
