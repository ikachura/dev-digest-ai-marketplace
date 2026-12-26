# Spec: Priority of a ticket | Spec ID: SPEC-02 | Status: approved
Supersedes: —

## Problem and why
Agents work through the list from the top. An outage of a customer waits behind questions about invoices.

## Goals / Non-goals
- Goals: a priority for each ticket, in the API and on the page.
- Non-goals: changing the priority later, sorting by priority, notifications.

## User stories
- US-1: As a caller of the API, I want to give a ticket a priority, so that urgent work can be recognized.
- US-2: As a support agent, I want to see and filter the priority on the page, so that I take urgent tickets first.

## Acceptance criteria (EARS)
- **AC-1** (US-1): WHEN `POST /tickets` gets `priority` with `low`, `normal` or `high`, the system SHALL store it with the ticket
  and return it in every answer that holds the ticket.
- **AC-2** (US-1): IF `priority` is missing, THEN the system SHALL store `normal`.
- **AC-3** (US-1): IF `priority` has another value, THEN the system SHALL answer 400 with `priority must be low, normal or high`
  and create nothing.
- **AC-4** (US-1): WHERE the query of `GET /tickets` has `priority`, the system SHALL return only tickets with that priority, the
  newest first; it can be combined with `status`, and another value gets 400.
- **AC-5** (US-2): The page SHALL show `Low`, `Normal` or `High` in the row of each ticket, between the subject and the status.
- **AC-6** (US-2): The page SHALL have a checkbox `High priority only` above the list, not checked at the start; WHILE it is
  checked, the list SHALL show only tickets with the priority `high`.
- **AC-7** (US-2): IF the checkbox is checked and no ticket has the priority `high`, THEN the page SHALL show
  `No tickets with high priority.`

## Edge cases
- A ticket is closed while the checkbox is checked → the list is loaded again and stays filtered, AC-6.
- The page is loading or a request failed → the texts of SPEC-01; the checkbox stays visible.

## Non-functional
- No packages: only modules that come with Node.
- The checkbox has a visible label and works with the keyboard.

## Inputs (provenance)
| Input | Provenance | Source |
|---|---|---|
| priority | [user] | request body, query |
| tickets on the page | [reused: SPEC-01] | `GET /tickets` |

## Untrusted inputs
`priority` is compared with the three allowed values; nothing else is stored.

## Design coverage
No design was given. The page keeps its look; AC-5 to AC-7 name every new element.

## [NEEDS CLARIFICATION]
None.
