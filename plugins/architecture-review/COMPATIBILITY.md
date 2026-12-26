# Compatibility

| What | Status |
|---|---|
| Claude Code 2.1.352 | the version this plugin is tested with |
| Claude Code 2.1.110 | named as the minimum in the course lesson; **not verified** |

## What else is needed

- **The plugin `engineering-paved-path`**, `^1.0.0`: installed together with this one.
- **Git**, and a project that is a Git repository.
- **Node.js 18 or newer** for the guard; tested with Node.js 24. It is searched on `PATH`, then in nvm, Homebrew, `/usr/local/bin` and Volta. Without it, Bash calls of the reviewer are blocked with a reason; everything else in your session works as before.
- **A POSIX shell** (`sh`) with `grep` and `tr`: macOS or Linux. Windows is not tested.
