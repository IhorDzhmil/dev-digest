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

### 2026-12-20 — jsdom tests do not see layout: look at new input components in a real browser
**Evidence:** `client/src/app/skills/_components/SkillForm/_components/BodyEditor/BodyEditor.tsx:33` (`BodyEditor`), `client/src/app/skills/_components/ImportSkillModal/ImportSkillModal.tsx:59` (`onClick`) · all 180 tests passed with both bugs present
**Lesson:** two bugs were visible only in Chrome. Clearing `e.target.value` in the `onChange` of a file input makes it show "No file chosen" after a successful choice. A `wrap="off"` textarea over a coloured copy scrolled sideways and hid the line numbers.
**Do:** to allow choosing the same file again, clear the value in `onClick`, not in `onChange`. For a textarea over a highlighted copy, give both layers the same font, padding, `white-space: pre-wrap` and `overflow-wrap`, and check in a browser that their `scrollHeight` is equal.

### 2026-12-21 — Neutral `Badge` disappears on a card with a `--bg-hover` background
**Evidence:** `client/src/vendor/ui/primitives/Badge.tsx:8` (`Badge`, default `bg = "var(--bg-hover)"`). Before this fix, the active card in `SkillCard/styles.ts` and `AgentCard/styles.ts` (`s.card`) also used `--bg-hover`. Both are `#242424` in the dark theme, so the `custom` type badge was invisible.
**Lesson:** a `Badge` without `bg`, or with `bg: var(--bg-hover)`, has the same color as any surface painted `--bg-hover`. This includes hover and selected states, so the pill shape is lost.
**Do:** don't use `--bg-hover` as a container background where neutral badges are shown. Selected cards now use `--accent-bg` with an `--accent` border. Put new selected or hover surfaces on a token other than `--bg-hover`.

### 2026-12-21 — Testing Library `findByRole` resolves on the first render: gate query-dependent buttons on load
**Evidence:** `client/src/app/repos/[repoId]/conventions/_components/ConventionsView/ConventionsView.tsx` (`Create skill` rendered only when `list.isSuccess`) · `ConventionsView.test.tsx` AC-C3: `await findByRole(...)` then `toBeEnabled()` / `toBeDisabled()`
**Lesson:** `findByRole` returns the button as soon as it is in the DOM. A button whose enabled state depends on fetched data is checked before the data arrives, so the test sees the empty-data state.
**Do:** render such a button only after its query has succeeded (or make its state stable from the first render), so the first match already has the real state.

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

### 2026-12-20 — Next 15.5 dev: a page without `"use client"` that imports `@devdigest/ui` returns 500
**Evidence:** `client/src/app/skills/page.tsx:2` (`"use client"`) · `next dev` → "Super expression must either be null or a function" from `recharts/es6/component/TooltipBoundingBox.js`
**Lesson:** the `@devdigest/ui` barrel also loads the charts, and recharts class components fail in the server (RSC) bundle. `pnpm build` and the tests pass, because the production build drops the unused charts, so only `next dev` shows the error.
**Do:** start every page or layout that imports from `@devdigest/ui` with `"use client"`, and open new routes in `next dev`, not only in a production build.

### 2026-12-21 — next-intl 3.26 test messages typed `Record<string, unknown>`: vitest passes, `pnpm typecheck` fails
**Evidence:** `client/src/test/conventions.tsx:44` (`type Messages = AbstractIntlMessages`) · with `Record<string, unknown>`: `pnpm test` green, `pnpm typecheck` → TS2322 "Type 'unknown' is not assignable to type 'string | AbstractIntlMessages'" on `NextIntlClientProvider messages`
**Lesson:** vitest does not type-check, so a wrongly typed messages object in a test helper only shows up in `pnpm typecheck`. `messages` needs `AbstractIntlMessages` (string leaves), and a union with `Record<string, unknown>` never narrows to it.
**Do:** type helper parameters that end up in `NextIntlClientProvider messages` as `AbstractIntlMessages` (from `next-intl`), and run `pnpm typecheck` after writing tests, not only `pnpm test`.

### 2026-12-21 — TanStack Query 5: `mutate(vars, { onSuccess })` is skipped once the component unmounts
**Evidence:** `client/node_modules/@tanstack/query-core/build/modern/mutationObserver.js:158` (`if (mutateOptions && this.hasListeners())`) · `client/src/app/repos/[repoId]/conventions/_components/CreateSkillFromConventionsModal/CreateSkillFromConventionsModal.tsx` (`onClose` not passed to `Modal` while `create.isPending`)
**Lesson:** Callbacks passed to `mutate()` run only while the observer is mounted; hook-level `useMutation({ onSuccess })` still runs. A modal that can be closed during the request loses its navigation or toast, while the server change still happens.
**Do:** In a window whose `mutate` callback navigates or closes it, disable Cancel and the backdrop while `isPending`, or move that side effect into the hook's own `onSuccess`.

## Recurring Errors & Fixes
<!-- Error message → root cause → exact fix. -->
_None yet._

## Session Notes
<!-- One dated 2–4 line summary per wrap-up. -->
_None yet._

## Open Questions
<!-- - [ ] YYYY-MM-DD — question (evidence: ...) -->
_None yet._
