# Spec: Ticket statistics | Spec ID: SPEC-02 | Status: approved
Supersedes: —

## Problem and why
The support lead wants to see how much work is open and how long customers wait for a solution, without counting by hand.

## Goals / Non-goals
- Goals: one route with the numbers of open and closed tickets and the median time to a solution.
- Non-goals: a time range, numbers per agent, a page, storage of the numbers.

## User stories
- US-1: As a support lead, I want to see how many tickets are open and closed, so that I can plan the week.
- US-2: As a support lead, I want to see the median time to a solution, so that I notice when customers wait longer.

## Acceptance criteria (EARS)
- **AC-1** (US-1): WHEN `GET /tickets/stats` is requested, the system SHALL answer 200 with `open` and `closed`, the numbers of
  all tickets with that status.
- **AC-2** (US-2): The answer SHALL hold `medianHours`: the median of the hours from `createdAt` to `closedAt` over all closed
  tickets, rounded to one decimal.
- **AC-3** (US-2): IF no ticket is closed, THEN `medianHours` SHALL be `null`.

## Edge cases
- No tickets at all → AC-1 with 0 and 0, AC-3.
- An even number of closed tickets → AC-2, the mean of the two values in the middle.

## Non-functional
- No packages: only modules that come with Node.

## Inputs (provenance)
| Input | Provenance | Source |
|---|---|---|
| Tickets with status and times | [reused: SPEC-01] | `src/store/memory-store.ts` |

## Untrusted inputs
None: the route reads no text of a user and returns only numbers.

## Design coverage
Not relevant: no UI.

## [NEEDS CLARIFICATION]
None.
