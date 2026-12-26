I want internal notes on support tickets. Please have the spec agent of the SDD plugin start a spec for this feature. Show me all its questions with their options. Do not answer them for me, and do not write any file yet.

These points are mandatory:
1. `POST /tickets/:id/notes` adds a note to a ticket. A note text longer than 500 characters is refused with status 400.
2. `GET /tickets/:id/notes` returns the notes of a ticket, the newest first, at most 20 of them.
3. Every note has an author name of at most 40 characters.
4. A closed ticket takes no new notes: the request is refused with status 409.
5. For a ticket that does not exist, both requests answer with status 404 and the error text `ticket not found`.

It should also be possible to remove a note that was written by mistake. And old notes should not stay forever.

There is no user interface for this. Notes are kept in memory like the tickets.
