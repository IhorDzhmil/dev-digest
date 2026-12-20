# Prompt assembly

Source: `src/prompt.ts` (`assemblePrompt`, `wrapUntrusted`, `INJECTION_GUARD`).
Output: `messages` (one `system` + one `user`) and a `PromptAssembly` record that the
server stores in the run trace.

## System message
`<agent.systemPrompt>` + blank line + `INJECTION_GUARD`. The guard is appended on
**every** path (studio and CI), so it is the single place to harden injection resistance.

## User message — section order
Sections are joined with blank lines; any empty/undefined slot is **omitted**.

| # | Section | Slot | Trusted? | Fed by (starter) |
|---|---------|------|----------|------------------|
| 1 | task line (no heading) | `task` | trusted | server `taskLine(pull)` + rank note |
| 2 | `## PR description` | `prDescription` | **untrusted**, truncated to 4000 chars | `pull.body` |
| 3 | `## Skills / rules` | `skills[]` | trusted | the agent's linked and enabled skills, each formatted with `formatSkill` |
| 4 | `## Relevant memory` | `memory[]` | trusted, bulleted | — (M7) |
| 5 | `## Repo skeleton` | `repoMap` | **untrusted** | repo-intel `getRepoMap` |
| 6 | `## Project context` | `specs[]` | **untrusted**, each wrapped `spec-<i>` | — (M5) |
| 7 | `## Callers of changed symbols` | `callers` | **untrusted** | repo-intel `getCallerSignatures` |
| 8 | `## Diff to review` | `diff` | **untrusted**, always present | the (sliced) diff |

Context comes before the diff on purpose: the model reads structure first, then the change.
In map-reduce each chunk gets the same sections with only its file's slice in `diff`.

## Untrusted fencing
`wrapUntrusted(label, content)` → `<untrusted source="label">…</untrusted>` and escapes
any `</untrusted>` inside the content so it can't close the fence early.

## Changing the prompt — checklist
- New slot → add to `PromptParts`, `ReviewInput` (`src/review/run.ts`) and `PromptAssembly`
  (contract in `server/src/vendor/shared`), keep "empty → omitted".
- Anything sourced from the PR, repo, or users is untrusted → wrap it.
- Do not add keyword/regex filters for injection phrases; extend `INJECTION_GUARD` instead.
- Update prompt-assembly tests (`test/`) — they assert presence/absence of sections.
