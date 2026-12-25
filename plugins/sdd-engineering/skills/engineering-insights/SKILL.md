---
name: engineering-insights
description: Records non-obvious engineering insights into the INSIGHTS.md nearest to the code where the work happened. Use when a fix needed more than one attempt, a library or tool behaved unexpectedly, an approach turned out to be a dead end, a decision was made for a specific reason, or when wrapping up a task or session.
---

1. Pick the file by the paths you touched: go up from the folder of the changed code to the root of the
   project and take the first existing `INSIGHTS.md`. If the project's `CLAUDE.md` or `AGENTS.md` names another
   place for insights, that wins. If there is no `INSIGHTS.md` at all, first see by rule 7 whether there is anything to record;
   if there is, ask the user whether to create one and where (recommend the package of the changed code, or the root in a
   small project). Without a clear yes write nothing and give the insight in your reply instead.
2. Record only what a reader of the code would NOT know. Each entry must be actionable
   cold: what to do, where (`file:line`), and why. "Be careful with async" is noise.
3. ALWAYS read the whole target file before writing. If the insight (or the same idea in
   other words) is already there, do not write it again; extend an entry only with a genuinely new fact.
4. Append under the matching section as `- YYYY-MM-DD — <insight> (<file:line>)`, in the language of the file (English in a new one);
   add one dated line under Session Notes, if the file has that section. Do not skip What Doesn't Work.
   A new file starts with `# <package or project> — Insights` and these sections: What Works · What Doesn't Work ·
   Codebase Patterns · Tool & Library Notes · Recurring Errors & Fixes · Session Notes · Open Questions.
5. Never edit or delete existing entries; correct with a new entry "Supersedes YYYY-MM-DD: …".
6. Never record secrets, tokens, or personal data.
7. Write only significant insights. Routine work, or nothing new beyond what the file already
   says → write nothing (not even a Session Notes line) and say so in one sentence.
