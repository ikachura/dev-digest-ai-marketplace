# Changelog

## 1.0.0 — 2026-12-26

First version, extracted from the agent workflow of a course project and made independent of it.

- Agents: `spec-creator`, `implementation-planner`, `implementer-backend`, `implementer-frontend`, `plan-verifier`.
- Skills: `run-plan`, `cross-model-review`, `workflow-retro`, `engineering-insights`.
- Guards (hooks): `plan-verifier` can run only read-only commands; `spec-creator` can write only draft specs in the spec folder.
- Depends on `engineering-paved-path`, `research-tools` and `architecture-review`, each `^1.0.0`.
