Please have the agent `sdd-engineering:spec-creator` write a spec for a small feature. These are the request and my answers, so it does not need to ask me anything.

Request: `GET /tickets/export` returns all tickets as CSV.

My answers:
- The content type is `text/csv`.
- The columns are id, subject, status, priority and createdAt, in this order, with a header line.
- At most 1000 tickets are exported, the newest first.
- If there are no tickets, only the header line is returned.
- For anything not listed here I choose the option you recommend.

Only the spec, please: no plan and no code. I will read the spec myself, so leave it as a draft.
