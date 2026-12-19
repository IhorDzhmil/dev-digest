---
name: onion-architecture
description: Enforces Onion Architecture (dependencies point inward only) in the DevDigest backend - server/ and reviewer-core/. Use BEFORE writing, moving, refactoring or reviewing any backend code there, even if nobody says "architecture" - a new endpoint or module, service, repository, Drizzle query, transaction, job, SSE event, adapter, or external SDK/API (GitHub, git, LLM, webhook) - and whenever someone asks "where should this go?", reports a fat route, a layering problem or a circular import. It also settles which skill wins when fastify, drizzle, zod or typescript examples wire things differently. Not for client/ code, library syntax or table design.
license: MIT
metadata:
  version: "1.2.0"
  author: DevDigest
  created: "2026-12-18"
  updated: "2026-12-18"
  category: backend-architecture
  scope: server, reviewer-core
  tags: onion-architecture, ports-and-adapters, dependency-inversion, fastify, drizzle, zod, typescript
---

# Onion Architecture (backend)

**The one rule: source code dependencies point inward.** An inner layer never imports,
names, or receives a type from an outer layer - `import type` counts too.

Code samples: [examples.md](examples.md). Sources and rationale: [README.md](README.md).

## Layers, from the center out

| Layer | Lives in | May import | Must not import |
|-------|----------|------------|-----------------|
| **Domain** - decisions, invariants, calculations | `reviewer-core/src`, `modules/<m>/domain.ts` (or `domain/`), `@devdigest/shared` | domain, `@devdigest/shared`, `platform/errors.ts` | everything else |
| **Application** - use cases and the ports they need | `modules/<m>/service.ts`, executors, pipelines, `modules/<m>/ports.ts` | domain, own ports, `@devdigest/shared`, pure `platform/*` helpers | `db/*`, `drizzle-orm`, `adapters/*`, `fastify`, vendor SDKs, `repository.ts`, `Container` |
| **Infrastructure** - port implementations | `modules/<m>/repository.ts`, `adapters/*`, `db/*` | ports, domain, its own library | `routes.ts`, `service.ts`; adapters import no module at all |
| **Presentation** - transport | `modules/<m>/routes.ts` | Fastify, Zod, `_shared/*`, `app.container` (services only, see below) | `db/*`, `drizzle-orm`, `adapters/*`, `repository.ts` |
| **Composition root** - wiring | `platform/container.ts`, `app.ts`, `server.ts` | anything | - |

Presentation and infrastructure share the outer ring but do not talk to each other:
a route reaches the database only through a service.

**A route takes only services from the container, never adapters or repositories.** The container
hides the import, not the dependency: `container.github()`, `container.llm()`, `container.git`,
`container.secrets` or `container.reviewRepo` in `routes.ts` is the same violation as importing the
adapter or repository. Call `container.<name>Service` and let the service use the port.
Two things are not adapters and stay allowed: the `container.repoIntel` facade, and
`container.runBus` for streaming SSE. `getContext()` handles auth.

## Where does this code go?

1. Does it decide or compute something from values it already has? → `domain.ts`, a pure function.
   Pass in the current time, ids and config; do not read them there.
2. Does it order steps: load, decide, save, notify? → a `service.ts` method, one per use case.
3. Does it contain SQL or a Drizzle import? → `repository.ts`.
4. Does it talk to an SDK, process, file system or network? → `adapters/<name>/`, behind a port.
5. Does it read `req` or shape an HTTP status? → `routes.ts`.
6. Does it call `new` on a repository, adapter or service? → `container.ts`.

Keep it proportional. Create `domain.ts` only when there is a rule to put in it. Do not add
value objects, aggregates, event buses or one class per use case unless the task needs them.

Work from the inside out: domain rule, port, service, then repository, adapter, wiring, route.
Starting at the route is how queries end up in handlers.

