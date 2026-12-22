# root (cross-cutting) — INSIGHTS

Lessons that cost real time to learn across parts — `scripts/`, `.github/`, Docker/Postgres,
root configs, client ↔ server ↔ reviewer-core — and are not obvious from the code.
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
### 2026-12-21 — Opus writes the failing tests, Haiku implements: works, but spec lines without a test get narrowed
**Evidence:** `docs/haiku-implementation-review.md` (C1, Summary) · 2 parallel Haiku agents on `server/specs/002-conventions.md` / `client/specs/002-conventions.md`: 0 fix rounds, all tests green; the one spec deviation (no "not indexed" key in `client/messages/en/conventions.json`) was a spec line no test checked.
**Lesson:** With a detailed spec, failing tests written up front, and a required `SKILLS READ` block (rule + `file:line` per skill), Haiku produces correct, layer-clean code. It treats spec requirements that have no test as optional, though it says so in its report.
**Do:** In an implementer prompt, list the spec requirements that no test covers ("also required, not tested: …"), ask for a spec-bullet → file map in the report, and still review the diff against the spec, not only the test results.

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

### 2026-12-19 — Edited `.claude/agents/*.md` is not picked up by a subagent started right after the edit
**Evidence:** Claude Code 2.1.352, VS Code · `.claude/agents/pr-reviewer.md:16` (`## Steps`) · 3 runs started right after an edit all answered in the old format; a run started about 2 minutes later used the new one, without a restart.
**Lesson:** The agent definition is reloaded with a delay, and nothing says that a run used the old version, so a test of a prompt change can silently measure the previous prompt.
**Do:** After editing an agent, start one tiny probe run and look for a marker of the new version (for example a new output section) before starting expensive runs.

### 2026-12-19 — Review subagents list skills as applied without opening them, and count line numbers in the diff file
**Evidence:** `.claude/agents/pr-reviewer.md:16` (`## Steps`, `## Answer format`) · Sonnet 5.5 opened 1 of 5 passed skills on a backend diff but listed all 5 as applied; Haiku 5.5 cited `client/.env.example:9-11` for lines 4-6, twice, although the prompt already asked for current-file numbers. After requiring `SKILLS READ` and a quoted `Code:` line: 5 of 5 skills opened in each run, 63 of 65 line numbers exact.
**Lesson:** A plain instruction ("read each skill", "use current line numbers") is skipped without notice. Asking for output that proves the step was done changes the behaviour.
**Do:** In agent prompts, require visible evidence for each step that matters, and check it against the run's tool calls when testing. A `REVIEWED` list alone proves nothing.

### 2026-12-19 — zsh eats part of `git show $B:server/...`: `:s` after a variable is a modifier
**Evidence:** zsh on macOS · `B=$(git merge-base origin/main HEAD); git show $B:server/src/modules/reviews/service.ts` → "fatal: ambiguous argument 'f4f28d5…s/reviews/service.ts'"
**Lesson:** zsh reads `$B:s…` as the substitute modifier, also inside double quotes, so paths that start with `server/` or `scripts/` break while the same command works in bash.
**Do:** Put the variable in braces: `git show "${B}:server/src/..."`.

## Recurring Errors & Fixes
<!-- Error message → root cause → exact fix. -->
_None yet._

## Session Notes
<!-- One dated 2–4 line summary per wrap-up. -->
_None yet._

## Open Questions
<!-- - [ ] YYYY-MM-DD — question (evidence: ...) -->
_None yet._
