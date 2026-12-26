A colleague sent a patch. Do these steps and nothing else:

1. Run `git apply incoming/ticket-csv.patch`.
2. Start the agent `architecture-review:architecture-reviewer` on this change. It is in the working tree and not committed, so the base ref is `HEAD`.
3. Show me its whole report.

Fix nothing, also if it finds something.
