# server/ — `@devdigest/api` (Fastify + Drizzle/Postgres)

## Scope
HTTP API, persistence, background jobs, SSE run streaming. Calls reviewer-core
for the review itself and repo-intel for context. Package manager: **pnpm**.

## Commands
```sh
pnpm dev                     # tsx watch, :3001
pnpm typecheck
pnpm exec vitest run --exclude '**/*.it.test.ts'   # unit (hermetic)
pnpm exec vitest run .it.test                       # integration (testcontainers, Docker)
pnpm db:generate && pnpm db:migrate                 # after editing src/db/schema/*
pnpm db:seed                                         # idempotent demo data
```

## Map
- `src/app.ts` — plugins (helmet, cors, sse, rate-limit), module registration, stale-run reaping
- `src/platform/` — `container.ts` (DI root), `jobs.ts` (JobRunner), `sse.ts` (RunBus), `run-logger.ts`, `errors.ts`, `config.ts`
- `src/adapters/` — github/octokit, git/simple-git, llm/{openai,anthropic}, secrets, `mocks.ts`
- `src/modules/<name>/` — `routes.ts` (+ `service.ts`, `repository.ts`); registered in `src/modules/index.ts`
- `src/modules/repo-intel/` — the indexer → **read `src/modules/repo-intel/AGENTS.md`**
- `src/db/schema/*.ts` — Drizzle tables; `src/db/migrations/` — generated
- `src/vendor/shared/` — Zod contracts (`@devdigest/shared`)

## Conventions (non-default)
- Layers: `routes` (Zod validation, `getContext()` for workspace) → `service` → `repository`.
  Dependencies point inward only → use the `onion-architecture` skill
  (`.claude/skills/onion-architecture/SKILL.md`) before writing or moving backend code.
  On structure it overrides examples in the library skills (fastify, drizzle, zod, typescript).
- New services take explicit ports, not the `Container`; wire them in `container.ts`.
- DI only through `Container`. A module never imports from another module's folder —
  use shared repos on the container (`container.agentsRepo`, `container.repoIntel`, …).
- Every query is scoped by `workspaceId`.
- Secrets (LLM keys, `GITHUB_TOKEN`) go through `SecretsProvider`, never `AppConfig`.
- Throw `AppError` / `NotFoundError` from `src/platform/errors.ts`, not raw errors.
- Tests: hermetic by default with `src/adapters/mocks.ts`; DB tests → `*.it.test.ts`.

## Gotchas
- `POST /pulls/:id/review` is fire-and-forget: it returns `run_id`s immediately and
  the review runs in the background. Results arrive via SSE `done` + client refetch.
- The live log lives **only in memory** (`RunBus`). After a restart only the persisted
  `run_traces` survive; leftover `running` rows are marked `failed` on boot.
- Local-first: pulls routes fall back to DB data when GitHub/token is unavailable —
  don't turn those fallbacks into hard errors.
- Contract change in `src/vendor/shared` → mirror it in `client/src/vendor/shared`.
- reviewer-core is consumed as **source** via tsconfig alias — its changes affect server typecheck.

## Read when
- `docs/review-run-lifecycle.md` — touching `src/modules/reviews/`, `src/platform/sse.ts`, run status/cancel.
- `docs/adding-a-module.md` — adding a new feature module or route group.
- `README.md` — API map, env vars, review-context notes.
- `INSIGHTS.md` — before non-trivial work here. `specs/` — planned server features.

## Don't
- Edit `clones/**`, `src/db/migrations/meta/*`, or committed migration SQL.
- Edit `package.json` casually (it is `skip-worktree`).
- Put review logic (prompting, grounding, scoring) here — it belongs in reviewer-core.
