# server — INSIGHTS

Lessons that cost real time to learn in `server` and are not obvious from the code.
Not a changelog and not a copy of AGENTS.md — if a lesson becomes a stable rule,
promote it to AGENTS.md (Gotchas). Written by the `engineering-insights` skill
(`.claude/skills/engineering-insights/SKILL.md`). **Append-only** — never edit existing entries.

## Entry format

    ### YYYY-MM-DD — <specific title>
    **Evidence:** `path/to/file.ts:42` (`symbol`) · command / measured value
    **Lesson:** the non-obvious fact.
    **Do:** what to do (or avoid) next time.

## What Works
<!-- Approaches and solutions that worked here, and why the obvious one didn't. -->

### 2026-12-10 — Testing a migration's upgrade path on pre-existing rows
**Evidence:** `server/test/helpers/pg.ts:70` (`migrateUpTo`) · `server/test/migration-run-cost.it.test.ts:48` · `cd server && pnpm exec vitest run migration-run-cost` → 3 passed
**Lesson:** `runMigrations` (drizzle `migrate()`) always applies the whole migrations folder, so `startPg()` can't seed "legacy" rows before a new migration runs. `migrateUpTo(url, tag)` copies the migrations to a tmp dir with `meta/_journal.json` truncated at `tag`. A later full `runMigrations(url)` then applies only the remaining migrations.
**Do:** For a migration that alters an existing table: `migrateUpTo(url, '<previous tag>')` → insert old-shape rows → `runMigrations(url)` → assert the data survived. Reuse the helper and never edit the real journal.

### 2026-12-18 — Testing that a multi-step write is atomic: make one table fail with a trigger
**Evidence:** `server/test/helpers/failing-write.ts:9 (withFailingWrite)` · `cd server && pnpm exec vitest run atomic-writes`
**Lesson:** Most mid-sequence failures cannot be provoked through the API, because valid input passes every step. A temporary Postgres trigger that raises on INSERT/DELETE of one table breaks the real code at exactly that step, without mocking Drizzle.
**Do:** Wrap the call in `withFailingWrite(db, '<later table>', work, { op, when })` and assert that the earlier tables are unchanged. Run it once against the non-transactional code to see it fail.

### 2026-12-22 — "Re-scan gave no result": the scan finished, but the browser had left
**Evidence:** `server/src/modules/conventions/service.ts` (`scan` → `addCandidates` runs whatever the response does) · `server/src/modules/conventions/routes.ts:37` (`reply.raw.once('close')` + `writableFinished`) · dev log: `req-3y` had no `request completed` line, yet the DB had new rows about 4 min later
**Lesson:** A scan is one long HTTP request. If the page is left, the TanStack mutation state is gone and the response goes to a closed socket, but the server still saves the candidates. A missing `request completed` line in pino's log means the socket closed, not that the scan hung.
**Do:** Search the dev log for `conventions scan:` (started → `llm http_*` per try → finished/failed → saved, plus `client disconnected before the result was sent`). Check the `conventions` rows' `created_at` before assuming a scan failed.

## What Doesn't Work
<!-- Dead ends and antipatterns. Most often skipped, most valuable. -->

### 2026-12-14 — `POST /pulls/:id/review {all:true}` hangs in integration tests because of the seeded agents
**Evidence:** `server/test/reviews.it.test.ts:529-533` (test `AC-S8: POST /review {all:true} …`). With the seeded agents left enabled, `waitForPrRuns` timed out with no run finished.
**Lesson:** `seed()` creates agents on openrouter/anthropic. The test `MockLLMProvider` covers only the provider it is constructed with, such as `'openai'`. Runs of the other agents never leave `running`, so `{all:true}` never completes.
**Do:** Before `{all:true}` in a test, disable every agent you did not create: `PUT /agents/:id {enabled:false}`. Or use `{agentId}` per agent.

## Codebase Patterns
<!-- Conventions and architecture constraints you only find by breaking them. -->

