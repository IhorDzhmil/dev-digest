# Facade contract (`container.repoIntel`)

Source of truth: `types.ts` (interface + degraded contract header) and `service.ts`.

## Rules
- Consumers depend on the `RepoIntel` interface only; libraries (ast-grep,
  dependency-cruiser, graphology, tokenizer) stay behind it.
- **Never throw for missing data.** Arrays → `[]`; objects → `degraded: true` + `reason`
  (`flag_off | index_failed | index_partial | repo_too_large | no_data`).
  The *why* is always observable via `getIndexState()`.
- Every read method first checks `config.repoIntelEnabled`.

## Methods (starter status)

| Method | Returns | Degrades to | Used by |
|--------|---------|-------------|---------|
| `getIndexState(repoId)` | `IndexState` | synthesized `degraded`, `no_data` row | `GET /repos/:id/index-state` (Indexed badge) |
| `getRepoMap(repoId, budget?)` | `RepoMapResult {text, tokens, cached}` | `text: ''`, `degraded` (`flag_off` / `no_data`) | review prompt `## Repo skeleton` |
| `getFileRank(repoId, paths)` | `FileRankRow[]` (percentile) | `[]` | review rank note (≥ 95th pct = "top 5%") |
| `getCallerSignatures(repoId, files, limit)` | `SignatureRow[]` | `[]` (flag off / no clone / no input) | review prompt `## Callers…` (run-executor passes limit 10) |
| `getSymbolsInFiles(repoId, paths)` | `SymbolRow[]` | `[]` | future smart-diff |
| `getBlastRadius(repoId, files)` | `BlastResult` | ripgrep best-effort, `degraded: true` | Blast Radius (M4) |
| `getUnresolvedReferences(repoId, files)` | `RefRow[]` | `[]` | Phantom gate (M6) |
| `getConventionSamples(repoId, n)` · `getTopFilesByRank` | paths | `[]` | Conventions (M2), Onboarding (M5) |
| `getCriticalPaths(repoId)` | `string[][]` | `[]` | later milestones |
| `indexRepo` · `refreshIndex` · `resyncRepo` | `IndexResult` | `status: 'degraded'` | job handlers only |

## Consuming correctly (pattern from `reviews/run-executor.ts`)
```ts
try {
  const map = await container.repoIntel.getRepoMap(repoId);
  if (map.degraded || !map.text.trim()) return undefined; // omit prompt section
  return map.text;
} catch (err) {
  runLog.info(`repo map: repoIntel failed — ${err.message}`); // never fail the run
  return undefined;
}
```
Treat empty as "no enrichment", not as an error.

## Adding a method
Add it to the interface in `types.ts`, implement it in `service.ts` with the flag check +
degraded fallback, add mocks for consumers' tests (`ContainerOverrides.repoIntel`), and
list it in the module README facade section.
