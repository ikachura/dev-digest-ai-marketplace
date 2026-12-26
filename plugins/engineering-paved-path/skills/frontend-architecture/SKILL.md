---
name: frontend-architecture
description: "Where frontend code goes, by its role: colocation, import direction, when to split a component, and where constants, helpers, types, hooks, data access and business logic live, plus the server/client boundary. Written for React and Next.js App Router projects. Use when creating or moving a component, page, hook, helper or constant, when a file grows too big, or when reviewing frontend code for structure."
---

# Frontend Architecture

**The project's own rules win.** Before you apply anything here, read the project's instructions (`CLAUDE.md`, `AGENTS.md`), its architecture documents and a few neighbouring components. If they define a layout, names or exceptions, follow them, and use this skill only for what they leave open. Folder and file names below are examples: map each role to the place where this project already keeps such code, and do not restructure the project unless the task asks for it.

This skill answers "where does this code go?". How to write React, Next.js or test code is outside its scope.

Two principles decide almost everything:
1. **Colocate.** Put code as close as possible to the place that uses it. Move it up only when a second place needs it.
2. **Dependencies flow one way:** shared code ← feature ← route. A feature may import shared code and a route may import features, never sideways or back.

## 1. Roles

| Role | What it does | Example location |
|---|---|---|
| **Route** | reads parameters, composes views, sets the loading and error states; stays thin | `app/<route>/page.tsx` |
| **Feature UI** | components that belong to one route or one feature | `app/<route>/_components/` or `features/<name>/` |
| **Shared UI** | components with product meaning, used by two or more features | `components/<area>/` |
| **UI primitives** | button, dialog, table; no product meaning | the project's design system or `components/ui/` |
| **Data access** | requests, caching, invalidation | `lib/api.ts` with hooks per domain, or server-side query functions |
| **Shared logic** | pure helpers and hooks used across features | `lib/<topic>.ts` |
| **Contracts** | types and schemas of the API | wherever the project defines or generates them |

In the Next.js App Router a folder that starts with `_` is private, a group `(name)` does not change the URL, and a folder becomes public only through `page` or `route` files. It is therefore safe to keep components beside a route.

## 2. Where does it go?

| You are adding… | Put it… | Move it when… |
|---|---|---|
| UI for one route | beside that route | a second route needs it → shared UI |
| UI for one component | inside that component's folder | another component needs it → one level up |
| A generic visual element | first look for it in the design system | — |
| A constant or pure function for one component | in the component's file, or in a file next to it | reused → nearest common parent, then shared logic |
| An app-wide helper, such as formatting or URLs | shared logic, in a file named by topic | — |
| A type for one component | in the component's file | — |
| A request or response type | the API contract; do not declare it again | — |
| Reading or changing server data | the data access layer | — |
| Stateful logic without data, such as keyboard or position | a hook beside its only user | reused → shared logic |
| User-visible text | the project's translation files, if it has them | — |
| A test | beside the code, or where the project keeps its tests | — |

Avoid a general `utils` file that collects unrelated functions. A name by topic (`format`, `urls`) shows what belongs there.

**Business logic** (prices, permissions, scoring, which record is the current one) belongs to the server. The client formats it and derives what it displays. If the client must repeat a server rule, keep it in one pure, tested function and name the server source in a comment.

## 3. A component's folder

A small component is one file. Give it a folder when it has more parts. Every file except the component is optional:

```
OrderCard/
├── OrderCard.tsx        one exported component; small private parts may stay here
├── OrderCard.test.tsx
├── helpers.ts           pure functions, no React
├── useOrderActions.ts   a hook used only here
└── index.ts             explicit named re-export
```

- Import a component through its public entry, not through its internals.
- Prefer explicit named re-exports. An index file that re-exports many unrelated modules with `export *` hides cycles and can enlarge bundles.
- Deep nesting (more than about two levels of private components) is a sign that the parent does too much.

## 4. When to split a component

Split when at least one is true:
- it does more than one job, or its JSX has independent sections;
- one part has its own state or effects;
- one part is reused, or a test must target it alone;
- it is hard to read in one go. About 150 to 200 lines is a hint, not a limit.

Do not split only to make files shorter. A part that needs most of the parent's state and has no name of its own should stay.

How:
- Let the data model lead: usually one component per piece of data.
- Keep state minimal. What can be computed from props or state is computed during rendering.
- Put state in the closest common parent of the components that read it.
- Put data and logic into a hook, and rendering into the component.
- Prefer composition (`children`, separate variants) to a growing list of boolean props.

## 5. Hooks and data

- All requests go through the project's data access layer. A component does not call `fetch` directly if the project has a wrapper or a query library.
- Group data hooks by domain, not by screen.
- With a query library, order keys from general to specific (`["orders"]`, `["orders", id]`) and define key and request together, so that reading, prefetching and invalidating share one definition. Do not rewrite existing keys only for style.
- Name a hook by intent (`useOnlineStatus`), not by lifecycle (`useMount`). If it calls no hook, it is a plain function.
- Extract a hook when it hides real behaviour. A wrapper around a single `useState` adds nothing.

## 6. Server and client components

Only for frameworks with React Server Components:

- Components are server components by default. Add `"use client"` where interactivity, browser APIs or client state are needed, as low in the tree as practical.
- Pass server-rendered parts into a client component through `children`. Props that cross the boundary must be serializable.
- Providers are client components. Wrap only the part of the tree that needs them.
- Secrets and database access stay in server-only modules. Variables with a public prefix, such as `NEXT_PUBLIC_`, reach the browser.

## 7. Import rules

- Shared code does not import from features or routes.
- One feature does not import another feature's private components. Move the shared part up, or compose both in the route.
- UI primitives do not know about the product.
- Nothing imports the internals of another component's folder.

If the project checks import boundaries with a lint rule, run it. This skill has no script of its own.

## 8. Check your change

- [ ] Every new file is at the lowest level that serves all its users.
- [ ] Imports follow section 7 and the project's rules.
- [ ] No duplicate of an existing primitive, helper or contract type.
- [ ] Data access goes through the project's layer, text through its translations.
- [ ] `"use client"` is only where it is needed.
- [ ] Pure helpers have unit tests, if the project tests such code.

In a review, state whether a rule comes from the project or from this skill. A rule from this skill alone is a suggestion.

## Sources

- Next.js, [Project structure](https://nextjs.org/docs/app/getting-started/project-structure) and [Server and Client Components](https://nextjs.org/docs/app/getting-started/server-and-client-components)
- React, [Thinking in React](https://react.dev/learn/thinking-in-react) and [Reusing Logic with Custom Hooks](https://react.dev/learn/reusing-logic-with-custom-hooks)
- [Bulletproof React: project structure](https://github.com/alan2207/bulletproof-react/blob/master/docs/project-structure.md)
- Kent C. Dodds, [Colocation](https://kentcdodds.com/blog/colocation)
- Dominik Dorfmeister, [Effective React Query Keys](https://tkdodo.eu/blog/effective-react-query-keys)
