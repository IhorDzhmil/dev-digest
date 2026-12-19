# Onion Architecture skill

Keeps the DevDigest backend (`server/`, `reviewer-core/`) layered so that dependencies point
inward only: transport and infrastructure depend on use cases and domain rules, never the reverse.

| | |
|---|---|
| **Version** | 1.2.0 |
| **Created / updated** | 2026-12-18 / 2026-12-18 |
| **Scope** | `server/`, `reviewer-core/` (not `client/`) |
| **License** | MIT |
| **Stack it was written for** | Fastify 5 · Zod 3.25 · Drizzle 0.45 · Postgres · Vitest 2 |
| **Related skills** | [fastify-best-practices](../fastify-best-practices/SKILL.md) · [drizzle-orm-patterns](../drizzle-orm-patterns/SKILL.md) · [zod](../zod/SKILL.md) · [typescript-expert](../typescript-expert/SKILL.md) |

## Files

| File | Purpose |
|------|---------|
| [SKILL.md](SKILL.md) | Layers, placement guide, rules per tool, checklist - what the agent loads |
| [examples.md](examples.md) | A complete module, transactions, ports, jobs |
| README.md | Metadata, design decisions, sources |
| [`server/docs/onion-architecture-debt.md`](../../../server/docs/onion-architecture-debt.md) | Existing code that does not follow the skill yet |

## Usage

The agent loads the skill on its own for backend work. To load it by hand: `/onion-architecture`.

`server/AGENTS.md` tells agents to use it before writing backend code.

## Boundaries with other skills

| Topic | Owner |
|-------|-------|
| Syntax, options, performance, security, table design | the skill of that name |
| Layers, import direction, wiring, transaction boundaries | this skill |
| Steps for adding a module | `server/docs/adding-a-module.md` |
| Test suites and commands | `TESTING.md` |

Known conflicts are settled in "When skills disagree" in `SKILL.md`. Re-check that table when a
backend skill is added or updated.

## Design decisions

| Decision | Why | Source |
|----------|-----|--------|
| Inner layers define interfaces, outer layers implement them; type-only imports count | The core tenets of the pattern; names from an outer circle must not appear in an inner one | Palermo 4, Martin |
| Outer layers may call any inner layer, not only the next one | Avoids pass-through methods; it is what separates onion from classic layering | Palermo 3, Graça |
| Routes never call repositories | UI and data access share the outer ring but must not depend on each other | Seemann (Layers) |
| Ports live in the application layer, next to the use case | Palermo places repository interfaces nearer the domain; Graça argues persistence is not a domain concern. Either keeps the direction of dependencies | Graça |
| New services take explicit dependencies, not the `Container` | Only the composition root should reference the container | Seemann (Composition Root) |
| The service, not the route, sets a multi-repository transaction | Sentry starts it in the controller. Our routes are thin and use cases also run from jobs, so the boundary belongs to the use case | Sentry, adapted |
| Interface per repository in new modules | Required by the pattern. Domain-Driven Hexagon notes it is not always worth it; we accept the cost for testable services | Palermo 1, Domain-Driven Hexagon |
| No mandatory value objects, aggregates or CQRS | Overhead without benefit in data-centric modules | Domain-Driven Hexagon |

## Sources

### Onion Architecture

- Jeffrey Palermo, *The Onion Architecture* - the original series:
  [part 1](https://jeffreypalermo.com/2008/07/the-onion-architecture-part-1/) (the pattern; when not to use it),
  [part 2](https://jeffreypalermo.com/2008/07/the-onion-architecture-part-2/) (worked example),
  [part 3](https://jeffreypalermo.com/2008/08/the-onion-architecture-part-3/) (versus layered architecture),
  [part 4](https://jeffreypalermo.com/2013/08/onion-architecture-part-4-after-four-years/) (the four tenets)
- Herberto Graça, [Onion Architecture](https://herbertograca.com/2017/09/21/onion-architecture/) - relation to Ports & Adapters and DDD; where ports belong
- Mark Seemann, [Layers, Onions, Ports, Adapters: it's all the same](https://blog.ploeh.dk/2013/12/03/layers-onions-ports-adapters-its-all-the-same/) - why UI must not call data access
- Mark Seemann, [Composition Root](https://blog.ploeh.dk/2011/07/28/CompositionRoot/) - where wiring happens
- Robert C. Martin, [The Clean Architecture](https://blog.cleancoder.com/uncle-bob/2012/08/13/the-clean-architecture.html) - the Dependency Rule; do not pass database rows inward

- Alistair Cockburn, [Hexagonal Architecture](https://alistair.cockburn.us/hexagonal-architecture/) - ports, adapters, driving and driven sides
- Microsoft, [Anti-Corruption Layer](https://learn.microsoft.com/en-us/azure/architecture/patterns/anti-corruption-layer) - translating an external model at the border, as the SDK adapters do

### Node.js and TypeScript

- [Domain-Driven Hexagon](https://github.com/Sairyss/domain-driven-hexagon) - layers in TypeScript, including when they are overkill
- [fastify-boilerplate](https://github.com/marcoturi/fastify-boilerplate) - Fastify with repository ports, isolated modules and dependency-cruiser
- Remo Jansen, [Implementing SOLID and the onion architecture in Node.js with TypeScript and InversifyJS](https://dev.to/remojansen/implementing-the-onion-architecture-in-nodejs-with-typescript-and-inversifyjs-10ad) - SOLID background; we use a hand-written container instead of InversifyJS

### Fastify

- [Decorators](https://fastify.dev/docs/latest/Reference/Decorators/) - how `app.container` is exposed
- [Validation and Serialization](https://fastify.dev/docs/latest/Reference/Validation-and-Serialization/) - keep database access out of initial validation
- [Testing](https://fastify.dev/docs/latest/Guides/Testing/) - `inject()`

### Drizzle and repositories

- [Drizzle: Transactions](https://orm.drizzle.team/docs/transactions)
- Sentry, [Atomic Repositories in Clean Architecture and TypeScript](https://blog.sentry.io/atomic-repositories-in-clean-architecture-and-typescript/) - hiding Drizzle transactions behind an interface
- Martin Fowler, [Repository](https://martinfowler.com/eaaCatalog/repository.html)

### Zod and boundaries

- Alexis King, [Parse, don't validate](https://lexi-lambda.github.io/blog/2019/11/05/parse-don-t-validate/)
- [Validation at the Boundary](https://jagreehal.github.io/jagreehal-typescript-patterns/patterns/validation) - boundary parsing versus domain rules

### Tests and import analysis

- [dependency-cruiser: rules reference](https://github.com/sverweij/dependency-cruiser/blob/main/doc/rules-reference.md) - the tool used to compile the debt list
- [Testcontainers: PostgreSQL](https://node.testcontainers.org/modules/postgresql/)

All links were checked on 2026-12-18.

## Maintenance

- Bump `metadata.version` and `updated` in `SKILL.md`, the table above and the changelog together:
  major - a rule is reversed or removed; minor - a rule is added; patch - wording or links.

## Changelog

- **1.2.0** (2026-12-18) - explicit rule: a route takes only services from the container, never
  adapters or repositories.
- **1.1.0** (2026-12-18) - merged with a second version written independently with skill-creator:
  table of conflicts with other skills, port placement, shared rules, review format, broader
  trigger description. Existing violations are listed in `server/docs/onion-architecture-debt.md`.
- **1.0.0** (2026-12-18) - first version: layers, rules per tool, examples.
