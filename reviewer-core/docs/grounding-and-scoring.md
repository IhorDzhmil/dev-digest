# Strategy, grounding, and scoring

Sources: `src/review/run.ts`, `src/review/reduce.ts`, `src/grounding.ts`,
`src/llm/structured.ts`.

## 1. Strategy (`selectMode`)
| `strategy` | Result |
|------------|--------|
| `single-pass` | one LLM call with the whole diff |
| `map-reduce` | one call per file (falls back to single-pass for a 1-file diff) |
| `auto` (default) | map-reduce only if total changed lines > `mapThresholdLines` (400) **and** > 1 file |

The server passes `agent.strategy ?? REVIEW_STRATEGY`. Before every chunk call the
engine calls `checkCancelled()`.

## 2. Structured output
`llm.completeStructured({ schema: Review, schemaName: 'Review', maxRetries })` — the Zod
`Review` schema is converted to JSON Schema; invalid output is repaired / re-prompted up to
`maxRetries` (default 2). Tokens and cost are summed across chunks.

## 3. Reduce (`reduceReviews`)
Concatenate findings · **worst** verdict wins (`request_changes` > `comment` > `approve`) ·
mean score · joined summaries. With one partial it is returned as-is.

## 4. Grounding gate (`groundFindings`) — mandatory
For each finding:
1. `file` not in the diff → **dropped**.
2. `kind ∈ {secret_leak, lethal_trifecta, phantom, hook}` (full-file scanners) → kept if the file is in the diff.
3. Otherwise kept only if `[start_line, end_line]` intersects a **new-side** line of some
   hunk of that file (`newLineNumbers`, or `newStart..newStart+newLines` as fallback).

Dropped findings are emitted as `info` events with a reason; the summary string
(`groundingSummary`) is `"<kept>/<total> passed"` and is stored on `agent_runs`.

## 5. Score (`scoreFromFindings`)
`100 − Σ penalty` over **kept** findings, clamped to 0–100:
`CRITICAL 35 · WARNING 12 · SUGGESTION 3` (0 findings → 100, one critical → 65).
The model's self-reported score is discarded, so the number on screen always matches
the findings shown. The verdict from the model is kept; the server separately computes
deterministic `blockers` via `countBlockers(findings, agent.ciFailOn)`.

## Invariants (keep tests for these)
- No code path returns findings that bypassed `groundFindings`.
- Score is a pure function of the kept findings.
- Grounding runs once, after reduce — not per chunk.