### 2026-12-14 — One review = one `multi_agent_runs` row (`agent_runs.multi_run_id`)
**Evidence:** `server/src/modules/reviews/service.ts:120` (`runReview` → `createMultiAgentRun`) · `server/src/modules/reviews/repository/run.repo.ts:78` (`deleteAgentRun` removes the empty review) · migration `0011_lonely_risque.sql`.
**Lesson:** Every `POST /pulls/:id/review` creates a `multi_agent_runs` row, including a single-agent run, and links each `agent_runs` row to it via `multi_run_id`. Runs created before 0011 have `multi_run_id = NULL`. PR-list `cost_usd` sums the done runs of the newest such row, and that newest row counts even while it is still running.
**Do:** For any "per review" aggregate (cost, M7 multi-agent view, `MultiAgentRun.total_cost_usd`), group by `multi_run_id`. Do not add a parallel batch id or group by `ran_at` proximity. Any new run-deletion path must also drop the `multi_agent_runs` row once it has no runs left.

### 2026-12-21 — Workspace-wide "known rules" make integration tests order-dependent
**Evidence:** `server/src/modules/conventions/service.ts` (`scan`, known rules from `listConventionSkillBodies`) · `server/test/conventions.it.test.ts` (AC-C3 creates a `type=convention` skill, AC-C9 later scans the same workspace) · `cd server && pnpm exec vitest run test/conventions.it.test.ts` → 11 pass; the AC-C9 test alone passes, the full file fails it.
**Lesson:** A rule of any `type=convention` skill in the workspace is dropped from every later scan, so a test that expects a rule to survive depends on which skills earlier tests created in the same workspace.
**Do:** When a test scans in a workspace shared with other tests, use a fresh workspace or rules that no earlier test put into a skill. Do not change the known-rules check to get around it.

### 2026-12-21 — Non-uuid strings in a `uuid` column make Postgres throw, not return no rows
**Evidence:** `server/src/modules/conventions/repository.ts` (`listByIds`, UUID filter) · `server/src/vendor/shared/contracts/knowledge.ts` (`CreateSkillFromConventions.convention_ids` is a plain string array)
**Lesson:** The contract accepts any string for `convention_ids` (the contract test uses `'a'`). Passing `'a'` into `inArray(uuid column)` fails with a 500 from Postgres.
**Do:** Filter ids that are not uuids before querying, so an invalid id becomes a 422 from the service, not a 500 from the database.

## Tool & Library Notes
<!-- Dependency quirks; always include the version. -->
### 2026-12-15 — Raw `sum(integer)` / `array_agg` over a LEFT JOIN in Drizzle 0.45 + postgres-js 3.4: bigint strings and `[null]`
**Evidence:** `server/src/modules/pulls/routes.ts:159` (`critical: sql\`sum(...)\``), `:162` (`array_agg(...) filter (where ... is not null)`), `:176` (`Number(row.critical ?? 0)`)
**Lesson:** Postgres `sum(integer)` returns `bigint`, and postgres-js gives it back as a **string**. The `sql<number>` generic does not convert it. `sum(double precision)` comes back as a number, which is why `cost_usd` "just works". When a LEFT JOIN matches no rows, `array_agg(col)` returns `[null]`, not `NULL`.
**Do:** wrap integer sums and counts from raw `sql` in `Number(...)`, typed as `sql<string | number | null>`. Write `array_agg(x) filter (where x is not null)` and treat an empty result as `null`.

### 2026-12-18 — Postgres `now()` is frozen inside a transaction, so `defaultNow()` gives every row the same time
**Evidence:** `server/src/modules/reviews/repository/run.repo.ts:170 (startReviewRuns)`
**Lesson:** `defaultNow()` is `now()`, the transaction start time. Moving several inserts into one `db.transaction` makes their timestamps equal, and any `ORDER BY` on that column (run history sorts by `ran_at`) loses its order without an error.
**Do:** When rows inserted in one transaction are later sorted by a timestamp, set it explicitly: ``ranAt: sql`clock_timestamp()` ``.

