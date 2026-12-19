# DevDigest profile (`client/`)

The project docs hold the conventions and win over this skill. They are not repeated here, so
open the one you need:

| Before | Read |
|--------|------|
| Creating or moving a component, page, constant, helper, style or text | `client/docs/component-conventions.md` |
| Adding or changing a query, mutation, polling or SSE | `client/docs/data-flow.md` |
| Anything else in `client/` | `client/AGENTS.md` |

This file adds only what those docs do not say. Paths below are relative to `client/src/`.

## Additions to the project docs

- Logic or constants shared by several routes go to `lib/<topic>.ts`, kebab-case.
- Constants and rules of a whole page sit next to its `page.tsx`, as in `app/repos/[repoId]/pulls/`.
- The route folder plays the role of a feature. Do not introduce `features/`, `utils/` or `services/`.
- Query hooks stay in `lib/hooks/*`, not next to the feature, although several sources suggest
  colocation: cross-page invalidation is easier to follow in one place.
- Import only **types** from `@devdigest/shared`. A runtime value breaks the Next build
  (the reason is in `lib/feature-models.ts`).
- A rule that the server must enforce goes to `server/` (see `onion-architecture`).

## When other skills disagree

Other skills are written for other stacks. In `client/` this column wins:

| Other skill says | Here |
|------------------|------|
| `react-best-practices`: Tailwind only, no `style={}` objects | Typed `CSSProperties` in `styles.ts` with CSS variables |
| `react-best-practices`: 200 lines per component at most | A prompt to look for a second responsibility, not a reason to split on its own |
| `react-best-practices`: `useApiQuery`, an Axios instance | Hooks in `lib/hooks/*` over `lib/api.ts`; neither of those exists here |
| `next-best-practices`: Server Actions, Route Handlers, fetching in Server Components | None of them: they assume that Next.js is the backend, and here Fastify is |
| `zod`: `schemas/index.ts` with `export *` | Explicit named exports; contracts come from `@devdigest/shared` |

On other topics (hooks, keys, accessibility, file conventions) follow those skills.

## Good examples to follow

- `app/agents/page.tsx`, `app/settings/[section]/page.tsx` - pages that only render a view;
  the view carries `"use client"`.
- `app/repos/[repoId]/pulls/[number]/_components/FindingsPanel/` - threshold and order in
  `constants.ts`, filtering and counting in `helpers.ts`, tested in `helpers.test.ts`.
- `lib/github-urls.ts`, `lib/model-label.ts` - shared logic under a topic name.
- `components/diff-viewer/index.ts` - explicit public surface.
- `lib/providers.tsx` with `app/layout.tsx` - client provider stack, server layout.

## Existing code not to copy

Leave these alone unless the task is about them; mention them if they matter.

- `components/findings-modal/FindingsModal.tsx` imports `SEVERITY_ORDER` from a route's
  `_components/FindingsPanel/constants`: shared code depends on a route.
- `app/repos/[repoId]/pulls/page.tsx` filters, sorts and counts PRs in the page body; new rules of
  this kind go to the `helpers.ts` next to it.
- `export *` in `lib/hooks/index.ts` and in some `components/*/index.ts`. In new code use explicit
  exports. Import hooks from the area file, e.g. `@/lib/hooks/reviews`.
- Long relative imports (`../../../../../lib/…`). In new code use the `@/` alias across folders
  and relative paths inside a component folder.
