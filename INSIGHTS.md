# root (cross-cutting) — INSIGHTS

Lessons that cost real time to learn across parts — `scripts/`, `.github/`, Docker/Postgres,
root configs, client ↔ server ↔ reviewer-core — and are not obvious from the code.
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
_None yet._

## What Doesn't Work
<!-- Dead ends and antipatterns. Most often skipped, most valuable. -->
_None yet._

## Codebase Patterns
<!-- Conventions and architecture constraints you only find by breaking them. -->
### 2026-12-15 — Run id → findings goes through `reviews.run_id`, not `findings`
**Evidence:** `server/src/db/schema/reviews.ts:19` (`reviews.runId`) · `server/src/db/schema/reviews.ts:30` (`findings.reviewId`) · `server/src/db/schema/runs.ts:8` (`agentRuns`)
**Lesson:** `findings` has no `run_id`; a run's findings hang off the `reviews` row whose `run_id` is the agent run. `agent_runs.*_count` columns are snapshots at completion, not live counts.
**Do:** Inspect a run from the shell with `docker exec devdigest-postgres psql -U devdigest -d devdigest -c "select f.severity,f.file,f.start_line,f.title from findings f join reviews r on r.id=f.review_id where r.run_id='<run-id>'"` (verdict/summary are on `reviews`, model/cost on `agent_runs`).

## Tool & Library Notes
<!-- Dependency quirks; always include the version. -->
### 2026-12-15 — `deepseek/deepseek-v4-flash` (OpenRouter) reviewer: confidence is uninformative, file attribution can be wrong
**Evidence:** General Reviewer run on a 19-file seeded-bug diff → 24 findings, `findings.confidence = 1` on 23 of them; one CRITICAL cited `client/src/lib/api.ts` for `JWT_SECRET`/`ADMIN_PASSWORD` that live only in `server/src/platform/config.ts` (which it never flagged). Same diff + `docs/agent-prompts/general-reviewer.md` on Sonnet: correct file, no such miss.
**Lesson:** With this model, `confidence` cannot be used to filter/rank findings, and a finding's `file` may not contain the cited code — the grounding check is what catches it. It also rates perf issues (polling, refetch loops) as CRITICAL despite the prompt's severity rules.
**Do:** When comparing models on `docs/agent-prompts/*.md`, spot-check each finding's file/line against the diff and compare severity calibration, not just counts; don't build confidence thresholds on this model's output.

### 2026-12-15 — Sonnet 5.5 with `general-reviewer.md`: bundles several issues per finding, still inflates perf to CRITICAL
**Evidence:** Same 19-file seeded-bug diff, `docs/agent-prompts/general-reviewer.md` given to `claude-sonnet-5-5` (diff-only, outside the app pipeline) → 18 findings. One finding covered swallowed error + untyped `req: any` + missing query schema + response-shape change in `server/src/modules/agents/routes.ts`; one finding bundled 4 unrelated broken tests across `server/test/*` and `client/**/*.test.ts`. Render loop in `AgentsListView.tsx` and the unbounded cache in `server/src/modules/agents/service.ts` were rated CRITICAL. Missed the real divide-by-zero `ratio: enabled / total` in `client/src/lib/hooks/agents.ts` (`useAgentStatsOld`) that DeepSeek caught.
**Lesson:** The prompt's "report only DISTINCT issues" rule does not stop Sonnet from merging related mechanisms into one finding; a bundled finding cannot be accepted/dismissed per issue and undercounts per-severity totals. The severity rubric alone does not keep performance issues out of CRITICAL for either model.
**Do:** If tuning `general-reviewer.md`, add an explicit "one mechanism = one finding (one file:line range)" rule with an example, and state that performance/resource issues are WARNING unless they cause a crash or data loss. When comparing models, count distinct mechanisms, not findings.

## Recurring Errors & Fixes
<!-- Error message → root cause → exact fix. -->
_None yet._

## Session Notes
<!-- One dated 2–4 line summary per wrap-up. -->
_None yet._

## Open Questions
<!-- - [ ] YYYY-MM-DD — question (evidence: ...) -->
_None yet._
