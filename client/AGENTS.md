# client/ — `@devdigest/web` (Next.js 15 studio)

## Scope
The UI: repos, PR list/detail, run reviews, read findings, agents, settings.
Talks only to the Fastify API (`NEXT_PUBLIC_API_BASE`, default `:3001`). Package manager: **pnpm**.

## Commands
```sh
pnpm dev          # :3000 (needs the API on :3001 for real data)
pnpm typecheck
pnpm test         # vitest + jsdom, fetch mocked — no API needed
```

## Map
- `src/app/**/page.tsx` — routes (thin); feature UI in colocated `_components/<Name>/`
- `src/app/repos/[repoId]/pulls/[number]/` — PR detail: findings, runs, trace drawer, diff
- `src/lib/api.ts` — the only `fetch` wrapper (`apiFetch`, `ApiError`, `API_BASE`)
- `src/lib/hooks/*` — every TanStack Query hook (`core`, `reviews`, `agents`, `trace`, `repo-intel`)
- `src/components/` — cross-page pieces (app-shell, diff-viewer, page-shell, …)
- `src/vendor/ui` (`@devdigest/ui`) — UI primitives incl. `LiveLogStream`; `src/vendor/shared` — Zod contracts
- `messages/en/*.json` — next-intl strings, one file per area

## Conventions (non-default)
- Component folder: `_components/<Name>/{<Name>.tsx, index.ts, constants.ts, helpers.ts, styles.ts, <Name>.test.tsx}`
  — styles are typed `CSSProperties` objects in `styles.ts`, not CSS modules/Tailwind.
- No `fetch` in components — add/extend a hook in `src/lib/hooks/*` that calls `api`.
- After a mutation, invalidate the exact query keys it affects (see `docs/data-flow.md`).
- User-facing text via `useTranslations("<area>")` + `messages/en/<area>.json`.
- Use `@devdigest/ui` primitives before writing new ones.

## Gotchas
- Live runs are **server-sourced** (`usePrActiveRuns`, polls every 4 s while non-empty),
  not local state — that is what makes them survive reload/navigation.
- Run completion is detected when a run id leaves `pr-active-runs` (`useRefreshOnRunFinish`, page
  level); it invalidates `pr-runs` and `reviews`. SSE close only re-checks the active list sooner.
- `client/src/vendor/shared` has already diverged from `server/src/vendor/shared` — when a
  contract changes, update both copies.
- Runtime agent errors arrive as SSE `error` events (toast in `useRunEvents`), not as query errors.

## Read when
- `docs/data-flow.md` — adding/changing hooks, query keys, polling, SSE.
- `docs/component-conventions.md` — creating a component or page.
- `README.md` — UI route map ↔ API endpoints.
- `INSIGHTS.md` — before non-trivial work here. `specs/` — planned UI features.

## Don't
- Import from `server/` or `reviewer-core/` — only via the vendored `@devdigest/shared`.
- Hard-code user-facing strings or the API URL.
