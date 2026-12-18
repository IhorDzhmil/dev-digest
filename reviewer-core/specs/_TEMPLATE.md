# Spec: <feature name>

> Copy this file to `specs/<NNN>-<slug>.md` and add a row to `specs/README.md`.

**Status:** draft | approved | in-progress | done

> When the work is finished: set Status → done (here and in `specs/README.md`) and mark each acceptance criterion covered by a passing test with ✅.

## Goal
One or two sentences: what the user can do after this ships.

## Context / Why
The problem, what prompted it, links to issues / roadmap row.

## Scope
- In:
- Out (non-goals):

## Contracts
Zod schemas (`@devdigest/shared`), routes (method + path + body/response),
component props, DB tables/columns, job kinds — whatever this part exposes.

## Design notes
Key decisions and the files/modules touched. Reuse before adding.

## Acceptance criteria
<!-- Legend: `- [ ]` = not done yet · `- ✅` = done, covered by a passing test.
     Use ✅, not `[x]` — in raw markdown `[x]` reads like a failed check. -->
- [ ] …
- [ ] …

## Test plan
Unit / integration (`*.it.test.ts`) / e2e flow — what proves each criterion.

## Open questions
- …
