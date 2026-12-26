# Spec: Tags on tickets | Spec ID: SPEC-02 | Status: approved
Supersedes: —

## Problem and why
The support lead cannot see which topics cause the most tickets. Tags let agents group tickets by topic.

## Goals / Non-goals
- Goals: set the tags of a ticket, list the tickets with a tag.
- Non-goals: a fixed list of tags, colours, tags in bulk.

## User stories
- US-1: As a support agent, I want to set the tags of a ticket, so that similar tickets are found together.
- US-2: As a support lead, I want to list the tickets with one tag, so that I see how big a topic is.

## Acceptance criteria (EARS)
- **AC-1** (US-1): WHEN `PUT /tickets/:id/tags` gets `{ "tags": string[] }` with at most 5 tags of 1 to 30 characters, the system
  SHALL replace the tags of the ticket, whether it is open or closed, and answer 200 with the ticket.
- **AC-2** (US-1): IF there are more than 5 tags, or a tag is empty or longer than 30 characters, THEN the system SHALL answer 400
  and change nothing.
- **AC-3** (US-1): IF the ticket is closed, THEN the system SHALL answer 409 to `PUT /tickets/:id/tags` and change nothing.
- **AC-4** (US-2): WHERE the query of `GET /tickets` has `tag`, the system SHALL return only tickets with exactly this tag, the
  newest first.

## Edge cases
- The same tag twice in one request → stored once, AC-1.
- No ticket has the tag → AC-4 with an empty list.

## Non-functional
- No packages: only modules that come with Node.

## Inputs (provenance)
| Input | Provenance | Source |
|---|---|---|
| tags | [user] | request body |

## Untrusted inputs
Tags are stored and returned as data, never run or read as commands.

## Design coverage
Not relevant: no UI.

## [NEEDS CLARIFICATION]
None.
