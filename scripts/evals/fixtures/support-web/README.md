# support-web

An API for support tickets (create, list, read and close) and a page for support agents. All data is invented and lives in memory.

| Route | What it does |
|---|---|
| `POST /tickets` | creates a ticket from `{ "subject", "body" }` |
| `GET /tickets` | lists tickets, newest first; `?status=open` or `?status=closed` filters |
| `GET /tickets/:id` | returns one ticket |
| `POST /tickets/:id/close` | closes an open ticket |
| `GET /desk/` | the page: a list of tickets with a filter and a Close button |

Run `npm start` and open `http://localhost:3210/desk/`. Run the tests with `npm test`. Node 22.18 or newer, nothing to install.
