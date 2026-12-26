# Plan: Overview for the support lead | Spec: SPEC-02 | Mode: multi-agent
File: specs/SPEC-02-lead-overview.plan.md

### Summary
A pure function computes the numbers and one route returns them; the list of tickets gets a limit. What and why:
`specs/SPEC-02-lead-overview.md`.

### Basis
`specs/SPEC-02-lead-overview.md`, Status: approved.

### Decisions
- **D1** (from code, `CLAUDE.md`) The numbers are computed in `src/domain/stats.ts`, which gets the tickets and the current time as
  arguments.
- **D2** (from code, `src/http/app.ts`) `GET /tickets/stats` stands before the part that reads an ID from the path.
- **D3** (from code, `src/domain/ticket.ts`) The check of `limit` is a function in `src/domain/`, like `parseNewTicket`.

### Design
**API:** `GET /tickets/stats` → 200 `{ "open": number, "closed": number, "medianHours": number | null }`.
`GET /tickets?limit=<1..100>` → 200 `{ "tickets": [...] }`; a wrong limit → 400 `{ "error": "limit must be a whole number from 1 to 100" }`.

### Work units

```
U1 — Statistics   agent: sdd-engineering:implementer-backend   wave: 1   status: done
depends_on: —
covers: AC-1, AC-2, AC-3
model: inherit
owns (create/modify): src/domain/stats.ts [new], src/http/app.ts [edit], test/stats.test.ts [new]
reads (do not edit): src/domain/ticket.ts, src/store/memory-store.ts, test/helpers.ts
provides / consumes: provides ticketStats(tickets, now), GET /tickets/stats
skills: —
steps:
 1. Write ticketStats in src/domain/stats.ts.
 2. Add the route to src/http/app.ts.
 3. Write test/stats.test.ts with startApp and passHours of test/helpers.ts.
done when:
 U1.1 a test creates four tickets, closes three of them after 2, 4 and 10 hours and gets open 1, closed 3, medianHours 4
 U1.2 a test without closed tickets gets closed 0 and medianHours null
 U1.3 a test with a ticket from 40 days ago gets closed 0
 U1.4 npm test passes
verify: npm test
```

```
U2 — Limit for the list   agent: sdd-engineering:implementer-backend   wave: 2
depends_on: U1 (both edit src/http/app.ts)
covers: AC-4, AC-5
model: inherit
owns (create/modify): src/domain/limit.ts [new], src/http/app.ts [edit], test/limit.test.ts [new]
reads (do not edit): src/domain/ticket.ts, test/helpers.ts
provides / consumes: provides parseLimit(value), GET /tickets?limit=
skills: —
steps:
 1. Write parseLimit in src/domain/limit.ts.
 2. Use it in the route GET /tickets of src/http/app.ts, after the filter by status.
 3. Write test/limit.test.ts with startApp of test/helpers.ts.
done when:
 U2.1 a test with three tickets gets the newest two for limit=2, and only open ones together with status=open
 U2.2 a test gets 400 with the text of AC-5 for 0, 101, 1.5, an empty value and a word
 U2.3 npm test passes
verify: npm test
```

### Execution order
| Wave | Units | Why |
|---|---|---|
| 1 | U1 (sdd-engineering:implementer-backend) | first, because U2 edits the same file |
| 2 | U2 (sdd-engineering:implementer-backend) | after U1 |

The reviews start after wave 2, for the changes of both units; then fixes, `sdd-engineering:plan-verifier`. There is no docs unit.

### Test plan
- New: `test/stats.test.ts` with the cases of U1.1 to U1.3, `test/limit.test.ts` with the cases of U2.1 and U2.2.
- Final check: `npm test`.

### Cross-model review
Not done: the user declined it, 2026-12-26.

### Coverage
| ID | Units | How it is verified |
|---|---|---|
| AC-1 | U1 | `test/stats.test.ts` |
| AC-2 | U1 | `test/stats.test.ts` |
| AC-3 | U1 | `test/stats.test.ts` |
| AC-4 | U2 | `test/limit.test.ts` |
| AC-5 | U2 | `test/limit.test.ts` |

### Risks & mitigations
| Risk | Impact | Mitigation |
|---|---|---|
| `/tickets/stats` is taken for a ticket ID | 404 | D2; the ID pattern accepts digits only |

### Open questions
—

### Sources read
`CLAUDE.md`, `package.json`, `specs/SPEC-01-ticket-api.md`, `specs/SPEC-02-lead-overview.md`, `src/http/app.ts`,
`src/domain/ticket.ts`, `src/store/memory-store.ts`, `test/helpers.ts`, `test/app.test.ts`
