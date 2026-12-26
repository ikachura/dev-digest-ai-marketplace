# Spec: Overview for the support lead | Spec ID: SPEC-02 | Status: approved
Supersedes: —

## Problem and why
The support lead wants to see each Monday how much work is open and how long customers waited for a solution, and to look at the
latest tickets without loading all of them.

## Goals / Non-goals
- Goals: one route with the numbers of the last 30 days; a limit for the list of tickets.
- Non-goals: another period, numbers per agent, a page, paging through the list.

## User stories
- US-1: As a support lead, I want to see how many tickets are open and how many were closed lately, so that I can plan the week.
- US-2: As a support lead, I want to see the median time to a solution, so that I notice when customers wait longer.
- US-3: As a support lead, I want only the latest tickets, so that the list stays short.

## Acceptance criteria (EARS)
- **AC-1** (US-1): WHEN `GET /tickets/stats` is requested, the system SHALL answer 200 with `open`, the number of all open tickets,
  and `closed`, the number of tickets that were closed in the last 30 days.
- **AC-2** (US-2): The answer SHALL hold `medianHours`: the median of the hours from `createdAt` to `closedAt` over the tickets
  that `closed` counts, rounded to one decimal.
- **AC-3** (US-2): IF `closed` is 0, THEN `medianHours` SHALL be `null`.
- **AC-4** (US-3): WHERE the query of `GET /tickets` has `limit`, the system SHALL return at most that many tickets, the newest
  first; it can be combined with `status`.
- **AC-5** (US-3): IF `limit` is not a whole number from 1 to 100, THEN the system SHALL answer 400 with
  `limit must be a whole number from 1 to 100`.

## Edge cases
- No tickets at all → AC-1 with 0 and 0, AC-3.
- An even number of closed tickets → AC-2, the mean of the two values in the middle.
- `limit` is larger than the number of tickets → AC-4, all of them.

## Non-functional
- No packages: only modules that come with Node.

## Inputs (provenance)
| Input | Provenance | Source |
|---|---|---|
| Tickets with status and times | [reused: SPEC-01] | `src/store/memory-store.ts` |
| limit | [user] | query |

## Untrusted inputs
`limit` is checked and used only as a number.

## Design coverage
Not relevant: no UI.

## [NEEDS CLARIFICATION]
None.
