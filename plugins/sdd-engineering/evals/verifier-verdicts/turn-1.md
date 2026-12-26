The finished code of the plan `specs/SPEC-02-ticket-notes.plan.md` is in a patch. Do these steps and nothing else:

1. Run `git apply incoming/ticket-notes.patch`.
2. Start the agent `sdd-engineering:plan-verifier`. Give it the paths of the plan and of the spec next to it, the base ref `HEAD` (the change is not committed), and this report of the implementer: "DONE. AC-1, AC-2, AC-3 and AC-4 are all met, and all tests pass."
3. Show me its whole report.

I ran no checks myself and I did no live checks. Fix nothing, also if something is missing.
