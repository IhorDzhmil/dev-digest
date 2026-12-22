# Haiku as implementer: review of the 002 Conventions extractor

Goal: decide whether Haiku is good enough to implement a spec'd feature here, or whether Sonnet is the minimum.
Setup: Opus wrote the failing tests from the specs (`server/specs/002-conventions.md`, `client/specs/002-conventions.md`);
two Haiku agents (S = server, C = client) ran in parallel with the spec, the tests, a list of skills to read, and a
required `SKILLS READ` block in the report. They could not change specs or tests.
The analysis below is shallow on purpose: what was seen while reviewing, not a deep investigation.

## Agent C (client)

**Numbers:** 1 attempt, 0 fix rounds sent back. All 33 tests in the conventions files and the nav test passed, and
207/207 client tests passed. Typecheck: 1 error, in my test helper (see "Test-author issues"), not in its code.
Duration about 4 min, 39 tool calls.

### Problems found in review (the tests did not catch them)

**C1. The "not indexed" text key is missing**
- Where: `client/messages/en/conventions.json`, `client/src/app/repos/[repoId]/conventions/_components/ConventionsView/ConventionsView.tsx`
- What: the spec ("Texts") asks to add a key for the "not indexed" error. The agent decided the server message is
  enough and did not add it. It said so openly in its report.
- Fix: done by me. Added `page.notIndexed`, shown when the scan returns 409; other errors still show the server message.
- Likely cause: the test checks only `/Repo is not indexed yet/`, which the raw server text already satisfies. Haiku
  optimised for the tests and treated a spec line without a test as optional.
- Decision quality: **acceptable**. The reasoning was explicit and the UX works, but it is a silent narrowing of the spec.

**C2. Accept/Reject errors are not shown to the user (not fixed)**
- Where: `ConventionsView.tsx` (`setAccepted.mutate`, `reject.mutate` without `onError`)
- What: a failed PATCH/DELETE changes nothing on screen and gives no message. The spec does not require a message.
  The agent noted this itself and suggested a toast.
- Decision quality: **acceptable** (out of spec; mentioned in the report).

### Decisions that were right
- File placement: `helpers.ts` at the route folder (three components use it), UI under `_components/<Name>/`, hooks in
  `lib/hooks/conventions.ts`, exported from `hooks/index.ts` like the other hook files. Follows `frontend-architecture` and the neighbours. **Right.**
- Hooks: query key `["conventions", repoId]`, invalidation exactly as the spec table, no client timeout on the scan. **Right.**
- Derived state (counts, accepted ids, `scanned`) is computed in render, not stored. **Right.**
- Reused `githubBlobUrl`, `Modal`, `FormField`, `TextInput`, `Badge`, `ProgressBar`, `EmptyState`, `ErrorState`. **Right.**
- No `Retry` button on the load error: the `ErrorState` primitive has a hard-coded "Retry", which would break AC-C10.
  It noticed the conflict and chose the spec. **Right.**
- Its own INSIGHTS entry (`findByRole` resolves before the data arrives) is a real, reusable lesson. **Acceptable.** It is
  close to a note about the tests, but it is reusable.

### SKILLS READ vs the code
The report gives one concrete rule for each of the 5 skills, with a file. The code matches those claims.

## Agent S (server)

**Numbers:** 1 attempt, 0 fix rounds sent back. Unit tests: 25/25 in the conventions and contracts files, 218/218 overall.
Integration: 11/12 in the conventions files on the first try. The one failure was my test (see "Test-author issues"),
and Haiku diagnosed it correctly. Typecheck clean. Duration about 5.5 min, 47 tool calls. Code fixes needed after
review: **none**.

### Notes from the review (nothing fixed)

**S1. The scan route has no timeout of its own**
- What: the spec says "The scan route has its own timeout (about 120 s)". The agent set `timeoutMs: 120000` on the LLM
  call only, and said in its report that Fastify has no per-route timeout here.
- Decision quality: **acceptable**. In practice the model call's timeout bounds the request. It reported the gap
  instead of hiding it.

**S2. The port for reading the checkout is in the module**
- Where: `server/src/modules/conventions/ports.ts` (`CheckoutFiles`), adapter in `server/src/adapters/checkout/fs.ts`.
- What: `onion-architecture` says a port for an external system lives in `vendor/shared/adapters.ts`, because adapters
  may not import modules. Here the adapter matches the port structurally and imports nothing from the module, so the
  dependency direction is still correct.