### 2026-12-18 — Delete-then-insert needs a parent row lock, not only a transaction
**Evidence:** `server/src/modules/pulls/repository.ts:233 (replaceDetail)` · `server/test/atomic-writes.it.test.ts:241` (5 parallel `GET /pulls/:id` stored the file twice before the fix)
**Lesson:** `pr_files` and `pr_commits` have no unique key. Under READ COMMITTED two overlapping replacements do not see each other's uncommitted inserts, so both sets of rows can survive even when each runs in its own transaction.
**Do:** Start the transaction with `select … .for('update')` on the parent row, as `replaceDetail` does, or add a unique key and upsert.

### 2026-12-19 — Two source files contain a raw NUL byte, so git and grep treat them as binary
**Evidence:** `server/src/adapters/depgraph/index.ts:93` (`key`) · `server/src/modules/repo-intel/pipeline/repo-map.ts:63` (`key`) · `git diff --numstat <base> -- <file>` → `-	-`
**Lesson:** Both use a literal NUL character as a separator inside a template string. `git diff` then shows only "Binary files differ" and a plain search reports "binary file matches", so changes in these files are easily missed in a review.
**Do:** Read them with `git diff --text` and `grep -a`. In new code write the escape `\0` instead of the raw character: the string is the same and the file stays text.

### 2026-12-20 — fflate 0.8: limit the unpacked size by counting output, and feed the input in small steps
**Evidence:** `server/src/adapters/archive/zip.ts:6` (`STEP_BYTES`), `server/src/adapters/archive/zip.ts:25` (`read`) · `cd server && pnpm exec vitest run test/skills-import.test.ts` (AC-S13: false declared size)
**Lesson:** the size in a zip header is written by the author of the archive and can be false, so checking it does not stop a zip bomb. The streaming `Unzip` inflates everything it gets in one `push`, so a limit checked between pushes works only if the pushes are small.
**Do:** for untrusted archives use `Unzip` + `UnzipInflate`, push about 1 KB at a time, add up the chunk lengths and stop at the limit. Also skip `__MACOSX/`, `.DS_Store` and `._*`: macOS adds a `._name.md` twin that looks like a second markdown file.

## Recurring Errors & Fixes
<!-- Error message → root cause → exact fix. -->
_None yet._

## Session Notes
<!-- One dated 2–4 line summary per wrap-up. -->

### 2026-12-10 — Run cost badge (agent_runs.cost_usd)
reviewer-core already returned `costUsd`, and now the server stores it: migration 0010 adds the column as `doublePrecision`, so Drizzle returns a number. The runs, trace and PR-list contracts expose it as `cost_usd`, and the client shows it with `RunCostBadge`. Specs: `server/specs/001-run-cost.md`, `client/specs/001-run-cost.md`. See "Testing a migration's upgrade path on pre-existing rows".

### 2026-12-14 — PR-list cost = sum over the latest review
`GET /repos/:id/pulls` `cost_usd` is now the SUM of the done runs of the PR's latest review, where a review is a `multi_agent_runs` row (migration 0011, `agent_runs.multi_run_id`). The code was written TDD by a subagent. Server: 222 tests green; client: 58 tests green. See "One review = one `multi_agent_runs` row" and "`POST /pulls/:id/review {all:true}` hangs in integration tests because of the seeded agents".

## Open Questions
<!-- - [ ] YYYY-MM-DD — question (evidence: ...) -->
- [ ] 2026-12-19 — Can a finished run get a wrong status? From reading the code, not reproduced: `completeAgentRun` updates by id without checking the current status, so a cancel that arrives after the last `checkCancelled` can be overwritten with `done`; and if `saveRunTrace` fails after `saveCompletedReview` has committed, the `catch` marks the run `failed` with 0 findings although the review is saved. (evidence: `server/src/modules/reviews/repository/run.repo.ts:197` (`completeAgentRun`), `server/src/modules/reviews/run-executor.ts:295` (`saveRunTrace`))
