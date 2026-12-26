# Changelog

## 1.1.0 — 2026-12-26

- Added: a spec has the section "Requirements coverage". It lists every mandatory requirement of the request and of your answers
  with the criteria that cover it. If one has no criterion, `spec-creator` reports the spec as not finished and names it.
- Added: `implementation-planner` returns no plan for a spec with a mandatory requirement that has no criterion, and names it.
  This also holds for specs written with 1.0.0. A missing section "Requirements coverage" alone is no reason to refuse a spec.
- Fixed: `plan-verifier` guard: script arguments are checked against the folder of the `package.json` that npm really uses; an
  empty Git format and test names after `-t` are allowed.
- Fixed: `workflow-retro` advises the line `/retros/` for `.gitignore`. Without the first slash Git also ignored the ledger in
  `docs/retros/`.
- Fixed: `spec-creator` guard: a second status with bold or code marks in the first line of a spec is refused.

## 1.0.0 — 2026-12-26

First version, extracted from the agent workflow of a course project and made independent of it.

- Agents: `spec-creator`, `implementation-planner`, `implementer-backend`, `implementer-frontend`, `plan-verifier`.
- Skills: `run-plan`, `cross-model-review`, `workflow-retro`, `engineering-insights`.
- Guards (hooks): `plan-verifier` can run only read-only commands; `spec-creator` can write only draft specs in the spec folder.
- Depends on `engineering-paved-path`, `research-tools` and `architecture-review`, each `^1.0.0`.
