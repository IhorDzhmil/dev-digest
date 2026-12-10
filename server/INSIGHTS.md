# server — INSIGHTS

Lessons that cost real time to learn in `server` and are not obvious from the code.
Not a changelog and not a copy of CLAUDE.md — if a lesson becomes a stable rule,
promote it to CLAUDE.md (Gotchas). Written by the `engineering-insights` skill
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

## What Doesn't Work
<!-- Dead ends and antipatterns. Most often skipped, most valuable. -->
_None yet._

## Codebase Patterns
<!-- Conventions and architecture constraints you only find by breaking them. -->
_None yet._

## Tool & Library Notes
<!-- Dependency quirks; always include the version. -->
_None yet._

## Recurring Errors & Fixes
<!-- Error message → root cause → exact fix. -->
_None yet._

## Session Notes
<!-- One dated 2–4 line summary per wrap-up. -->

### 2026-12-10 — Run cost badge (agent_runs.cost_usd)
reviewer-core already returned `costUsd`, and now the server stores it: migration 0010 adds the column as `doublePrecision`, so Drizzle returns a number. The runs, trace and PR-list contracts expose it as `cost_usd`, and the client shows it with `RunCostBadge`. Specs: `server/specs/001-run-cost.md`, `client/specs/001-run-cost.md`. See "Testing a migration's upgrade path on pre-existing rows".

## Open Questions
<!-- - [ ] YYYY-MM-DD — question (evidence: ...) -->
_None yet._
