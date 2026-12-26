# Changelog

Versions follow [Semantic Versioning](https://semver.org/).

## 1.0.1 — 2026-12-26

### Fixed

- The guard no longer blocks an empty format, such as `git show --format= --name-only HEAD`, which lists only the files of a commit.

## 1.0.0 — 2026-12-26

First release. Depends on `engineering-paved-path` `^1.0.0`.

- Agent `architecture-reviewer`: checks a change against the architecture rules written in the repository; verdicts `PASS`, `FAIL` and `NO RULES`.
- Guard: a hook that limits Bash calls of this agent to Git read commands.
