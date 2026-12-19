# client — INSIGHTS

Lessons that cost real time to learn in `client` and are not obvious from the code.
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
_None yet._

## What Doesn't Work
<!-- Dead ends and antipatterns. Most often skipped, most valuable. -->
_None yet._

## Codebase Patterns
<!-- Conventions and architecture constraints you only find by breaking them. -->
### 2026-12-15 — `@devdigest/ui` `Modal` has no Esc and no portal: clicks inside it bubble to the parent
**Evidence:** `client/src/vendor/ui/kit/Modal.tsx:4` (`Modal`): a plain `position: fixed` div, with no `createPortal` and no key handler. Esc was added in `client/src/components/findings-modal/FindingsModal.tsx:32`. The cell guard is in `client/src/app/repos/[repoId]/pulls/_components/PRRow/PRRow.tsx:62` (`stopPropagation`), and the row navigates at `:30` (`router.push`).
**Lesson:** a `Modal` rendered inside a clickable element (e.g. a PR list row) passes every click on its backdrop, close button and body up to that element's `onClick`, so the row navigates away. Esc does nothing unless you add a handler.
**Do:** wrap the modal and its trigger in an element that calls `e.stopPropagation()`. Add a `document` `keydown` listener for `Escape` in the wrapping component, as `FindingsModal` does. Don't edit the vendored `Modal`.

## Tool & Library Notes
<!-- Dependency quirks; always include the version. -->
### 2026-12-15 — React 19: `borderColor` / `borderWidth` are shorthands too, so don't mix them with `borderLeft*`
**Evidence:** `client/src/app/repos/[repoId]/pulls/[number]/_components/FindingCard/styles.ts:10` (`s.card`). React warned at runtime: "Updating a style property during rerender (borderColor) when a conflicting property is set (borderLeftColor)". It fired when `focused` toggled, even though the old comment said the style was "all-longhand".
**Lesson:** it is not just `border` versus `borderLeft`. `borderColor` and `borderWidth` are four-side shorthands, and so are `padding`, `margin` and `borderRadius`. Changing one of them while a per-side property is also set triggers the warning and can mis-style the element.
**Do:** in `styles.ts` objects that need one side to differ, write all four sides explicitly (`borderTopColor`, `borderRightColor`, …) and never use the shorthand.

### 2026-12-18 — TanStack Query 5.108: `refetch()` ignores `enabled: false` and requests `/pulls/null`
**Evidence:** `client/src/lib/hooks/core.ts:118` (`usePullDetail`, `enabled: prId != null`) · `client/src/app/repos/[repoId]/pulls/[number]/page.tsx:61` (`retry`) · a Retry click after a failed `GET /repos/:id/pulls` sent `GET /pulls/null`
**Lesson:** `enabled` only stops automatic fetching; a manual `refetch()` still runs `queryFn` with the missing id. In a chain of dependent queries the second one also reports `isError: false` when the first one failed, so the real error is hidden.
**Do:** when query B depends on an id from query A, take `error` and `refetch` from A while the id is missing, as `retry` in the PR detail page does.

## Recurring Errors & Fixes
<!-- Error message → root cause → exact fix. -->
_None yet._

## Session Notes
<!-- One dated 2–4 line summary per wrap-up. -->
_None yet._

## Open Questions
<!-- - [ ] YYYY-MM-DD — question (evidence: ...) -->
_None yet._
