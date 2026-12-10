# Client data flow

`component → hook (src/lib/hooks/*) → api (src/lib/api.ts) → Fastify`.
TanStack Query owns server state; there is no separate global store for API data.

## Query keys (source: `src/lib/hooks/core.ts`, `reviews.ts`)

| Key | Endpoint | Refresh |
|-----|----------|---------|
| `["repos"]` | `GET /repos` | invalidated by add/refresh/delete repo |
| `["pulls", repoId]` | `GET /repos/:id/pulls` (also syncs from GitHub server-side) | `refetchInterval: 60s` |
| `["pull", prId]` | `GET /pulls/:id` (refreshes files/commits server-side) | on mount |
| `["reviews", prId]` | `GET /pulls/:id/reviews` (reviews + findings) | invalidated by run start, finding action, review delete; refetched on run done |
| `["pr-active-runs", prId]` | `GET /pulls/:id/runs/active` | polls every 4 s **while non-empty** |
| `["pr-runs", prId]` | `GET /pulls/:id/runs` (history incl. failures) | polls every 4 s while any is `running` |
| `["pr-comments", prId]` | `GET /pulls/:id/comments` (live GitHub proxy) | invalidated by create comment |

When adding a mutation, invalidate exactly the keys whose server data it changes.

## Running a review (PR detail page)
1. `RunReviewDropdown` → `useRunReview().mutate({prId, agentId | all})` →
   `POST /pulls/:id/review` → `{ runs: [{run_id}] }` (returns before the LLM finishes).
2. `onRunsStarted` invalidates `["pr-active-runs", prId]` → active runs appear.
3. `FindingsTab` renders `RunStatus runIds={liveRunIds}` → `useRunEvents(runIds)` opens one
   `EventSource` per run on `/runs/:id/events`. The server replays its buffer first, so a
   reload mid-run still shows the full log. Events feed `LiveLogStream` (`@devdigest/ui`);
   `kind === "error"` also raises a toast.
4. When every stream closes, `running` flips to `false` → `RunStatus` calls `onDone` →
   page `onRunDone`: invalidate `pr-active-runs` + `pr-runs`, `refetchReviews()`.
5. `FindingsPanel` sorts by severity (optionally hides low confidence) → `FindingCard`
   (file:line deep-link to GitHub at `head_sha`, markdown rationale/suggestion,
   accept/dismiss via `useFindingAction` → invalidates `["reviews", prId]`).

## Trace drawer
URL param `?trace=<runId>` opens `RunTraceDrawer`: the persisted `RunTrace`
(`GET /runs/:id/trace`) for finished runs, or a live `useRunEvents([runId])` stream while running.

## Errors
`apiFetch` throws `ApiError` (status + message); a network failure becomes a
"Cannot reach the DevDigest engine" `ApiError`. Pages render `ErrorState` with retry.
