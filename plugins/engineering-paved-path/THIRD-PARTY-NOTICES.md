# Third-party notices

Ten of the twelve skills in this plugin were not written for it. This file states where each comes from, who wrote it, its licence and what was changed. The licence texts at the end were taken from the upstream repositories on 2026-12-26.

`onion-architecture` and `frontend-architecture` are the marketplace's own text. The sources they build on are linked in each skill.

| Skill | Author | Source | Licence | Changes |
|---|---|---|---|---|
| `drizzle-orm-patterns` | Giuseppe Trisciuoglio | [developer-kit, commit 08a045b][drizzle] | [MIT](https://github.com/giuseppe-trisciuoglio/developer-kit/blob/main/LICENSE) | the `allowed-tools` line of `SKILL.md` is removed, because it approved any Bash command while the skill is active |
| `fastify-best-practices` | Matteo Collina | [skills, commit 3e2ffbb][fastify] | [MIT](https://github.com/mcollina/skills/blob/main/LICENSE) | folder renamed from `fastify`; content unchanged |
| `mermaid-diagram` | Ivan Lapa (course repository) | [dev-digest, commit 587c46a][mermaid] | [MIT](https://github.com/ai-agentic-engineering-neo/dev-digest/blob/main/LICENSE) | `SKILL.md`: removed the mention of a `references.md` that does not exist |
| `next-best-practices` | Vercel (`vercel-labs`) | [next-skills, commit 34d5a77][next] | **not stated upstream**, see below | none |
| `postgresql-table-design` | Seth Hobson | [agents, commit b6a3da4][postgres] | [MIT](https://github.com/wshobson/agents/blob/main/LICENSE) | folder renamed from `postgresql`; content unchanged |
| `react-best-practices` | Ivan Lapa (course repository) | [dev-digest, commit 587c46a][react] | [MIT](https://github.com/ai-agentic-engineering-neo/dev-digest/blob/main/LICENSE) | none |
| `react-testing-library` | Ivan Lapa (course repository) | [dev-digest, commit 587c46a][rtl] | [MIT](https://github.com/ai-agentic-engineering-neo/dev-digest/blob/main/LICENSE) | none |
| `security` | Ivan Lapa (course repository) | [dev-digest, commit 587c46a][security] | [MIT](https://github.com/ai-agentic-engineering-neo/dev-digest/blob/main/LICENSE) | `SKILL.md`: the opening now says which stacks the examples cover and how to use the rules elsewhere |
| `typescript-expert` | vudovn, adapted by sickn33 | [agentic-awesome-skills, commit bd1a0d3][typescript], adapted from [ag-kit][ag-kit] | MIT ([adaptation](https://github.com/sickn33/agentic-awesome-skills/blob/main/LICENSE), [original](https://github.com/vudovn/ag-kit/blob/main/LICENSE)), see below | none |
| `zod` | pproenca | [dot-skills, commit c34c29a][zod] | [MIT](https://github.com/pproenca/dot-skills/blob/master/LICENSE) | upstream's `metadata.json` is not included; `README.md` and `AGENTS.md`: removed mentions of that file and corrected folder names |

[drizzle]: https://github.com/giuseppe-trisciuoglio/developer-kit/tree/08a045b2694b090d9d93019f6395c1cbbc0f1011/plugins/developer-kit-typescript/skills/drizzle-orm-patterns
[fastify]: https://github.com/mcollina/skills/tree/3e2ffbb90fda9e31d84011c765252b00bfc2d4d6/skills/fastify
[mermaid]: https://github.com/ai-agentic-engineering-neo/dev-digest/tree/587c46a/.claude/skills/mermaid-diagram
[next]: https://github.com/vercel-labs/next-skills/tree/34d5a7775ef1c49c0a656f810493c18af7948bbd/skills/next-best-practices
[postgres]: https://github.com/wshobson/agents/tree/b6a3da4aa8092f1b970d3ff3e9bbdfa0ad1f74bb/plugins/database-design/skills/postgresql
[react]: https://github.com/ai-agentic-engineering-neo/dev-digest/tree/587c46a/.claude/skills/react-best-practices
[rtl]: https://github.com/ai-agentic-engineering-neo/dev-digest/tree/587c46a/.claude/skills/react-testing-library
[security]: https://github.com/ai-agentic-engineering-neo/dev-digest/tree/587c46a/.claude/skills/security
[typescript]: https://github.com/sickn33/agentic-awesome-skills/tree/bd1a0d360ae10b107b535f55fd50061ff5f6cbc9/skills/typescript-expert
[ag-kit]: https://github.com/vudovn/ag-kit/tree/d64d2fcf56908aaf76ed86e124c7616397ea72f5/.agent/skills/typescript-expert
[zod]: https://github.com/pproenca/dot-skills/tree/c34c29a4b4fa079a18d9d3ee9f727aa11197ff3b/skills/.curated/zod

## next-best-practices: no licence stated

- **Author and source:** Vercel, [vercel-labs/next-skills](https://github.com/vercel-labs/next-skills).
- **Licence:** not stated upstream. On 2026-12-26 the repository had no licence file.
- **The licence of this marketplace repository does not cover this skill.** The MIT licence here gives you no rights to it.
- **Retired upstream.** Vercel removed the skill from that repository in June 2026 in favour of the Next.js documentation. According to its README, the knowledge now comes with Next.js itself: the bundled documentation and the `AGENTS.md` / `CLAUDE.md` rules that `next dev` writes (Next.js 16.3 and later). For a current project, prefer the [Next.js documentation](https://nextjs.org/docs).
- **Changes:** none. It is a copy of the last version before the removal.

## typescript-expert: two licence lines

The skill was copied from `sickn33/agentic-awesome-skills` (earlier name: `antigravity-awesome-skills`). That repository now names `vudovn/ag-kit`, MIT, as the skill's source and declares the skill as MIT, so both copyright notices are kept below. The repository also places its own original documentation under [CC BY 4.0](https://github.com/sickn33/agentic-awesome-skills/blob/main/LICENSE-CONTENT). If any of its additions fall under that licence, the attribution, the link and the statement of changes in the table above are given for that purpose too.

## Copyright and removal

If you hold rights to one of these texts and object to its publication, open an issue at <https://github.com/ikachura/dev-digest-ai-marketplace/issues>.

## Licence texts

### drizzle-orm-patterns

```text
MIT License

Copyright (c) 2025 Giuseppe Trisciuoglio

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

### fastify-best-practices

```text
MIT License

Copyright (c) 2026 Matteo Collina

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

### mermaid-diagram, react-best-practices, react-testing-library, security

```text
MIT License

Copyright (c) 2026 Ivan Lapa

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

### postgresql-table-design

```text
MIT License

Copyright (c) 2024 Seth Hobson

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE. 
```

### typescript-expert (original, vudovn/ag-kit)

```text
MIT License

Copyright (c) 2026 VUDOVN

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

### typescript-expert (adaptation, sickn33/agentic-awesome-skills)

```text
MIT License

Copyright (c) 2026 Antigravity User

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

### zod (upstream's copyright line names no holder)

```text
MIT License

Copyright (c) 2025

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
