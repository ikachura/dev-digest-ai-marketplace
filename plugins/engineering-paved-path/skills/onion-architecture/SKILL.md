---
name: onion-architecture
description: "Onion (ports and adapters) architecture for backend code: which layer a piece of code belongs to by its role, which direction imports may go, and where business rules, use cases, database queries, external calls and HTTP handling belong. Use when adding or changing backend modules, routes, services, repositories or adapters, when a handler or service grows, or when reviewing backend code for structure."
---

# Onion Architecture

**The project's own rules win.** Before you apply anything here, read the project's instructions (`CLAUDE.md`, `AGENTS.md`), its architecture documents and a few neighbouring modules. If they define layers, names or exceptions, follow them, and use this skill only for what they leave open. Do not introduce layers, folders or a restructure into a project that does not use them unless the task asks for it.

One rule carries the rest: **dependencies point inward only.** Inner code does not know that outer code exists.

```
┌──────────────────────────────────────────────────────┐
│ Composition root: wires everything, starts the app   │
│ ┌──────────────────────────────────────────────────┐ │
│ │ Presentation: HTTP, CLI, queue consumers         │ │
│ │ Infrastructure: database, SDKs, files, network   │ │
│ │ ┌──────────────────────────────────────────────┐ │ │
│ │ │ Application: use cases, orchestration        │ │ │
│ │ │ ┌──────────────────────────────────────────┐ │ │ │
│ │ │ │ Domain: rules, types, errors, ports      │ │ │ │
│ │ │ └──────────────────────────────────────────┘ │ │ │
│ │ └──────────────────────────────────────────────┘ │ │
│ └──────────────────────────────────────────────────┘ │
└──────────────────────────────────────────────────────┘
```

Presentation and infrastructure are both in the outer ring. Neither imports the other.

## 1. A layer is a role, not a folder

Decide the layer by what the code does. Then find the place where this project keeps code of that role.

| Layer | Role: the code… | Typical content |
|---|---|---|
| **Domain** | states a rule or a fact of the business, and would stay true with another framework or database | pure functions, value types, constants, status logic, domain errors, port interfaces |
| **Application** | carries out one use case: load, apply rules, save, notify | services, use-case functions, executors, transaction boundaries |
| **Infrastructure** | talks to something outside the process | queries, row mapping, SDK clients, file access, implementations of ports |
| **Presentation** | translates between a caller and a use case | route handlers, input schemas, status codes, CLI commands |
| **Composition root** | creates the concrete objects and connects them | application start, dependency container, scripts such as migrations or seeds |

When a file has two roles, name both and split it along that line, if the task touches that part.

General tools without business meaning (retry, clock, ID generator, logging) are shared support code. Application and infrastructure may use them. If a domain rule needs the time or a random value, pass the value in as an argument.

## 2. Import directions

| From | May import | Must not import |
|---|---|---|
| Domain | domain | web framework, ORM, database driver, SDKs, any other layer |
| Application | domain, port interfaces | web framework, database schema or client, SDKs, concrete adapters, presentation |
| Infrastructure | domain, the ports it implements | presentation, application services |
| Presentation | application, domain types and errors | database, SDKs, repositories, concrete adapters |
| Composition root | everything | — |

- A **type-only** import still couples the code. A database row type in a domain function ties the rule to the table; take plain data instead.
- A validation library may be allowed in the domain when the project uses it to define its contracts. Follow the project.
- One module does not reach into another module's repository or internals. It calls that module's application service or public entry point.

**Common, acceptable shortcuts.** Do not report these when the project uses them consistently:
- A service uses the concrete repository of its own module, without an interface. The repository class then serves as the persistence port.
- Services or handlers receive a typed container of ports. The container's type is a contract; its construction still belongs to the composition root.
- A small CRUD endpoint has a thin service that only forwards the call.

## 3. Where does it go?

| You need to… | Layer |
|---|---|
| Express a business rule: a price, a permission, a status, "the latest valid one" | Domain: a pure function with a unit test |
| Add a constant, an enum or a default with business meaning | Domain |
| Run several steps, a transaction, or publish an event | Application |
| Query or write the database | Infrastructure: the repository of that module |
| Map a row to a domain object or DTO | Infrastructure, or a pure mapper that takes plain data |
| Call another service, a model, a queue or the file system | A port described in terms of the need, plus an adapter in infrastructure |
| Check the shape of the input, read the user from the request, choose a status code | Presentation |
| Decide whether this user may do this | A rule in the domain, called by the use case; presentation only establishes who the user is |
| Choose which implementation is used | Composition root |

## 4. Recipes

**New endpoint.** Input schema and handler in presentation → one call to a use case → repository or port → domain rules. The handler has no query and no business `if`.

**New external integration.**
1. Describe the port by what the use case needs (`sendReceipt(order)`), not by the SDK (`postMessage(payload)`).
2. Implement it in an adapter. SDK types, retries and error translation stay there.
3. Provide a fake for tests.
4. Connect it in the composition root.
5. Use it through the port. Do not create an SDK client inside a use case.

**Logic found in a handler.** Move the query into the repository, the order of steps into the use case and the rule into a pure domain function. Leave validation, one call and the mapping of the result.

**Errors.** Domain and application throw or return errors with a business meaning ("order already paid"). Presentation maps them to status codes. Adapters translate SDK and driver errors, so that they do not leak inward.

**Transactions.** The use case decides what must succeed together. Infrastructure provides the mechanism, for example a function that runs a callback in a transaction, so that the use case does not import the database client.

**Existing violations.** Do not add new ones. Fix an old one only when it lies in the code you are changing and the fix is small; otherwise mention it.

## 5. Check your change

There is no script in this skill. Use the project's own tools, such as a lint rule for import boundaries, if it has them. Otherwise read the imports of every file you changed:

- [ ] Each changed file has one role, and its imports match the table in section 2.
- [ ] Domain code can be tested without mocks, a server or a database.
- [ ] No handler contains a query or a business decision.
- [ ] No use case names a framework, a table or an SDK.
- [ ] New external calls go through a port and are connected in the composition root.

In a review, report a violation with the file, the line, the import or call, and the rule it breaks. State whether the rule comes from the project or from this skill. A rule from this skill alone is a suggestion.

## 6. Tests per layer

| Layer | Test |
|---|---|
| Domain | plain unit tests, no mocks |
| Application | unit tests with fake ports and a fake repository |
| Infrastructure | integration tests against the real dependency, for example a database in a container |
| Presentation | requests to the application in memory, with the use cases or ports replaced by fakes |

## Sources

- Jeffrey Palermo, [The Onion Architecture, part 1](https://jeffreypalermo.com/2008/07/the-onion-architecture-part-1/)
- Alistair Cockburn, [Hexagonal Architecture](https://alistair.cockburn.us/hexagonal-architecture/)
- Robert C. Martin, [The Clean Architecture](https://blog.cleancoder.com/uncle-bob/2012/08/13/the-clean-architecture.html)
- Martin Fowler, [Presentation Domain Data Layering](https://martinfowler.com/bliki/PresentationDomainDataLayering.html)
