# Placement examples

Contents: [Constants](#constants) · [Helpers, utils, lib](#helpers-utils-lib) · [Hooks](#hooks) ·
[Types](#types) · [Promoting code](#promoting-code) · [index.ts](#indexts) · [Enforcing imports](#enforcing-imports)

## Constants

| Kind | Where |
|------|-------|
| Used in one file, short | Top of that file, outside the component |
| Used by several files of a component, or a long map | `constants.ts` in the component folder |
| Used by several features | Shared file named after the topic: `lib/severity.ts` |
| Environment value | One config module that reads `process.env` and gives a default |
| Text the user reads | The translation files, if the project has i18n |
| Colors, spacing | Design tokens / CSS variables in new UI; when only moving code, keep the value |

```ts
// Bad: src/constants.ts - unrelated values, everyone imports it, nobody dares to delete
export const LOW_CONFIDENCE = 0.65;
export const PAGE_SIZE = 20;
export const GITHUB_HOST = "https://github.com";

// Good: FindingsPanel/constants.ts - next to the only component that uses it
/** Confidence below this is hidden when "hide low confidence" is on. */
export const LOW_CONFIDENCE_THRESHOLD = 0.65;
```

Do not extract the obvious: `const ZERO = 0` or a label used once adds a jump and no meaning.

## Helpers, utils, lib

- **Helper** - knows the domain: `visibleFindings(findings, hideLow)`. Lives with its feature.
- **Util** - knows nothing about the project: `clamp(n, min, max)`. Before writing one, check the
  platform (`Intl`, `URLSearchParams`, `Array` methods) and installed packages.
- **lib** - wrappers and setup for a technology: API client, query client, date library.

If the project already uses one of these folder names for everything, follow it. The distinction
that matters is whether the code has domain knowledge, because that decides how far it can travel.

```ts
// Bad: utils.ts - formatUsd, isAdmin, debounce, buildPrUrl …
// Good: format-cost.ts, permissions.ts, debounce.ts, github-urls.ts
```

## Hooks

- Used by one component → same folder (`useDraft.ts`), or in its file while it is short.
- Used across features → the shared hooks folder.
- Server-data hooks → where the project keeps its data layer. Keep the key, the fetcher and the
  invalidation together, so a change to one is seen next to the others.
- Name a hook after its purpose (`useUnreadCount`), not its mechanism (`useMount`).

## Types

- Props and local types → same file.
- Shared by a component folder → `types.ts` there.
- API data → inferred from or imported from the contract. A handwritten copy drifts silently.
- View models (data reshaped for display) → next to the function that builds them.

## Promoting code

A second feature needs `relativeTime`, which lives in `pulls/helpers.ts`:

```ts
// Bad: reaching into another route; deleting or changing pulls now breaks agents
import { relativeTime } from "@/app/repos/[repoId]/pulls/helpers";

// Good: moved to the shared layer with its test; pulls imports it from here too
import { relativeTime } from "@/lib/relative-time";
```

Ask: *if one feature's requirement changes, should the other change too?*
Yes → promote. No → they are two functions that look alike today; keep a copy in each.

Promote only what is shared. If one function out of five is needed, the other four stay.

## index.ts

```ts
// Good: FindingCard/index.ts
export { FindingCard } from "./FindingCard";

// Bad: hides what is public, name clashes are silent
export * from "./FindingCard";

// Bad: components/index.ts - one import drags in every component
export { AppShell } from "./app-shell";
export { DiffViewer } from "./diff-viewer";
```

A published library needs an entry file; application code mostly does not.

## Enforcing imports

When the team wants the import direction checked and not just agreed:
ESLint `import/no-restricted-paths` (zones of `target` and `from`), `import/no-cycle`, or
dependency-cruiser. Suggest it; do not add tooling unless asked.