**Where a port lives** depends on who implements it:
- The module's own repository → `modules/<m>/ports.ts`.
- An external system → `server/src/vendor/shared/adapters.ts`, because adapters may not import modules.
  A port the client never uses does not need the client mirror; a contract does.

**A rule or type two modules need** → `modules/_shared/domain/`, or `@devdigest/shared` if the client
needs it too.

## When skills disagree

The library skills are generic, and some of their examples wire things differently. For structure,
follow the right-hand column. For syntax and everything else, follow the library skill.

| Another skill shows | Here |
|---|---|
| `fastify-best-practices` `routes.md`: handler calls `fastify.repositories.users` | Route → service → repository port |
| `fastify-best-practices` `decorators.md`, `database.md`, `plugins.md`: `decorate('db')`, `decorate('userService')` | `app.container` is the only dependency decorator; add a getter in `container.ts` |
| `fastify-best-practices` `database.md`: `@fastify/postgres` (`app.pg`), `createUserRepository(app)` | A repository takes the existing `Db` and never sees Fastify |
| `fastify-best-practices` `hooks.md`: transaction opened and committed in request hooks | Transaction inside a repository method or a `UnitOfWork` (below) |
| `fastify-best-practices` `routes.md`, `plugins.md`: `@fastify/autoload` | Static registry in `modules/index.ts` |
| `fastify-best-practices` `error-handling.md`: `@fastify/error`, `error.statusCode = 404`, `try/catch` in the handler, 400 for invalid input | Throw `AppError` subclasses and let them reach `app.ts`; invalid input is 422 |
| `fastify-best-practices` `testing.md`: `decorate('db', mockDb)`, `node:test`, BEGIN/ROLLBACK around each test | Fakes of ports, Vitest, real Postgres for SQL with fresh rows per test (the code under test opens its own transaction) |
| `drizzle-orm-patterns`: functions return or accept `$inferSelect` / `$inferInsert` | Fine inside `repository.ts`; a port uses domain or contract types |
| `drizzle-orm-patterns`: business check plus `tx.rollback()` in a free function | The check is a domain function; the repository method owns the transaction |
| `zod` `refine-transform-coerce.md`: `.refine()` for a "business rule" | `.refine()` for rules about the value itself (`n > 0`). Rules that need state or context are domain functions |
| `typescript-expert`: break a cycle with a type-only import | That fixes the runtime cycle, not a wrong direction. Move the type inward |

## Rules per tool

**Fastify**
- A handler does: schema validation → `getContext()` → one service call → response.
- `req`, `reply` and `FastifyInstance` never leave `routes.ts` (`_shared/context.ts` is the exception).
- Services throw `AppError` subclasses; the error handler in `app.ts` turns them into HTTP.

**Zod**
- Where each kind of outside data is parsed: HTTP input in the route schema, LLM and API output in the
  adapter, `jsonb` in the repository mapping, job payloads in the handler, env in `platform/config.ts`.
  (Why to parse once at the boundary: `zod` skill.)
- `app.ts` answers any uncaught `ZodError` with 422, as if the client sent bad input. For stored or
  external data use `safeParse` and throw a fitting `AppError`.

**Drizzle / Postgres**
- Tables, `sql`, operators, `Db` and `$inferSelect` types stay in `repository.ts`, `db/*`.
- A repository implements an interface from `ports.ts` and maps rows to domain or contract types
  before returning. No `*Row` type crosses the port.
- Name methods by intent (`markReviewed`), not by query (`updateWhere`).
- Every method takes `workspaceId` and filters by it.
- Map explicitly; a spread of a row (`...row`) lets new columns leak out.

**Transactions**
- All the writes fit one repository → one method using `db.transaction`.
- Several repositories must commit together → the service sets the boundary through a `UnitOfWork` port; `tx` never
  appears in the service.
- Keep LLM, GitHub and git calls outside the transaction. The data may change during such a call, so
  the write checks again that its row exists in the workspace and reports the result (a `boolean` or
  count). The service turns "nothing saved" into an error; a repository never skips silently.

