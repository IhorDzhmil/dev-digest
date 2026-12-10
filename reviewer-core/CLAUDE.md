# reviewer-core/ — `@devdigest/reviewer-core` (pure review engine)

## Scope
diff + resolved inputs → prompt → injected LLM → structured `Review` → grounding gate.
Consumed as **TypeScript source** by the server (tsconfig alias); later also by the
CI runner (M6). Package manager: **npm**.

## Commands
```sh
npm run typecheck   # == build (the package never emits JS)
npm test            # vitest, stubbed LLMProvider — no keys, no network
```

## Map
- `src/index.ts` — public API (only export what consumers need)
- `src/review/run.ts` — `reviewPullRequest()` entry: strategy, chunk loop, reduce, grounding
- `src/review/reduce.ts` — `reduceReviews`, `scoreFromFindings`, `sliceDiff`
- `src/prompt.ts` — `assemblePrompt`, `wrapUntrusted`, `INJECTION_GUARD`
- `src/grounding.ts` — `groundFindings`, `groundingSummary`
- `src/llm/structured.ts` — Zod → JSON Schema, `extractJson`, `parseWithRepair`
- `src/llm/openrouter.ts` — `OpenRouterProvider`; `src/output/to-review.ts` — CI payload (M6)

## Conventions (non-default)
- **No I/O.** No DB, fs, GitHub, env, or clock-dependent logic. The only side effect is
  the injected `LLMProvider`. Anything stateful is resolved by the caller and passed in.
- Contracts (`Review`, `Finding`, `LLMProvider`, …) come from `@devdigest/shared`, which
  resolves to `../server/src/vendor/shared` — edit contracts there (and mirror to client).
- Optional prompt slots follow "empty/undefined → section omitted", so an unused feature
  produces a byte-identical prompt.
- Progress goes out through `onEvent`; cancellation through the caller's `checkCancelled` (it throws).

## Gotchas
- Grounding is mandatory and is the **only** post-step; never add a path that skips it.
- The score is recomputed from surviving findings (`scoreFromFindings`); the model's score is ignored.
- Prompt-injection defense is the single `INJECTION_GUARD` + `wrapUntrusted` fencing —
  deliberately **no** keyword scanning of untrusted text.
- Section order in `assemblePrompt` is intentional (context before diff) — see docs.
- Changes here trigger the server's CI lane and can break server typecheck.

## Read when
- `docs/prompt-assembly.md` — touching prompt slots, order, truncation, injection defense.
- `docs/grounding-and-scoring.md` — touching grounding, score, verdict, map-reduce.
- `README.md` — pipeline diagram + public API list.
- `INSIGHTS.md` — before non-trivial work here. `specs/` — planned engine features.

## Don't
- Import from `server/src/modules/**`, `server/src/db/**`, or Node fs/net APIs.
- Trust model-reported line numbers, score, or "intent" claims inside the diff.
