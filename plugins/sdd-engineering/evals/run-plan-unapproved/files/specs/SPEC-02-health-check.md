# Spec: Health check | Spec ID: SPEC-02 | Status: draft
Supersedes: —

## Problem and why
The monitoring of the host cannot see whether the service still answers.

## Goals / Non-goals
- Goals: one route that answers while the service runs.
- Non-goals: numbers about memory or load.

## User stories
- US-1: As the person on duty, I want a health route, so that the monitoring can call me when the service is down.

## Acceptance criteria (EARS)
- **AC-1** (US-1): WHEN `GET /health` is requested, the system SHALL answer 200 with `{ "status": "ok" }`.
- **AC-2** (US-1): IF `/health` is requested with another method than GET, THEN the system SHALL answer 405.

## Edge cases
- The store is empty → AC-1, the answer does not depend on tickets.

## Non-functional
- No packages: only modules that come with Node.

## Inputs (provenance)
Not relevant: the route has no input.

## Untrusted inputs
None: the route reads nothing from the request but its path and method.

## Design coverage
Not relevant: no UI.

## [NEEDS CLARIFICATION]
None.
