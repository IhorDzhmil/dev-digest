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
  `GET /repos/:id/pulls` (sum of done runs of the PR's latest review); `agent_runs.multi_run_id` linking
  each run to its review (`multi_agent_runs` row, one per `POST /pulls/:id/review`); contracts in both vendored copies.
- Out (non-goals): backfilling old runs, changes to reviewer-core.

## Contracts
- DB: `agent_runs.cost_usd double precision NULL` (no default). Drizzle: `costUsd: doublePrecision('cost_usd')`
  (double, so Drizzle returns `number`, not `string` as with `numeric`).
- `RunSummary.cost_usd: z.number().nullable()` (`trace.ts`).
- `RunStats.cost_usd: z.number().nullish()` — nullish because traces persisted before this feature lack the field.
- DB: `agent_runs.multi_run_id uuid NULL` FK → `multi_agent_runs(id)` ON DELETE SET NULL (migration `0011_*.sql`).
- `PrMeta.cost_usd: z.number().nullish()` (`platform.ts`, list endpoint only) — USD sum of done runs of the PR's
  latest review (`multi_agent_runs`); null when none.
- Routes (unchanged shapes otherwise): `GET /pulls/:id/runs`, `GET /runs/:id/trace`, `GET /repos/:id/pulls`.

## Design notes
- `src/db/schema/runs.ts` + generated migration `0010_*.sql`.
- `src/modules/reviews/repository/run.repo.ts` (+ wrapper in `repository.ts`): `completeAgentRun`
  accepts `costUsd?: number | null`; `listRunsForPull` maps `cost_usd`.
- `src/modules/reviews/run-executor.ts`: success path passes `outcome.costUsd` to
  `completeAgentRun` and `trace.stats.cost_usd`; failure / cancel / pre-work `failAll`
  and `traceFromBuffer` write `null`.
- `src/modules/reviews/service.ts` `runReview`: creates one `multi_agent_runs` row (`createMultiAgentRun`) per call and
  passes its id to every `createAgentRun`.
- `src/modules/pulls/routes.ts`: one workspace-scoped query — `DISTINCT ON (pr_id)` newest `multi_agent_runs`
  (even if still running) LEFT JOIN done `agent_runs` of it, `SUM(cost_usd)` per PR → `cost_usd`.
  Legacy runs (`multi_run_id` NULL) are ignored; no fallback.
- `deleteAgentRun` (`run.repo.ts`): after deleting a run, removes its `multi_agent_runs` row when no runs are left.

## Acceptance criteria
- ✅ **AC-S1** Migration adds `agent_runs.cost_usd double precision NULL` with no default; existing rows are kept with `cost_usd = NULL`.
- ✅ **AC-S2** A successful run stores `cost_usd = outcome.costUsd` (sum over all LLM calls); no extra model calls are made.
- ✅ **AC-S3** A failed / cancelled run stores `cost_usd = NULL`.
- ✅ **AC-S4** `GET /pulls/:id/runs` returns `cost_usd` (number | null) for every run.
- ✅ **AC-S5** `GET /runs/:id/trace` returns `stats.cost_usd` for new runs; old traces without the field stay valid (nullish).
- ✅ **AC-S6** `GET /repos/:id/pulls` returns `cost_usd` = SUM of `cost_usd` of the `done` runs of the PR's latest review (`multi_agent_runs` with max `ran_at`, even if in progress); `null` when that review has no done run / all costs NULL, when only legacy runs (no `multi_run_id`) exist, or the PR has no runs. Workspace-scoped.
- ✅ **AC-S7** Contracts `RunSummary`, `RunStats`, `PrMeta` are updated in both vendored copies.
- ✅ **AC-S8** `POST /pulls/:id/review` (`{all:true}` or one agent) creates exactly one `multi_agent_runs` row; all `agent_runs` it creates have `multi_run_id` = that row. Migration adds `multi_run_id` (uuid, nullable, FK ON DELETE SET NULL; legacy rows NULL).
- ✅ **AC-S9** Deleting the last run of a review removes its (now empty) `multi_agent_runs` row; the PR's cost falls back to the previous review's sum.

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
  - AC-S6: `GET /repos/:id/pulls` → review with two done runs = sum; older vs newer review → newer sum; failed/running
    runs ignored; newest review with no done runs → `null`; done NULL-cost + done 0.004 → 0.004, all NULL → `null`;
    legacy runs without `multi_run_id` → `null`; PR without runs → `null`.
  - AC-S8: `POST /pulls/:id/review {all:true}` with two agents → one `multi_agent_runs` row, both runs linked,
    list cost = sum of both.
  - AC-S9: `DELETE /runs/:id` for every run of the latest review → row removed, cost = previous review's sum.
- **DB migration** (`test/migration-run-cost.it.test.ts`) — AC-S8: `agent_runs.multi_run_id` uuid, nullable, FK
  `multi_agent_runs` with `confdeltype='n'`; legacy rows get NULL.
- **Unit** — `test/contracts.test.ts` (AC-S7): `RunSummary` parses with `cost_usd: null` and a number, fails
  without the field; `RunStats` parses without `cost_usd` (old trace); `PrMeta` parses with/without `cost_usd`.

## Open questions
- None.
