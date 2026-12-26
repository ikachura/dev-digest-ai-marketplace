# Spec: Ticket API and desk page | Spec ID: SPEC-01 | Status: implemented
Supersedes: —

## Problem and why
Support answers customers from a shared mailbox and loses track of what is still open. A small API keeps each request as a
ticket, so that other tools can create, list and close them.

## Goals / Non-goals
- Goals: create, list, read and close tickets over HTTP.
- Non-goals: users and permissions, storage on disk, editing or deleting a ticket.

## User stories
- US-1: As a support agent, I want every request kept as a ticket, so that none is lost.
- US-2: As a support agent, I want to close a ticket, so that I see only what is still open.
- US-3: As a support agent, I want a page with the tickets, so that I do not need another tool.

## Acceptance criteria (EARS)
- **AC-1** (US-1): WHEN `POST /tickets` gets a subject and a body, the system SHALL create an open ticket and answer 201 with it.
- **AC-2** (US-1): IF the subject is empty or longer than 120 characters, or the body is empty or longer than 5000
  characters, THEN the system SHALL answer 400 with the reason and create nothing.
- **AC-3** (US-1): WHEN `GET /tickets` is requested, the system SHALL return all tickets, the newest first.
- **AC-4** (US-2): WHERE the query has `status=open` or `status=closed`, the system SHALL return only tickets with that status.
- **AC-5** (US-2): WHEN `POST /tickets/:id/close` is requested for an open ticket, the system SHALL set its status to
  `closed` and `closedAt` to the current time.
- **AC-6** (US-2): IF the ticket is closed already, THEN the system SHALL answer 409 and keep the first `closedAt`.
- **AC-7** (US-1): IF no ticket has the ID, THEN the system SHALL answer 404.
- **AC-8** (US-3): WHEN `/desk/` is opened, the page SHALL list the tickets, newest first, with subject, status and a Close
  button for each open one.
- **AC-9** (US-3): WHILE the tickets are loading, there are none, or the request failed, the page SHALL say so in one line.

## Edge cases
- Unknown value of `status` → 400.
- A request larger than 64 KiB → 413.

## Non-functional
- No packages: only modules that come with Node.

## Inputs (provenance)
| Input | Provenance | Source |
|---|---|---|
| subject, body | [user] | request body |
| id, times, status | [deterministic: code] | `src/store/memory-store.ts`, `src/domain/ticket.ts` |

## Untrusted inputs
Subject and body are text of customers: stored and returned as data, never run or read as commands.

## Design coverage
No design was given; the page follows AC-8 and AC-9.

## [NEEDS CLARIFICATION]
None.
