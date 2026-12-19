# Architecture — from PR import to findings in the UI

The end-to-end flow across all packages. For per-package internals follow the
links; the package READMEs stay the source of truth for their own surface.

## Packages and how they connect

```mermaid
flowchart LR
  WEB["client/ (Next.js :3000)"] -->|REST + SSE| API["server/ (Fastify :3001)"]
  API --> PG[("Postgres + pgvector")]
  API -->|Octokit| GH["GitHub"]
  API -->|"jobs: clone → index"| RI["repo-intel<br/>(server/src/modules/repo-intel)"]
  API -->|"reviewPullRequest()"| CORE["reviewer-core/ (pure)"]
  RI -->|"repo map · file rank · callers"| API
  CORE -->|"injected LLMProvider"| LLM["OpenAI · Anthropic · OpenRouter"]
  SHARED["@devdigest/shared (Zod)"] -.-> WEB & API & CORE
```

- **server** is the composition root: `src/platform/container.ts` (DI) owns db, the
  `JobRunner`, the in-memory `RunBus` (SSE) and lazily-built adapters
  (`github()`, `git`, `llm(provider)`, `repoIntel`).
- **reviewer-core** has no I/O. The server resolves all inputs (diff, context) and
  persists the outputs.
- **repo-intel** is only *read* during a review; the analysis happens up-front in jobs.

## Sequence

```mermaid
sequenceDiagram
  participant UI as client
  participant API as server
  participant DB as Postgres
  participant GH as GitHub
  participant Bus as RunBus (memory)
  participant Core as reviewer-core
  participant LLM

  UI->>API: POST /repos {url}
  API->>DB: enqueue job "clone" → then "repo-intel-index"
  UI->>API: GET /repos/:id/pulls
  API->>GH: listPullRequests
  API->>DB: upsert pull_requests (repo_id+number)
  UI->>API: GET /pulls/:id
  API->>GH: getPullRequest
  API->>DB: replace pr_files (with patch) + pr_commits
  UI->>API: POST /pulls/:id/review {agentId | all}
  API->>DB: insert agent_runs (status=running)
  API-->>UI: { runs: [{run_id}] }  (returns immediately)
  UI->>API: GET /runs/:id/events  (SSE, buffer replay first)
  API->>Core: reviewPullRequest(...)  [background]
  Core->>LLM: completeStructured(schema = Review)
  Core-->>API: grounded Review
  API->>DB: reviews + findings + agent_runs(done) + run_traces
  API->>Bus: complete(runId) → SSE stream ends
  UI->>API: GET /pulls/:id/reviews → FindingCard list
```

## Steps → where the code lives

| Step | Code | Deeper doc |
|------|------|-----------|
| Add repo, clone, index | `server/src/modules/repos/service.ts`, `server/src/platform/jobs.ts` | [repo-intel indexing-jobs](../server/src/modules/repo-intel/docs/indexing-jobs.md) |
| Import PR list / detail (local-first fallback to DB) | `server/src/modules/pulls/service.ts`, `polling/routes.ts` | [server README](../server/README.md) |
| Trigger run, background execution, SSE, persist | `server/src/modules/reviews/{routes,service,run-executor}.ts` | [review-run-lifecycle](../server/docs/review-run-lifecycle.md) |
| Diff source (`git diff` → fallback `pr_files.patch`) | `server/src/modules/reviews/diff-loader.ts` | — |
| Context enrichment (repo map, rank note, callers) | `run-executor.ts` → `container.repoIntel.*` | [facade-contract](../server/src/modules/repo-intel/docs/facade-contract.md) |
| Prompt assembly + injection guard | `reviewer-core/src/prompt.ts` | [prompt-assembly](../reviewer-core/docs/prompt-assembly.md) |
| Single-pass / map-reduce, grounding, score | `reviewer-core/src/review/{run,reduce}.ts`, `src/grounding.ts` | [grounding-and-scoring](../reviewer-core/docs/grounding-and-scoring.md) |
| Live status, refetch on done, findings UI | `client/src/lib/hooks/reviews.ts`, `client/src/app/repos/[repoId]/pulls/[number]/` | [client data-flow](../client/docs/data-flow.md) |

## Invariants worth protecting
- A finding that does not cite a line inside a diff hunk never reaches the DB (grounding gate).
- The score shown is derived from the surviving findings, never the model's own number.
- Untrusted content (diff, PR body, repo map, callers) is always wrapped as data.
- The review HTTP call never waits on the LLM; progress goes over SSE, results via refetch.
