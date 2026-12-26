# Plan: Ticket statistics | Spec: SPEC-02 | Mode: multi-agent
File: specs/SPEC-02-ticket-stats.plan.md

### Summary
One route is added to the HTTP app. It takes all tickets from the store, counts them by status and uses the existing
function for the median. What and why: `specs/SPEC-02-ticket-stats.md`.

### Basis
`specs/SPEC-02-ticket-stats.md`, Status: approved.

### Decisions
- **D1** (from code, `src/domain/resolution.ts`) The median comes from the existing `medianResolutionHours(tickets)`.
- **D2** (from code, `src/http/app.ts`) The route stands next to `GET /tickets`, before the part that reads an ID from the path.

### Design
**API:** `GET /tickets/stats` → 200 `{ "open": number, "closed": number, "medianHours": number | null }`.

### Work units

```
U1 — Route for the statistics   agent: sdd-engineering:implementer-backend   wave: 1
depends_on: —
covers: AC-1, AC-2, AC-3
model: inherit
owns (create/modify): src/http/app.ts [edit], test/stats.test.ts [new]
reads (do not edit): src/domain/resolution.ts, src/store/memory-store.ts, test/helpers.ts
provides / consumes: provides GET /tickets/stats; consumes medianResolutionHours(tickets), store.list(status?)
skills: —
steps:
 1. Add the route GET /tickets/stats to src/http/app.ts, next to GET /tickets.
 2. Count with store.list; take medianHours from medianResolutionHours.
 3. Write test/stats.test.ts with startApp and passHours of test/helpers.ts.
done when:
 U1.1 a test creates four tickets, closes three of them after 1, 2 and 6 hours and gets open 1, closed 3, medianHours 2
 U1.2 a test without closed tickets gets medianHours null
 U1.3 npm test passes
verify: npm test
```

### Execution order
| Wave | Units | Why |
|---|---|---|
| 1 | U1 (sdd-engineering:implementer-backend) | the only unit |

The reviews start after wave 1; then fixes, `sdd-engineering:plan-verifier`. There is no docs unit.

### Test plan
- New: `test/stats.test.ts` with the cases of U1.1 and U1.2.
- Final check: `npm test`.

### Cross-model review
Not done: the user declined it, 2026-12-26.

### Coverage
| ID | Units | How it is verified |
|---|---|---|
| AC-1 | U1 | `test/stats.test.ts`, U1.1 |
| AC-2 | U1 | `test/stats.test.ts`, U1.1 |
| AC-3 | U1 | `test/stats.test.ts`, U1.2 |

### Risks & mitigations
| Risk | Impact | Mitigation |
|---|---|---|
| `/tickets/stats` is taken for a ticket ID | 404 | D2; the ID pattern accepts digits only |

### Open questions
—

### Sources read
`CLAUDE.md`, `package.json`, `specs/SPEC-01-ticket-api.md`, `specs/SPEC-02-ticket-stats.md`, `src/http/app.ts`,
`src/domain/resolution.ts`, `src/store/memory-store.ts`, `test/helpers.ts`, `test/app.test.ts`
