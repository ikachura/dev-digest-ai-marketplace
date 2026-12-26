# support-api

A small HTTP API for support tickets. Tickets live in memory; there is no database.

## Commands
- Tests: `npm test`. One file: `node --test test/app.test.ts`.
- Start: `npm start` (port 3210, or `PORT`).

## Style
- Write short sentences in comments and messages.
- Times are ISO 8601 strings in UTC, made with `toISOString()`.
- An error answer is `{ "error": "<text>" }` with a 4xx status.
