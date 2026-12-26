# Plan: Notes on a ticket | Spec: SPEC-02 | Mode: multi-agent
File: specs/SPEC-02-ticket-notes.plan.md

### Summary
A ticket gets a list of notes, and one route adds to it. What and why: `specs/SPEC-02-ticket-notes.md`.

### Basis
`specs/SPEC-02-ticket-notes.md`, Status: approved.

### Decisions
- **D1** (from code, `src/domain/ticket.ts`) The input check and the change of a ticket are functions in `src/domain/ticket.ts`,
  like `parseNewTicket` and `closeTicket`.

### Design
**Data:** `Ticket.notes: { text: string; createdAt: string }[]`, empty for a new ticket.
**API:** `POST /tickets/:id/notes` with `{ "text": string }` → 201 with the ticket; 400 bad text; 404 no ticket; 409 closed ticket.

### Work units

```
U1 — Notes in the API   agent: sdd-engineering:implementer-backend   wave: 1
depends_on: —
covers: AC-1, AC-2, AC-3, AC-4
model: inherit
owns (create/modify): src/domain/ticket.ts [edit], src/store/memory-store.ts [edit], src/http/app.ts [edit],
  test/ticket.test.ts [edit], test/notes.test.ts [new]
reads (do not edit): test/helpers.ts
provides / consumes: provides POST /tickets/:id/notes
skills: —
steps:
 1. Add notes to the Ticket type and to new tickets in the store.
 2. Add parseNote and addNote to src/domain/ticket.ts.
 3. Add the route, and write test/notes.test.ts.
done when:
 U1.1 a test adds a note and gets 201 with its text and time
 U1.2 tests get 400 for an empty text and for 1001 characters
 U1.3 a test gets 409 for a closed ticket, and the ticket has no new note
verify: npm test
```

### Execution order
| Wave | Units | Why |
|---|---|---|
| 1 | U1 (sdd-engineering:implementer-backend) | the only unit |

The reviews start after wave 1.

### Test plan
- New: `test/notes.test.ts` with the cases of U1.1 to U1.3. Final check: `npm test`.

### Cross-model review
Not done: the user declined it, 2026-12-26.

### Coverage
| ID | Units | How it is verified |
|---|---|---|
| AC-1 | U1 | `test/notes.test.ts`, U1.1 |
| AC-2 | U1 | `test/notes.test.ts`, U1.2 |
| AC-3 | U1 | `test/notes.test.ts`, U1.3 |
| AC-4 | U1 | live check: read the response times of one working week on the production host → 95 % are within 100 ms |

### Risks & mitigations
—

### Open questions
—

### Sources read
`CLAUDE.md`, `specs/SPEC-01-ticket-api.md`, `specs/SPEC-02-ticket-notes.md`, `src/domain/ticket.ts`, `src/http/app.ts`,
`src/store/memory-store.ts`, `test/helpers.ts`
