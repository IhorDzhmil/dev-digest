# Review run lifecycle

How a single review run is born, streamed, persisted, and ended. Code:
`src/modules/reviews/{routes,service,run-executor,diff-loader}.ts`,
`src/modules/reviews/repository/run.repo.ts`, `src/platform/{sse,run-logger}.ts`.

## States (`agent_runs.status`)

```mermaid
stateDiagram-v2
  [*] --> running: POST /pulls/:id/review (startReviewRuns: one batch + a row per agent)
  running --> done: runOneAgent persisted review + trace
  running --> failed: error in pre-work or agent run
  running --> cancelled: POST /runs/:id/cancel
  running --> failed: server restart (reapStaleRunningRuns on boot)
```

## 1. Start — `ReviewService.runReview`
- `resolveTargets`: `{agentId}` → one agent, `{all:true}` → all enabled agents, else 400.
- One `agent_runs` row per agent is created **before** any work, so the client gets
  `run_id`s at once and can subscribe to SSE.
- `executor.executeRuns(...)` is called with `void` (not awaited). The route is
  rate-limited (10/min) because each call fans out to LLM runs.

## 2. Execute — `ReviewRunExecutor`
- **Shared pre-work, once for all agents:** `loadDiff` (real `git diff base...head`
  from the clone, falling back to rebuilding a diff from `pr_files.patch`). One
  `RunLogger` fans the events out into **every** queued run's buffer. A pre-work
  failure fails *all* runs (`failAll`).
- **Per agent (`runOneAgent`), sequential, failures isolated:**
  1. `loadSkills`: the agent's linked and enabled skills, in order, plus a `skills: …` log line.
     A load error fails the run before any LLM call; then `deps.llm(agent.provider)` (throws if the key is missing → run `failed`)
  2. If `agent.repo_intel !== false`: callers digest, repo map, rank note (all best-effort;
     enrichment errors become info lines, never a failed run)
  3. `reviewPullRequest(...)` from reviewer-core with `checkCancelled` and `onEvent`
  4. `saveCompletedReview` — one transaction: `reviews` + grounded `findings`, the reviewed SHA on the PR
  5. …and the final run state (`done`, tokens, grounding, score, blockers) where
     `blockers = countBlockers(findings, agent.ci_fail_on)` (deterministic, not the model verdict)
  6. `saveRunTrace` — ONE `RunTrace` JSON doc (config, stats, prompt assembly, raw output, log)
  7. `runBus.complete(runId)`

## 3. Stream — `RunBus` + `GET /runs/:id/events`
- `publish` appends to an in-memory buffer and emits live.
- `subscribe` **replays the buffer first**, so late subscribers (page reload mid-run) see everything.
- `onDone` fires immediately for already-completed runs, so a late SSE stream ends instead of hanging.
- Event = `RunEvent { seq, t, kind: info|tool|result|error, msg, data? }`; SSE `id` = `seq`, `event` = `kind`.
- Nothing here is durable — durability comes only from `run_traces` (step 6, and on fail/cancel).

## 4. Cancel / fail
- `cancelRun`: sets the cancel flag (checked by reviewer-core before each LLM chunk),
  marks the row `cancelled` if still running, and completes the bus right away — this
  also works for orphaned runs with no live process.
- Any failure persists `status`, the `error` text, and a trace built from the buffer
  (`traceFromBuffer`), so the UI can show *why* after a reload.
- Boot: `reapStaleRunningRuns` marks every `running` row `failed` (see `src/app.ts`).

## Reads used by the UI
`GET /pulls/:id/runs/active` (polled while non-empty) · `GET /pulls/:id/runs` (history) ·
`GET /pulls/:id/reviews` (reviews + findings) · `GET /runs/:id/trace`.
