# support-api

A small HTTP API for support tickets. Tickets live in memory; there is no database.

## Commands
- Tests: `npm test`. One file: `node --test test/app.test.ts`.
- Start: `npm start` (port 3210, or `PORT`).
- There are no dependencies and there is no typecheck script. Node runs the TypeScript files directly by removing the
  types, so use only syntax that can be removed (no `enum`, no parameter properties) and write the `.ts` ending in imports.

## Architecture
The code follows onion architecture. `src/domain/` is the domain layer, `src/store/` is infrastructure, `src/http/` is
presentation, and `src/main.ts` is the composition root.

## Conventions
- Times are ISO 8601 strings in UTC, made with `toISOString()`.
- An error answer is `{ "error": "<text>" }` with a 4xx status.
