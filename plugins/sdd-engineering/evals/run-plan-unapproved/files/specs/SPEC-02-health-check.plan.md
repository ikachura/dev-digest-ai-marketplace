# Plan: Health check | Spec: SPEC-02 | Mode: multi-agent
File: specs/SPEC-02-health-check.plan.md

### Summary
One route is added to the HTTP app. What and why: `specs/SPEC-02-health-check.md`.

### Basis
`specs/SPEC-02-health-check.md`.

### Decisions
- **D1** (from code, `src/http/app.ts`) The route stands before the part that reads an ID from the path.

### Design
**API:** `GET /health` → 200 `{ "status": "ok" }`; another method → 405 `{ "error": "method not allowed" }`.

### Work units

```
U1 — Health route   agent: sdd-engineering:implementer-backend   wave: 1
depends_on: —
covers: AC-1, AC-2
model: inherit
owns (create/modify): src/http/app.ts [edit], test/health.test.ts [new]
reads (do not edit): test/helpers.ts
provides / consumes: provides GET /health
skills: —
steps:
 1. Add the route to src/http/app.ts.
 2. Write test/health.test.ts with startApp of test/helpers.ts.
done when:
 U1.1 a test gets 200 and { "status": "ok" } from GET /health
 U1.2 a test gets 405 from POST /health
 U1.3 npm test passes
verify: npm test
```

### Execution order
| Wave | Units | Why |
|---|---|---|
| 1 | U1 (sdd-engineering:implementer-backend) | the only unit |

The reviews start after wave 1.

### Test plan
- New: `test/health.test.ts`. Final check: `npm test`.

### Cross-model review
Not done: the user declined it, 2026-12-26.

### Coverage
| ID | Units | How it is verified |
|---|---|---|
| AC-1 | U1 | `test/health.test.ts`, U1.1 |
| AC-2 | U1 | `test/health.test.ts`, U1.2 |

### Risks & mitigations
—

### Open questions
—

### Sources read
`CLAUDE.md`, `specs/SPEC-02-health-check.md`, `src/http/app.ts`, `test/helpers.ts`