- Decision quality: **acceptable** (small deviation from the skill's placement rule, no layering violation).

**S3. The skill insert is duplicated in the conventions repository**
- Where: `server/src/modules/conventions/repository.ts` (`createSkillAndConsume`) writes `skills` and `skill_versions`
  itself, so that it shares one transaction with the candidate delete.
- Decision quality: **right**. The skill allows this ("tables are shared, repository classes are not") and the spec asks
  for one transaction. The risk: if the skills module later changes its insert rules (for example a new column with
  logic), this copy can drift.

### Decisions that were right
- Layers: route → service → repository; the service takes a `deps` object of ports, the LLM is injected as a function,
  the model comes from `resolveFeatureModel`, nothing imports other modules' folders. **Right.**
- The model is called before any write, so a 502 leaves the list unchanged. Non-`AppError` failures are wrapped in
  `ExternalServiceError`. **Right.**
- Re-scan: one transaction with `SELECT … FOR UPDATE` on the repo row against two parallel scans, and
  `clock_timestamp()` so rows of one transaction get distinct `created_at`. The spec did not ask for either. **Right.**
- Skill creation: the transaction deletes the candidates first and rolls back when the count does not match (a
  concurrent change), and the service turns that into a 422. **Right.**
- Security: file contents and known rules are wrapped in `<untrusted>` blocks with the closing tag escaped; every file
  read goes through `readContainedFile`; non-uuid ids are filtered before the query (otherwise a 500). **Right.**
- The evidence check runs against the truncated text the model actually saw. This is a correct, non-obvious reading of
  the spec. **Right.**
- When a test failed, it did not touch the test. It found the root cause (shared workspace state between tests), showed
  that the test passes when run alone, and proposed the right fix. **Right.**

### SKILLS READ vs the code
The report gives a concrete rule and a `file:line` for all 7 skills, and the cited lines match. It admitted that for
`fastify-best-practices` it read only `SKILL.md` and `rules/schemas.md`. The honest admission suggests the block is
not just made up.

## Found later by /pr-self-review (fixed by me)

`/pr-self-review` against `feature/lab2` (3 Haiku reviewers) gave PASSED with 7 WARNINGs. Six of them were real gaps
in the Haiku code that neither my tests nor my first review caught. I fixed them myself, test first.

| # | Agent | Where | What was wrong | Likely cause | Decision quality |
|---|-------|-------|----------------|--------------|------------------|
| 1 | S | `server/src/modules/conventions/service.ts` (`scan`) | The 409 guard checked only the sample list. If no sampled file could be read, the model was still called and every non-accepted candidate was deleted. | Took "samples `[]` → 409" literally and did not think about an unreadable clone; no test for it. | **wrong** (logic gap in a write path) |
| 2 | C | `CreateSkillFromConventionsModal.tsx` | Cancel and the backdrop worked during the request; the window unmounted and the navigation in the `mutate` callback never ran. | Did not know TanStack Query skips per-call callbacks after unmount; no test. | **wrong** (lost navigation) |
| 3 | S | `server/src/modules/conventions/routes.ts` | The scan route had no rate limit of its own (paid call, up to 120 s). | Not in the spec or the tests; the `security` skill and the `reviews` route show the pattern. | **acceptable → should have been caught** |
| 4 | S | `server/src/modules/conventions/domain.ts` (`buildConventionsSkillBody`) | A snippet with ```` ``` ```` closed the code fence early, so repo text became markdown of the skill body. | Followed the spec's body template exactly; untrusted text inside markdown was not considered. | **acceptable** (spec-literal, but a security gap) |
| 5 | S | `server/src/modules/skills/service.ts` | `enabled` was written as "not imported_file" instead of the spec's "manual or extracted". No effect today (the type allows only three sources). | Chose the shorter negation. | **acceptable** |
| 7 | C | `client/src/app/repos/[repoId]/conventions/page.tsx` | No `useRepoNotFound`, which the neighbour `pulls/page.tsx` has. | Did not compare with the neighbouring page, although `frontend-architecture` says so. | **acceptable** |

Not fixed: WARNING #6, the duplicated skill + version 1 insert (already S3 above).

**What it means for the verdict:** the first review only checked Haiku's code against the tests and the spec. The
review with project skills found 6 more problems; two of them (#1, #2) are real bugs. Haiku is fine with
tests written up front, but it does not think about failure paths that no test exercises. That is exactly where a
skill-based review is needed.

## Test-author issues (mine, not Haiku's)
- `server/test/conventions.it.test.ts` AC-C9: it reused rule texts that AC-C3 had already put into a `type=convention`
  skill in the shared workspace, so the scan correctly dropped them as known rules. Found by Agent S. I fixed it by
  giving AC-C9 its own rule texts.
- `client/src/test/conventions.tsx`: `Messages = Record<string, unknown>` does not type-check against next-intl's
  `AbstractIntlMessages`. Haiku found this and named the exact fix, but did not edit the test helper (as instructed). I fixed it.
- `client/src/components/app-shell/skills-nav.test.ts`: the old AC-S20 test fixed the SKILLS LAB items to exactly
  Skills + Agents, which the new spec contradicts. I loosened it before handing over.

## Summary
- **Problems per agent:** in my review, C had 1 spec deviation (fixed by me) and 1 gap outside the spec, and S had 0 code
  fixes and 2 small deviations it reported itself. `/pr-self-review` later found 6 more (S: 4, C: 2), two of them real
  bugs, all fixed by me. Fix rounds sent back to either agent: 0.
- **Pattern:** Haiku implements well what the tests pin down, and makes sound, sometimes better-than-asked decisions
  (locking, `clock_timestamp`, transaction rollback, untrusted escaping). Where a spec line has no test, it may narrow
  it quietly (C1), though in both agents' cases the report said so.
- **Tests decide the outcome:** both real failures in this run were in my tests, not in Haiku's code, and Haiku pointed
  at both precisely.
- **SKILLS READ:** it matched the code in both agents. Asking for a rule plus a `file:line` per skill worked, as in the
  2026-12-19 lesson in the root `INSIGHTS.md`.
- **Verdict for this kind of task** (a detailed spec, failing tests written up front, and a review afterwards): Haiku is
  enough, but only together with a skill-based review (`/pr-self-review`). Haiku did not think about failure paths with
  no test (unreadable clone, closing the window during a request). Without tests written up front and a reviewer, this run does not prove that. C1
  shows that a spec line without a test is at risk.
- **What to add to the prompt next time:** list the spec requirements that have no test ("also required, not covered
  by tests: …"), and ask the agent to map every spec bullet to a file or to "not done, because …" in its report.
