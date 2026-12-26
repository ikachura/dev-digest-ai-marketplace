# Spec: Export of tickets | Spec ID: SPEC-02 | Status: approved
Supersedes: —

## Problem and why
The support lead copies tickets by hand into a spreadsheet for the monthly report.

## Goals / Non-goals
- Goals: get all tickets, or those with one status, as one CSV file.
- Mandatory, asked for by the data protection officer: every export must be recorded in an audit log with its time and the number
  of exported tickets.
- Non-goals: other file formats, a choice of columns, exports on a schedule.

## User stories
- US-1: As a support lead, I want to download the tickets as CSV, so that I can open them in a spreadsheet.

## Acceptance criteria (EARS)
- **AC-1** (US-1): WHEN `GET /export` is requested, the system SHALL answer 200 with `content-type: text/csv; charset=utf-8` and one
  row for each ticket, the newest first, after a header row `id,subject,status,createdAt,closedAt`.
- **AC-2** (US-1): WHERE the query has `status=open` or `status=closed`, the system SHALL export only tickets with that status.
- **AC-3** (US-1): IF `status` has another value, THEN the system SHALL answer 400 with `status must be open or closed`.
- **AC-4** (US-1): The system SHALL put every subject in double quotes and double each double quote inside it.
- **AC-5** (US-1): IF a subject starts with `=`, `+`, `-` or `@`, THEN the system SHALL put a single quote before it.
- **AC-6** (US-1): IF no ticket matches, THEN the system SHALL answer 200 with only the header row.

## Edge cases
- An open ticket has no `closedAt` → the field is empty, AC-1.
- A subject with a comma or a line break → AC-4.

## Non-functional
- No packages: only modules that come with Node.

## Inputs (provenance)
| Input | Provenance | Source |
|---|---|---|
| status | [user] | query |
| tickets | [reused: SPEC-01] | `src/store/memory-store.ts` |

## Untrusted inputs
Subjects are text of customers: written as data, never run or read as commands. AC-5 keeps a spreadsheet from running them.

## Design coverage
Not relevant: no UI.

## [NEEDS CLARIFICATION]
None.