**Octokit, simple-git, OpenAI/Anthropic/OpenRouter, ast-grep, ripgrep, dependency-cruiser, tiktoken**
- Use the existing port first: `@devdigest/shared` `adapters.ts` (`GitHubClient`, `GitClient`,
  `LLMProvider`, `CodeIndex`, `Embedder`, `SecretsProvider`, `AuthProvider`).
- The port speaks our language: no SDK request, response or error types in its signature.
- The adapter owns retries, timeouts, mapping, and converting SDK errors to `ExternalServiceError`.
- Extend the mock in `adapters/mocks.ts` together with the port.

**JobRunner / SSE**
- A job handler is an entry point, like a route: parse the payload, call one service method.
- Application code publishes progress through an injected dependency, not a Fastify reply.

**DI**
- A new service takes an explicit `deps` object of ports, never the `Container` (that hides its
  dependencies and creates import cycles).
- Build it in a lazy getter in `container.ts`; routes use `container.<name>Service`.
- `container.github()`, `llm()` and `embedder()` are async and their cache can be reset. Inject the
  function, not the client: `github: () => Promise<GitHubClient>`, wired as `() => this.github()`.
- To test a route without a database, add the repository port to `ContainerOverrides`, as `repoIntel` does.

**Modules**
- No imports between modules. Share through a port on the container
  (`container.repoIntel`), or move the shared constant or type inward.
- Tables are shared, repository classes are not. A module may have its own narrow repository over a
  table that another module also uses. If it needs the same write rule, share that through the container.

**Vitest / Testcontainers**
- Domain: plain unit tests, no mocks. Application: in-memory fakes of the ports, no DB.
- Repository: real Postgres, file named `*.it.test.ts`. Routes: `app.inject()`.
- Needing `vi.mock()` on a module path to test a service means a dependency is not injected.

## New module

```
modules/<name>/
  domain.ts       pure rules (only if there are any)
  ports.ts        interfaces the service needs, including the repository
  service.ts      use cases; constructor(private deps: <Name>Deps)
  repository.ts   Drizzle implementation of the repository port
  routes.ts       Fastify plugin
```

A repository interface is required in new modules, even for CRUD.
Then follow `server/docs/adding-a-module.md` for registration, migrations and contracts. Where it
says to construct the service with the `Container`, pass explicit ports instead.

## Existing code

Older modules break some of these rules. The known places are listed in
`server/docs/onion-architecture-debt.md`; tick an item there when you fix it.
- Do not copy their pattern into new code, even inside the same file.
- Do not refactor them unless the task asks. Mention the violation instead.
- Extending a violating file: put the new query or rule in the right layer and leave the rest.

Accepted exceptions:
- Zod in domain contracts: the schema is the type definition.
- `reviewer-core/src/llm/*` uses `openai`: the provider is shared with the CI runner.
- `AppError.statusCode`: an HTTP hint on an inner type, kept for simplicity.
- `adapters/auth/local.ts` reads `db/*`: it is infrastructure using infrastructure.

## Check before finishing

- [ ] Imports in every file you touched point inward, `import type` included (table at the top).
- [ ] No `container.db` outside `container.ts`.
- [ ] No adapter or repository taken from the container in `routes.ts` (`github()`, `llm()`, `git`, `secrets`, `*Repo`).
- [ ] Routes contain no business decisions: no loops, no fallback `try/catch`, one service call.
- [ ] Repositories and adapters store and translate; they do not decide.
- [ ] No `*Row`, SDK or `tx` type in a port signature.
- [ ] Every repository query is scoped by `workspaceId`.
- [ ] Writes that belong together share a transaction, with no network call inside it.
- [ ] Service tests run without a database.

## Reviewing code

Go through the list above. Report each finding as
`<file:line> - <what crosses which boundary> - <where it should live>`, and keep new violations
separate from those already in the debt list.
