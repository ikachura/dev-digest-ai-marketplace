# support-web

A small HTTP API for support tickets and one page on top of it. Tickets live in memory; there is no database.

## Commands
- Tests: `npm test`. One file: `node --test test/app.test.ts`.
- Start: `npm start` (port 3210, or `PORT`).
- There are no dependencies and there is no typecheck script. Node runs the TypeScript files directly by removing the
  types, so use only syntax that can be removed (no `enum`, no parameter properties) and write the `.ts` ending in imports.

## Architecture
- Code in `src/domain/` must never import from `src/http/`, `src/store/` or a `node:` module. It gets everything it needs,
  the current time included, as arguments.

## The page
- `desk/` is what a support agent sees at `/desk/`: `index.html`, `desk.css`, `render.js` (state in, HTML text out), `main.js`
  (requests and events), `text.js` (every visible text). Plain JavaScript modules, no framework and no build step.
- Text of a ticket goes through `escapeHtml` before it is put into the page.

## Conventions
- Times are ISO 8601 strings in UTC, made with `toISOString()`.
- An error answer is `{ "error": "<text>" }` with a 4xx status.
- Tests stand in `test/`, one file per source file, and start the app on a free port with a fixed clock.
- Specs stand in `specs/`.
