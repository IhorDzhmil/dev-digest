# repo-intel — codebase indexer (inside server)

## Scope
Indexes a cloned repo once (then incrementally) into symbols, references, an import
graph, PageRank file rank and a cached repo map. During a review it is **read-only**.
Also read `server/AGENTS.md` — server conventions apply here.

## Commands (from `server/`)
```sh
pnpm exec vitest run src/modules/repo-intel     # module tests
pnpm typecheck
```
Manual triggers: `GET /repos/:id/index-state` · `POST /repos/:id/resync`.

## Map
- `types.ts` — the `RepoIntel` facade contract + degraded contract (read its header)
- `service.ts` — `RepoIntelService` facade (`container.repoIntel`) + job handler registration
- `pipeline/full.ts` · `incremental.ts` · `walk.ts` · `rank.ts` · `repo-map.ts`
- `ports.ts` — what the service and pipelines need (repository, parser, graph, tokenizer); wired in `container.ts`
- `repository.ts` — Drizzle access; tables in `src/db/schema/repo-intel.ts`
  (`repo_index_state`, `file_edges`, `file_facts`, `file_rank`, `repo_map_cache`)
  and `src/db/schema/context.ts` (`symbols`, `references`)
- `constants.ts` — job kinds, supported extensions, budgets, `INDEXER_VERSION`
- Adapters used: `src/adapters/{astgrep,depgraph,tokenizer,codeindex}`

## Conventions (non-default)
- Consumers call **only** the facade (`container.repoIntel.*`) — never pipeline/adapters.
- **Degraded contract:** array methods return `[]`, object methods return `degraded: true`
  (+ `reason`); the facade never throws for "not indexed / flag off / no clone".
- Indexing runs only as jobs (`repo-intel-index` / `-refresh` / `-resync`) on `JobRunner`;
  HTTP handlers enqueue, never index inline.
- Index rows are written only by `replaceIndex` / `patchIndex`, one transaction each. Do slow work
  (parsing, graph) before the call, so a review never reads a half-written index.
- Changing extraction or the symbol schema → bump `INDEXER_VERSION` (forces full reindex).

## Gotchas
- Two switches: global `REPO_INTEL_ENABLED` (config) and per-agent `agent.repoIntel`
  (checked in `src/modules/reviews/run-executor.ts`, not here).
- `getRepoMap` only hits the cache for `lastIndexedSha` + `DEFAULT_REPO_MAP_TOKEN_BUDGET`
  (1500); any other budget or an unindexed repo degrades to empty.
- Full index has a soft budget (`INDEX_SOFT_BUDGET_MS` ≈ 110 s) under JobRunner's 120 s
  hard timeout → finishes `partial` and skips the rank/map stage.
- Only JS/TS extensions are parsed (`SUPPORTED_EXT`); other languages index nothing.
- Clones are shallow → git "hotness" is 0; rank is PageRank only.

## Read when
- `docs/facade-contract.md` — calling or changing any `repoIntel.*` method.
- `docs/indexing-jobs.md` — touching clone→index flow, incremental logic, budgets.
- `README.md` — pipeline diagram and the facade list.
- `INSIGHTS.md` — before non-trivial work. `specs/` — planned features (blast, phantom, conventions).

## Don't
- Read clone files without `src/platform/contained-read.ts` (path containment).
- Make a facade method throw on missing data, or index on the review hot path.
