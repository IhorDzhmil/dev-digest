# Spec: Severity counts of the latest batch in the PR list (server)

**Status:** done

## Goal
`GET /repos/:id/pulls` returns, for every PR, how many findings its **latest batch** produced at each
severity level, plus the ids of that batch's done runs, so the PR list can show severity counters without any
extra request. A batch is one `multi_agent_runs` row: all agents launched together by one
`POST /pulls/:id/review`, even if only one agent was launched. This is the same unit the PR-list `cost_usd` uses.

## Context / Why
Client feature [client/specs/001-severity-counters.md](../../client/specs/001-severity-counters.md)
(part 2) adds a FINDINGS column to the PR list and a modal with the latest batch's findings. The list only has
`PrMeta`, which carries `score` and `cost_usd` but no findings. Fetching reviews per row would be N+1
requests. Same approach as [001-run-cost](001-run-cost.md): store the numbers on `agent_runs` when the
run completes and aggregate them in the list query that already computes the cost of the latest batch.

## Scope
- In:
  - three count columns on `agent_runs` + migration;
  - fill them when a run completes successfully;
  - `findings_counts` and `latest_run_ids` in `GET /repos/:id/pulls`;
  - `PrMeta` contract in both vendored copies.
- Out (non-goals):
  - backfilling old runs (they stay `NULL`, shown as "—" by the client);
  - per-severity counts in `GET /pulls/:id/runs` (`RunSummary`) — the client derives them from reviews;
  - changes to reviewer-core;
  - recounting when a finding is later accepted or dismissed: counts are a snapshot of what the run produced;
  - deduplicating the same problem reported by two agents of one batch: it is counted twice;
  - any marker for failed / cancelled agents of a batch: they simply contribute nothing.

## Contracts
- DB, `agent_runs` (`src/db/schema/runs.ts`):
  - `critical_count integer NULL`, `warning_count integer NULL`, `suggestion_count integer NULL` (no defaults).
  - Drizzle: `criticalCount: integer('critical_count')`, `warningCount: integer('warning_count')`,
    `suggestionCount: integer('suggestion_count')`.
- `PrMeta` (`contracts/platform.ts`, list endpoint only):
  - `findings_counts: z.object({ CRITICAL: z.number().int(), WARNING: z.number().int(), SUGGESTION: z.number().int() }).nullish()`;
  - `latest_run_ids: z.array(z.string()).nullish()`: ids of the done runs of the latest batch.
- Route shape otherwise unchanged: `GET /repos/:id/pulls`.

## Design notes
- `src/db/schema/runs.ts` + generated migration (`pnpm db:generate` → `0012_<name>.sql`; drizzle-kit picks the name).
- `src/modules/reviews/run-executor.ts`: on the success path, count `keptFindings` by severity (next to
  `countBlockers(...)`) and pass the three numbers to `completeAgentRun`. Failure / cancel / pre-work
  `failAll` paths write `NULL`.
- `src/modules/reviews/repository/run.repo.ts` (+ wrapper in `repository.ts`): `completeAgentRun`
  accepts `criticalCount?`, `warningCount?`, `suggestionCount?` (`number | null`), stored as given, `null` by default.
- `src/modules/pulls/routes.ts` (`latestCostByPr` block): the existing query, `latest` subquery
  (newest `multi_agent_runs` row per PR, workspace-scoped) `leftJoin` `agent_runs` (`multi_run_id = latest.id`,
  `status = 'done'`) `groupBy` PR, which today selects `sum(cost_usd)`, also selects:
  - `sum(critical_count)`, `sum(warning_count)`, `sum(suggestion_count)`;
  - `array_agg(agent_runs.id)` of the joined done runs (filter out the `NULL` produced by the left join).
  No new query.
- Rules, the same as cost:
  - Latest batch = the newest `multi_agent_runs` row, **even if it is still running**. Counts are the partial
    sum of its agents that are already `done`; they grow as more agents finish.
  - Failed / cancelled agents of the batch contribute nothing.
  - The same problem found by two agents is counted twice (plain sum, no dedup).
  - `findings_counts` = `{ CRITICAL, WARNING, SUGGESTION }` sums, or `null` when the latest batch has no done
    run with recorded counts: none done yet, or only runs from before this feature (`NULL` counts).
    Sums are returned as JS numbers (Postgres `sum(integer)` is `bigint`, so cast or `Number(...)`).
  - `latest_run_ids` = the batch's done run ids, or `null` when it has no done run.
  - A PR with no batch (never reviewed, or only legacy runs without `multi_run_id`) → both `null`.

## Acceptance criteria
<!-- Legend: `- [ ]` = not done yet · `- ✅` = done, covered by a passing test. -->
- ✅ **AC-SRV1** Migration adds `agent_runs.critical_count`, `warning_count`, `suggestion_count` as nullable `integer` with no default; existing rows are kept with `NULL`.
- ✅ **AC-SRV2** A successful run stores the number of kept findings of each severity; the three numbers add up to `findings_count`.
- ✅ **AC-SRV3** A failed / cancelled run stores `NULL` in all three columns.
- ✅ **AC-SRV4** `GET /repos/:id/pulls` returns, for the PR's latest batch (newest `multi_agent_runs` row, even if still running), `findings_counts` = per-severity sums over its `done` runs (failed / cancelled ignored, no dedup) and `latest_run_ids` = those runs' ids. Both are `null` when the batch has no done run or the PR has no batch; `findings_counts` is `null` when the done runs have only `NULL` counts. Workspace-scoped, computed in the existing cost query: no additional DB query.
- ✅ **AC-SRV5** `PrMeta` is updated in both vendored copies (`server/src/vendor/shared`, `client/src/vendor/shared`).
- ✅ **AC-SRV6** `pnpm typecheck` and `pnpm test` in `server/` pass.

## Test plan
Every `it(...)` name carries its criterion id.
- **DB migration**: extend `test/migration-run-cost.it.test.ts` or add `test/migration-severity-counts.it.test.ts`
  (testcontainers, skipped without Docker): AC-SRV1 columns, types, nullability, no default; a legacy row survives with `NULL`.
- **Integration**: `test/reviews.it.test.ts` (`MockLLMProvider` returning findings of known severities):
  - AC-SRV2: counts per severity match the mock findings and sum to `findings_count`;
  - AC-SRV3: mock throws → `status='failed'`, all three counts `NULL`;
  - AC-SRV4:
    - a batch of two done agents → counts are the per-level sums, `latest_run_ids` holds both ids;
    - a batch with one done and one failed agent → only the done one counts, only its id is returned;
    - an older batch with findings and a newer batch with no done run yet → both `null`;
    - a newer batch with one of two agents done → partial sum of that one;
    - PR without runs, or only legacy runs (no `multi_run_id`) → both `null`;
    - done runs with `NULL` counts only → `findings_counts: null`, `latest_run_ids` set.
- **Unit**: `test/contracts.test.ts` (AC-SRV5): `PrMeta` parses with and without `findings_counts` / `latest_run_ids`, and with `null`.
- AC-SRV6: run in CI / locally.

## Open questions
- None.
