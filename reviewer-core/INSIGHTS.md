# reviewer-core — INSIGHTS

Lessons that cost real time to learn in `reviewer-core` and are not obvious from the code.
Not a changelog and not a copy of AGENTS.md — if a lesson becomes a stable rule,
promote it to AGENTS.md (Gotchas). Written by the `engineering-insights` skill
(`.claude/skills/engineering-insights/SKILL.md`). **Append-only** — never edit existing entries.

## Entry format

    ### YYYY-MM-DD — <specific title>
    **Evidence:** `path/to/file.ts:42` (`symbol`) · command / measured value
    **Lesson:** the non-obvious fact.
    **Do:** what to do (or avoid) next time.

## What Works
<!-- Approaches and solutions that worked here, and why the obvious one didn't. -->
_None yet._

## What Doesn't Work
<!-- Dead ends and antipatterns. Most often skipped, most valuable. -->
_None yet._

## Codebase Patterns
<!-- Conventions and architecture constraints you only find by breaking them. -->
_None yet._

## Tool & Library Notes
<!-- Dependency quirks; always include the version. -->
### 2026-12-22 — openai 4.104 SDK: the timeout only covers the response headers, and retries are hidden
**Evidence:** `reviewer-core/node_modules/openai/core.js:382` (`fetchWithTimeout`, `clearTimeout` in `.finally` once fetch resolves) · `core.js:272` (`x-stainless-retry-count` header) · `reviewer-core/src/llm/openrouter.ts:79` (`observedFetch`) · `reviewer-core/test/openrouter.test.ts`
**Lesson:** The client `timeout` (90 s in `OpenRouterProvider`) stops once response headers arrive, so reading a slow body has no limit. On a timeout, 5xx or 429 the SDK silently retries the whole call (`maxRetries`, default 2 here). v4 has no `logger` and no `withOptions`. `OpenRouterProvider` also ignores `StructuredRequest.timeoutMs`.
**Do:** To see each try, pass a wrapping `fetch` to `new OpenAI({ fetch })` and number tries with `x-stainless-retry-count` (0 on the first). Wrap the SDK's own `fetch` from `openai/_shims/index` (node-fetch on Node), **not** `globalThis.fetch`: undici ignores the `agent` the SDK passes, so the transport would silently change. To give a call a hard limit, wrap the whole `completeStructured` call in a deadline: neither SDK option bounds it.

### 2026-12-22 — deepseek-v4-flash in json_schema mode can write until its 131k maximum
**Evidence:** OpenRouter generation record (DeepInfra): 7,712 tokens in → 131,072 out, `finish_reason: "length"`, `native_tokens_reasoning: 0`, 455 s, $0.0365 (a normal scan is about 1 min, $0.001) · `reviewer-core/src/llm/openrouter.ts` (`runStructured`, `finishReason === 'length'` branch)
**Lesson:** Now and then the model doesn't stop, and nothing in our code set `max_tokens`. It looks like a hang: HTTP 200 in about 3 s, then minutes of silence while the body is generated. The repair loop then made it worse by sending the whole cut-off output back as the prompt.
**Do:** Every `completeStructured` caller passes `maxTokens` sized to its answer (conventions: `SCAN_MAX_TOKENS` = 8,000). On `finish_reason=length`, retry from the original messages, never reprompt with the cut-off output. In a log, `attempt_done … finishReason: "length"` is the signature.

## Recurring Errors & Fixes
<!-- Error message → root cause → exact fix. -->
_None yet._

## Session Notes
<!-- One dated 2–4 line summary per wrap-up. -->
_None yet._

## Open Questions
<!-- - [ ] YYYY-MM-DD — question (evidence: ...) -->
- [ ] 2026-12-22 — Other `completeStructured` callers (reviews, onboarding, intent…) still pass no `maxTokens`, so the same runaway can hit them (evidence: `grep -rn maxTokens server/src/modules reviewer-core/src` finds only the conventions scan)
