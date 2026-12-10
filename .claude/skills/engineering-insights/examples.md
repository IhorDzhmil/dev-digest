# Examples — good vs bad entries

Test for every entry: *if it would be obvious to anyone reading the code — don't write it.*

> The paths, line numbers and errors below are **illustrations of the format**, not real findings.
> Never copy them into an INSIGHTS.md without verifying them at HEAD.

## ❌ Bad → ✅ Good

**❌** `Zod contracts can be tricky.` — noise; no file, no action.

**✅**
```md
### 2026-12-09 — Contract changed in one vendored copy only → client breaks at runtime
**Evidence:** `server/src/vendor/shared/contracts/review.ts:31` (`FindingSchema`) vs `client/src/vendor/shared/contracts/review.ts:29` · UI console: "Expected string, received undefined"
**Lesson:** server and client each vendor their own copy of the contracts; typecheck passes on both sides even when they diverge.
**Do:** apply every contract change to both `*/src/vendor/shared` copies; diff them before finishing (`diff -r server/src/vendor/shared client/src/vendor/shared`).
```

**❌** `Be careful with async in jobs.`

**✅**
```md
### 2026-12-09 — Promise.all over clone fetches times out past ~30 repos
**Evidence:** `server/src/modules/repo-intel/indexer.ts:118` (`indexAll`) · measured: 30 repos → 60s timeout, 10-at-a-time batches → 14s
**Lesson:** the indexer fires all git fetches at once; the host rate-limits and the job hits the 60s timeout.
**Do:** in this module use `Promise.allSettled()` in batches of 10; don't raise the timeout instead.
```

**❌** `Fixed a bug in the review page.` — changelog, not a lesson.

**❌** `Use pnpm in client.` — already in CLAUDE.md → duplicate.

## What Doesn't Work — the section people skip

```md
### 2026-12-09 — Mocking the LLM client in reviewer-core unit tests doesn't catch prompt regressions
**Evidence:** `reviewer-core/src/prompt/build.ts:54` (`buildPrompt`) · tests green, real run returned 0 findings
**Lesson:** the mock returns canned findings regardless of the prompt, so a broken prompt template still passes.
**Do:** snapshot-test `buildPrompt` output instead of asserting on mocked LLM responses.
```

## Open Questions

```md
- [ ] 2026-12-09 — Why does the SSE stream drop the first event after a server hot-reload? (evidence: `server/src/sse/stream.ts:40` (`openStream`), reproducible 3/3)
```

## Full wrap-up — 2 entries

Task: added a column to `reviews`, UI showed nothing.

1. Candidate "migrations aren't applied on boot" → already in root CLAUDE.md Gotchas → **dropped**.
2. Candidate "`db:generate` silently produced an empty migration because the schema file wasn't exported from the schema index" → non-obvious, evidenced → **What Doesn't Work** in `server/INSIGHTS.md`.
3. Candidate "TanStack Query kept stale data, needed to invalidate `['review', id]`" → **Recurring Errors & Fixes** in `client/INSIGHTS.md`.
4. Session Note in `server/INSIGHTS.md` (root cause lives there) + a one-line pointer in `client/INSIGHTS.md`.

Report: `Insights: +1 → server/INSIGHTS.md (What Doesn't Work), +1 → client/INSIGHTS.md (Recurring Errors & Fixes), Session Note added.`

## Trivial session — 0 entries

Task: fixed a typo in a button label. Nothing surprising happened.

Report: `Insights: nothing worth recording (0 entries).` — no Session Note, no file changes.
