# Spec: Severity counts of the latest run in the PR list (server)

**Status:** draft

> ⚠️ The implementation hand-off for this spec lives in the temporary section "Implementation delta"
> of [client/specs/001-severity-counters.md](../../client/specs/001-severity-counters.md). This spec
> **cannot be set to done** until that section is deleted there.

## Goal
`GET /repos/:id/pulls` returns, for every PR, how many findings its latest finished run produced at
each severity level, plus that run's id, so the PR list can show severity counters without any extra request.

## Context / Why
Client feature [client/specs/001-severity-counters.md](../../client/specs/001-severity-counters.md)
(part 2) adds a FINDINGS column to the PR list and a modal with the run's findings. The list only has
`PrMeta`, which carries `score` and `cost_usd` but no findings. Fetching reviews per row would be N+1
requests. Same approach as [001-run-cost](001-run-cost.md): store the numbers on `agent_runs` when the
run completes and read them in the list query that already exists.

## Scope
- In:
  - three count columns on `agent_runs` + migration;
  - fill them when a run completes successfully;
  - `findings_counts` and `latest_run_id` in `GET /repos/:id/pulls`;
  - `PrMeta` contract in both vendored copies.
- Out (non-goals):
  - backfilling old runs (they stay `NULL`, shown as "—" by the client);
  - per-severity counts in `GET /pulls/:id/runs` (`RunSummary`) — the client derives them from reviews;
  - changes to reviewer-core;
  - recounting when a finding is later accepted or dismissed: counts are a snapshot of what the run produced.

## Contracts
- DB, `agent_runs` (`src/db/schema/runs.ts`):
  - `critical_count integer NULL`, `warning_count integer NULL`, `suggestion_count integer NULL` (no defaults).
  - Drizzle: `criticalCount: integer('critical_count')`, `warningCount: integer('warning_count')`,
    `suggestionCount: integer('suggestion_count')`.
- `PrMeta` (`contracts/platform.ts`, list endpoint only):
  - `findings_counts: z.object({ CRITICAL: z.number().int(), WARNING: z.number().int(), SUGGESTION: z.number().int() }).nullish()`;
  - `latest_run_id: z.string().nullish()`.
- Route shape otherwise unchanged: `GET /repos/:id/pulls`.

## Design notes
- `src/db/schema/runs.ts` + generated migration (`pnpm db:generate`, next number after `0010`).
- `src/modules/reviews/run-executor.ts`: on the success path, count `keptFindings` by severity (next to
  `countBlockers(...)`) and pass the three numbers to `completeAgentRun`. Failure / cancel / pre-work
  `failAll` paths write `NULL`.
- `src/modules/reviews/repository/run.repo.ts` (+ wrapper in `repository.ts`): `completeAgentRun`
  accepts `criticalCount?`, `warningCount?`, `suggestionCount?` (`number | null`), stored as given, `null` by default.
- `src/modules/pulls/routes.ts`: the existing workspace-scoped IN-query on `agent_runs`
  (`status='done'`, newest `ran_at` first, first row per PR), which today reads `cost_usd`, also selects
  `id` and the three counts. No new query.
  - `latest_run_id` = that run's `id`, or `null` when the PR has no done run.
  - `findings_counts` = `{ CRITICAL, WARNING, SUGGESTION }` from that run, or `null` when there is no
    done run or any of the three columns is `NULL` (run recorded before this feature).

## Acceptance criteria
<!-- Legend: `- [ ]` = not done yet · `- ✅` = done, covered by a passing test. -->
- [ ] **AC-SRV1** Migration adds `agent_runs.critical_count`, `warning_count`, `suggestion_count` as nullable `integer` with no default; existing rows are kept with `NULL`.
- [ ] **AC-SRV2** A successful run stores the number of kept findings of each severity; the three numbers add up to `findings_count`.
- [ ] **AC-SRV3** A failed / cancelled run stores `NULL` in all three columns.
- [ ] **AC-SRV4** `GET /repos/:id/pulls` returns `findings_counts` and `latest_run_id` of the PR's latest `done` run (by `ran_at`); both are `null` when the PR has no done run; `findings_counts` is `null` when that run has `NULL` counts. Workspace-scoped, and no additional DB query is added to the endpoint.
- [ ] **AC-SRV5** `PrMeta` is updated in both vendored copies (`server/src/vendor/shared`, `client/src/vendor/shared`).
- [ ] **AC-SRV6** `pnpm typecheck` and `pnpm test` in `server/` pass.

## Test plan
Every `it(...)` name carries its criterion id.
- **DB migration**: extend `test/migration-run-cost.it.test.ts` or add `test/migration-severity-counts.it.test.ts`
  (testcontainers, skipped without Docker): AC-SRV1 columns, types, nullability, no default; a legacy row survives with `NULL`.
- **Integration**: `test/reviews.it.test.ts` (`MockLLMProvider` returning findings of known severities):
  - AC-SRV2: counts per severity match the mock findings and sum to `findings_count`;
  - AC-SRV3: mock throws → `status='failed'`, all three counts `NULL`;
  - AC-SRV4: `GET /repos/:id/pulls` → counts + `latest_run_id` of the newer of two done runs; PR without runs → both `null`;
    latest done run with `NULL` counts → `findings_counts: null`, `latest_run_id` set.
- **Unit**: `test/contracts.test.ts` (AC-SRV5): `PrMeta` parses with and without `findings_counts` / `latest_run_id`, and with `null`.
- AC-SRV6: run in CI / locally.

## Open questions
- None.
