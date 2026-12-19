# Onion Architecture: known debt

Places in `server/` that do not follow the
[onion-architecture skill](../../.claude/skills/onion-architecture/SKILL.md). Tick an item when it
is fixed. Do not copy these patterns into new code.

**Snapshot of 2026-12-18**, skill version 1.1.0. Import problems were found with
`dependency-cruiser` (49 imports, grouped below by file). Missing transactions were found by reading
every place with several writes in a row. This is not a full review: workspace scoping of queries
and business rules placed in the wrong layer were not checked systematically. Line numbers will
drift; search for the symbol.

## 1. Writes that should be atomic

A failure between two statements leaves partial data. Fixed items are covered by
`test/atomic-writes.it.test.ts`.

### Can lose or corrupt user data
- [x] **PR refresh**, `GET /pulls/:id` in [pulls/routes.ts](../src/modules/pulls/routes.ts#L245): deletes
  files, inserts files, deletes commits, inserts commits, updates the PR. A failure leaves the PR
  without files or commits until the next successful refresh. → One repository method with a transaction.
- [x] **`AgentsRepository.setSkills`** in [agents/repository.ts](../src/modules/agents/repository.ts#L229):
  deletes all links, then inserts. A failed insert leaves the agent with no skills. → `db.transaction`.
- [x] **`AgentsRepository.insert` / `update`** in [agents/repository.ts](../src/modules/agents/repository.ts#L85):
  the agent is saved before its `agent_versions` snapshot. A failure leaves a version without a snapshot.
  → `db.transaction`.
- [x] **Saving a review**, [reviews/run-executor.ts](../src/modules/reviews/run-executor.ts#L219): review,
  findings, `markReviewed` and `completeAgentRun` are separate writes. A failure can leave a stored
  review on a run marked `failed`. → One method or a `UnitOfWork`; keep the trace outside it.

### Leaves inconsistent rows
- [x] **`deleteAgentRun`** in [run.repo.ts](../src/modules/reviews/repository/run.repo.ts#L78): review, run and
  empty batch are deleted separately. A failure leaves a run without its review, or an empty batch that
  becomes the PR's latest. → `db.transaction`.
- [x] **Starting a review**, [reviews/service.ts](../src/modules/reviews/service.ts#L120): the
  `multi_agent_runs` row and each `agent_runs` row are created one by one. A failure leaves `running`
  rows that nothing executes until the restart cleanup. → One repository method.
- [x] **`PUT /settings`** in [settings/routes.ts](../src/modules/settings/routes.ts#L53): saves keys one by one, so
  a failure applies only some of them. → One repository method with a transaction.

### Low risk: repaired by running it again
- [ ] **`POST /repos/:id/poll`**, `importPulls` in [pulls/repository.ts](../src/modules/pulls/repository.ts): idempotent upserts,
  and `last_polled_at` is written last.
- [ ] **Index writes** in [repo-intel/repository.ts](../src/modules/repo-intel/repository.ts#L246):
  `deleteAllForRepo`, `deleteForFiles`, `replaceEdges`, `replaceFileRank`, `replaceFileFacts`,
  `patchFileFacts`, `resolveReferences`. The data is derived and can be rebuilt, but a review that runs
  meanwhile can read a half-written index.

## 2. SQL in routes

Move the queries to a `repository.ts` behind a port and the logic to a service.

- [x] [pulls/routes.ts](../src/modules/pulls/routes.ts): the largest case. It also holds use-case logic: GitHub
  sync, diff-stat backfill, offline fallback.
- [x] [settings/routes.ts](../src/modules/settings/routes.ts): also holds the key check in `test-connection`
- [x] [polling/routes.ts](../src/modules/polling/routes.ts): nearly the same PR upsert as in `pulls/routes.ts`
- [x] [workspace/routes.ts](../src/modules/workspace/routes.ts): one query, a good first item

## 3. Services tied to infrastructure

Each item lists what the file should stop importing. The target is a `deps` object of ports, wired in
`container.ts`.

**reviews**
- [x] [service.ts](../src/modules/reviews/service.ts): `Container`, `ReviewRepository`, row types from `db/rows`
- [x] [run-executor.ts](../src/modules/reviews/run-executor.ts): `Container`, `ReviewRepository`, `db/schema`, `db/rows`
- [x] [diff-loader.ts](../src/modules/reviews/diff-loader.ts): `Container`, `ReviewRepository`, `db/schema`, and
  `adapters/git/diff-parser` (a pure function: move it inward)
- [x] [findings.ts](../src/modules/reviews/findings.ts), [helpers.ts](../src/modules/reviews/helpers.ts): types from
  `repository.ts`

**repo-intel**
- [ ] [service.ts](../src/modules/repo-intel/service.ts): `Container`, the repository, `adapters/astgrep`,
  `adapters/codeindex/extract`
- [ ] [pipeline/full.ts](../src/modules/repo-intel/pipeline/full.ts),
  [pipeline/incremental.ts](../src/modules/repo-intel/pipeline/incremental.ts): the same four
- [ ] [pipeline/repo-map.ts](../src/modules/repo-intel/pipeline/repo-map.ts): the repository, `adapters/tokenizer`
- [ ] [pipeline/rank.ts](../src/modules/repo-intel/pipeline/rank.ts): types from `repository.ts`
- [x] `index.ts`: re-exported the repository to other modules; removed, nobody used it

**repos**
- [x] [service.ts](../src/modules/repos/service.ts): `Container`, the repository, and `repo-intel/constants` (import
  from another module)
- [x] [helpers.ts](../src/modules/repos/helpers.ts): `db/schema`, only for a row type

**agents**
- [x] [service.ts](../src/modules/agents/service.ts): `Container`, the repository
- [x] [helpers.ts](../src/modules/agents/helpers.ts): types from `repository.ts`

**settings**
- [x] [feature-models.ts](../src/modules/settings/feature-models.ts): `Container`, and SQL through `container.db`

## 4. Adapters that know a module

- [x] [adapters/astgrep](../src/adapters/astgrep/index.ts) and
  [adapters/depgraph](../src/adapters/depgraph/index.ts) import `repo-intel/constants`. → Pass the values
  as arguments, or move them inward.

## 5. Workspace scoping

- [ ] `POST /runs/:id/cancel`, `GET /runs/:id/trace` and `GET /runs/:id/events` in
  [reviews/routes.ts](../src/modules/reviews/routes.ts) resolve the context but never check that the run
  belongs to the workspace. Harmless while there is one local workspace. → Pass `workspaceId` to the service.
