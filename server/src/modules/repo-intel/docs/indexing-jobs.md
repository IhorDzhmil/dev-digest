# Indexing jobs

Indexing never runs on a request or review path — only as `JobRunner` jobs
(`src/platform/jobs.ts`: p-queue with concurrency limit, `jobs` table mirror,
timeout + retry/backoff).

## Job kinds (`constants.ts`)

| Kind | Enqueued by | Handler → |
|------|-------------|-----------|
| `clone` (repos module) | `POST /repos` (`RepoService.add`), `POST /repos/:id/refresh` | `git clone` with the stored PAT, then enqueues `repo-intel-index` |
| `repo-intel-index` | clone job on success | `indexRepo` → `runFullIndex` |
| `repo-intel-refresh` | `POST /repos/:id/refresh` (alongside a new clone job) | `refreshIndex` → `runIncremental` |
| `repo-intel-resync` | `POST /repos/:id/resync` (manual "re-analyze") | `git.sync` to `origin/<default>` → `runIncremental` |

Handlers are registered once at plugin load: `RepoService.registerCloneJobHandler()`
(repos/routes.ts) and `RepoIntelService.registerIndexJobHandlers()` (repo-intel/routes.ts).
If the index handler is missing, the clone still succeeds (enqueue failure is swallowed).

## Full index (`pipeline/full.ts`)
1. walk + filter (`walk.ts`: `SUPPORTED_EXT`, `EXCLUDED_DIRS`, cap 5000 files; **`.gitignore` is NOT honored yet**)
2. parse with ast-grep (parallel, per-file watchdog) → symbols + references
3. graph (dependency-cruiser) → PageRank (`rank.ts`)
4. `replaceIndex`: symbols, references, edges, `decl_file`, rank and `file_facts` in one
   transaction (idempotent), then repo map render (`repo-map.ts`)
5. upsert `repo_index_state` (`full` on a clean pass)

Budget: JobRunner hard timeout 120 s; the pipeline watches `INDEX_SOFT_BUDGET_MS`
(110 s) and stops early with status `partial`, **skipping step 3 and the map**: only symbols and
references are replaced, the previous graph, rank and facts stay.

## Incremental (`pipeline/incremental.ts`)
1. No state or `indexerVersion` mismatch → full index.
2. HEAD == `lastIndexedSha` → touch `updated_at`, exit.
3. `git diff --name-only` ∩ supported exts: 0 files → bump sha; too many → full index;
   else reparse the slice and rebuild graph/rank, write both with `patchIndex` (one transaction),
   then re-render the repo map.
4. Graph build fails → `partial`, the previous graph and rank stay. A database error fails the job:
   the old index and sha stay, and JobRunner retries.

Both writes lock the `repos` row, so parallel jobs for one repo write one after the other.

Ordering between `clone` and `refresh` jobs isn't guaranteed; it is safe because
incremental is a no-op when HEAD hasn't moved.

## Debugging
- `GET /repos/:id/index-state` → status, `filesIndexed/Skipped`, `lastIndexedSha`, `degradedReason`.
- `jobs` table → attempts, last error per job.
- An unindexed repo makes reviews silently diff-only (see facade-contract.md).
