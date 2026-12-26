# Changelog

## 1.1.0 — 2026-12-26

- Added: a spec has the section "Requirements coverage". It lists every mandatory requirement of the request and of your answers
  with the criteria that cover it. If one has no criterion, `spec-creator` reports the spec as not finished and names it.
- Added: `implementation-planner` returns no plan for a spec with a mandatory requirement that has no criterion, and names it.
  Specs without the new section, such as those written with 1.0.0, are planned as before.

## 1.0.0 — 2026-12-26

First version, extracted from the agent workflow of a course project and made independent of it.

- Agents: `spec-creator`, `implementation-planner`, `implementer-backend`, `implementer-frontend`, `plan-verifier`.
- Skills: `run-plan`, `cross-model-review`, `workflow-retro`, `engineering-insights`.
- Guards (hooks): `plan-verifier` can run only read-only commands; `spec-creator` can write only draft specs in the spec folder.
- Depends on `engineering-paved-path`, `research-tools` and `architecture-review`, each `^1.0.0`.
