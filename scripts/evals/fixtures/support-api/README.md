# support-api

An API for support tickets: create, list, read and close. All data is invented and lives in memory.

| Route | What it does |
|---|---|
| `POST /tickets` | creates a ticket from `{ "subject", "body" }` |
| `GET /tickets` | lists tickets, newest first; `?status=open` or `?status=closed` filters |
| `GET /tickets/:id` | returns one ticket |
| `POST /tickets/:id/close` | closes an open ticket |

Run `npm start`, then `curl localhost:3210/tickets`. Run the tests with `npm test`. Node 22.18 or newer, nothing to install.
