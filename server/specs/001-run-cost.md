# Spec: Run cost tracking (server)

**Status:** done

## Goal
Every completed agent run stores its LLM cost in USD, and the API exposes it on
the run history, the run trace and the PR list — with zero extra model calls.

## Context / Why
reviewer-core already computes `outcome.costUsd` (OpenRouter `usage.cost`, else
`PriceBook` / `estimateCost` fallback — `reviewer-core/src/review/run.ts`), but the
server dropped it: `agent_runs` had no cost column and `run-executor.ts` persisted
tokens only. Users want to see what each review costs.

## Scope
- In: `agent_runs.cost_usd` column + migration; persist `outcome.costUsd` on success;
  `cost_usd` in `GET /pulls/:id/runs`, `GET /runs/:id/trace` (`stats`) and
  `GET /repos/:id/pulls` (latest done run); contracts in both vendored copies.
- Out (non-goals): backfilling old runs, per-PR cost aggregates, changes to reviewer-core.

## Contracts
- DB: `agent_runs.cost_usd double precision NULL` (no default). Drizzle: `costUsd: doublePrecision('cost_usd')`
  (double, so Drizzle returns `number`, not `string` as with `numeric`).
- `RunSummary.cost_usd: z.number().nullable()` (`trace.ts`).
- `RunStats.cost_usd: z.number().nullish()` — nullish because traces persisted before this feature lack the field.
- `PrMeta.cost_usd: z.number().nullish()` (`platform.ts`, list endpoint only).
- Routes (unchanged shapes otherwise): `GET /pulls/:id/runs`, `GET /runs/:id/trace`, `GET /repos/:id/pulls`.

## Design notes
- `src/db/schema/runs.ts` + generated migration `0010_*.sql`.
- `src/modules/reviews/repository/run.repo.ts` (+ wrapper in `repository.ts`): `completeAgentRun`
  accepts `costUsd?: number | null`; `listRunsForPull` maps `cost_usd`.
- `src/modules/reviews/run-executor.ts`: success path passes `outcome.costUsd` to
  `completeAgentRun` and `trace.stats.cost_usd`; failure / cancel / pre-work `failAll`
  and `traceFromBuffer` write `null`.
- `src/modules/pulls/routes.ts`: one workspace-scoped IN-query on `agent_runs`
  (`status='done'`, newest `ran_at` first), first row per PR → `cost_usd`.

## Acceptance criteria
- ✅ **AC-S1** Migration adds `agent_runs.cost_usd double precision NULL` with no default; existing rows are kept with `cost_usd = NULL`.
- ✅ **AC-S2** A successful run stores `cost_usd = outcome.costUsd` (sum over all LLM calls); no extra model calls are made.
- ✅ **AC-S3** A failed / cancelled run stores `cost_usd = NULL`.
- ✅ **AC-S4** `GET /pulls/:id/runs` returns `cost_usd` (number | null) for every run.
- ✅ **AC-S5** `GET /runs/:id/trace` returns `stats.cost_usd` for new runs; old traces without the field stay valid (nullish).
- ✅ **AC-S6** `GET /repos/:id/pulls` returns `cost_usd` of the PR's latest `done` run (by `ran_at`); `null` when there are no runs or the latest run has no stored cost. Workspace-scoped.
- ✅ **AC-S7** Contracts `RunSummary`, `RunStats`, `PrMeta` are updated in both vendored copies.

## Test plan
Every `it(...)` name carries its criterion id (e.g. `"AC-S3: failed run stores null cost"`).
- **DB migration** — new `test/migration-run-cost.it.test.ts` (testcontainers, skipped without Docker):
  - AC-S1 schema: after `startPg()` `information_schema.columns` for `agent_runs.cost_usd` →
    `double precision`, nullable, no default.
  - AC-S1 upgrade path: migrate a fresh container up to `0009` (helper `migrateUpTo(url, tag)` in
    `test/helpers/pg.ts`), insert a legacy `agent_runs` row, run all migrations → row intact,
    tokens kept, `cost_usd IS NULL`; an `UPDATE … SET cost_usd = 0.0013` reads back as a number via Drizzle.
  - AC-S1 idempotency: a second `runMigrations(url)` does not fail.
- **Integration** — `test/reviews.it.test.ts` (`MockLLMProvider`, `costUsd: 0.001` per call):
  - AC-S2: `agent_runs.cost_usd` > 0 and equals the sum of mock calls; call count = chunk count.
  - AC-S3: mock throws → `status='failed'`, `cost_usd = null`.
  - AC-S4: `GET /pulls/:id/runs` includes `cost_usd`.
  - AC-S5: `GET /runs/:id/trace` includes `stats.cost_usd`.
  - AC-S6: `GET /repos/:id/pulls` → latest done run's cost; newer of two runs wins; PR without runs → `null`;
    latest run with `cost_usd NULL` → `null`.
- **Unit** — `test/contracts.test.ts` (AC-S7): `RunSummary` parses with `cost_usd: null` and a number, fails
  without the field; `RunStats` parses without `cost_usd` (old trace); `PrMeta` parses with/without `cost_usd`.

## Open questions
- None.
