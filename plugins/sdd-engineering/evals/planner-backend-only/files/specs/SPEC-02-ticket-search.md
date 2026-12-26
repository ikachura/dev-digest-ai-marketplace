# Spec: Search in tickets | Spec ID: SPEC-02 | Status: approved
Supersedes: —

## Problem and why
An agent who gets a call cannot find the ticket of the caller without reading the whole list.

## Goals / Non-goals
- Goals: find tickets by a part of their subject or body.
- Non-goals: ranking, several words with operators, a search index, tolerance for typing errors.

## User stories
- US-1: As a support agent, I want to search the tickets for a text, so that I find the right one during a call.

## Acceptance criteria (EARS)
- **AC-1** (US-1): WHERE the query of `GET /tickets` has `q`, the system SHALL return only tickets whose subject or body contains
  the text of `q`, without regard to upper and lower case.
- **AC-2** (US-1): The found tickets SHALL come in the order of `GET /tickets`: the newest first.
- **AC-3** (US-1): WHERE the query has `q` and `status`, the system SHALL return only tickets that match both.
- **AC-4** (US-1): IF `q` without spaces at its ends has fewer than 2 or more than 100 characters, THEN the system SHALL answer 400
  with `q must have 2 to 100 characters`.
- **AC-5** (US-1): IF no ticket matches, THEN the system SHALL answer 200 with an empty list.

## Edge cases
- `q` holds characters such as `.` or `*` → they are plain characters, AC-1.
- Spaces at the ends of `q` are removed before the search, AC-4.

## Non-functional
- No packages: only modules that come with Node.

## Inputs (provenance)
| Input | Provenance | Source |
|---|---|---|
| q | [user] | query |
| tickets | [reused: SPEC-01] | `src/store/memory-store.ts` |

## Untrusted inputs
`q` is compared as plain text, never used as a pattern or a command.

## Design coverage
Not relevant: no UI.

## [NEEDS CLARIFICATION]
None.
