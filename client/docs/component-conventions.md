# Component conventions

## Placement
- Route-specific UI → `src/app/<route>/_components/<Name>/` (colocated with `page.tsx`).
  Children of a component nest the same way: `_components/<Parent>/_components/<Child>/`.
- Shared across routes → `src/components/<kebab-name>/`.
- Primitives (buttons, skeletons, error states, `LiveLogStream`, icons) → already in
  `@devdigest/ui` (`src/vendor/ui`) — check there first.

## Folder shape
```
_components/FindingCard/
  FindingCard.tsx        # the component (named export)
  index.ts               # export { FindingCard, FindingCard as default } from "./FindingCard";
  constants.ts           # static maps/labels/sizes
  helpers.ts             # pure functions (easy to unit-test)
  styles.ts              # export const s = { wrap: {...} as CSSProperties, ... }
  FindingCard.test.tsx   # vitest + @testing-library, fetch mocked
```
Only create the files you need, but keep these names.

## Pages
`page.tsx` stays thin: read params/search params, call hooks, choose loading /
error / content states (`Skeleton`, `ErrorState`), compose `_components`. Tab and
drawer state lives in the URL (`?tab=`, `?trace=`) via `router.replace`.

## Styling
Inline style objects from `styles.ts` using CSS variables (`var(--border)`,
`var(--bg-elevated)`, …) defined in `src/app/globals.css` / `@devdigest/ui` styles.
Functions are fine for state-dependent styles (e.g. `s.title(muted, dismissed)`).

## Strings (next-intl)
`const t = useTranslations("prReview")` → keys in `messages/en/prReview.json`.
Add new keys to the area file that matches the feature; don't inline English text.

## Tests
Co-located `*.test.tsx`, run under jsdom (global setup: `src/test/setup.ts` — jest-dom
matchers + DOM polyfills). Mock `fetch`/hooks per test; tests never hit the API.
Real browser journeys belong to `e2e/specs/*.flow.json`, not here.
