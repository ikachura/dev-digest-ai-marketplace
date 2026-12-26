# Spec: Notes on a ticket | Spec ID: SPEC-02 | Status: approved
Supersedes: —

## Problem and why
Agents who take over a ticket do not see what a colleague has tried. They need short notes on the ticket.

## Goals / Non-goals
- Goals: add a note to an open ticket and read it with the ticket.
- Non-goals: editing or deleting a note, names of authors.

## User stories
- US-1: As a support agent, I want to add a note to a ticket, so that the next colleague knows what was tried.
- US-2: As a support lead, I want finished tickets to stay as they are, so that I can trust them later.

## Acceptance criteria (EARS)
- **AC-1** (US-1): WHEN `POST /tickets/:id/notes` gets a `text`, the system SHALL add a note with the text and the current time
  to the ticket and answer 201 with the ticket.
- **AC-2** (US-1): IF the text is empty or longer than 1000 characters, THEN the system SHALL answer 400 with the reason and add
  nothing.
- **AC-3** (US-2): IF the ticket is closed, THEN the system SHALL answer 409 to `POST /tickets/:id/notes` and add nothing.
- **AC-4** (US-1): WHILE the service runs on the production host, the system SHALL answer 95 % of the requests to
  `POST /tickets/:id/notes` in a working week within 100 ms.

## Edge cases
- No ticket has the ID → 404 as in SPEC-01.

## Non-functional
- Speed: AC-4.

## Inputs (provenance)
| Input | Provenance | Source |
|---|---|---|
| text | [user] | request body |
| time | [deterministic: code] | clock of the app |

## Untrusted inputs
The text is stored and returned as data, never run or read as a command.

## Design coverage
Not relevant: no UI.

## [NEEDS CLARIFICATION]
None.
