# Spec: Run cost badge (client)

**Status:** done

## Goal
Users see what each agent run cost: a COST column in the PR list, a
"9,119 tok · $0.0013" line on the PR timeline, and a COST tile in the run trace drawer.
In the PR list, COST is the sum over the agents of the PR's latest review.

## Context / Why
The server now persists and returns `cost_usd` (see `server/specs/001-run-cost.md`).
Runs without data must read "—", never "$0.00".

## Scope
- In: shared `RunCostBadge` component + `formatUsd`; PR list column; timeline row; trace Stats tile; i18n.
- Out (non-goals): cost charts, backfill of old runs.

## Contracts
- Consumes `RunSummary.cost_usd`, `RunStats.cost_usd`, `PrMeta.cost_usd` (`@devdigest/shared`).
- `src/components/run-cost-badge`:
  - `formatUsd(cost: number | null | undefined): string`
  - `<RunCostBadge cost variant?: "compact" | "full" tokensIn? tokensOut? />`
- i18n: `prReview.list.columns.cost` = "Cost"; `runs.trace.stat.cost` = "COST".

## Design notes
- Cross-page component in `src/components/run-cost-badge/{RunCostBadge.tsx, helpers.ts, index.ts}`;
  mono, `var(--text-muted)`, unknown cost muted.
- PR list: `pulls/constants.ts` — `"cost"` in `COLUMN_KEYS` between `status` and `updated`, extra
  70px `GRID` column; `PRRow.tsx` renders the compact badge.
- Timeline: `RunHistory.tsx` — full badge under the time, only for `status === "done"`.
- Trace drawer: `TraceBody.tsx` — 4th `Stat` with `formatUsd(stats.cost_usd)`.

## Acceptance criteria
- ✅ **AC-C1** `formatUsd`: null/undefined → "—"; 0 → "$0.00"; < 0.01 → 4 decimals ("$0.0013"); < 1 → 3 decimals ("$0.012"); ≥ 1 → 2 decimals.
- ✅ **AC-C2** `RunCostBadge variant="compact"` shows only the price; `variant="full"` shows "9,119 tok · $0.0013" (in+out, en-US separators); without tokens — price only.
- ✅ **AC-C3** The PR list has a COST column with the compact badge showing the sum over agents of the latest review (computed by the server); a PR without data shows "—".
- ✅ **AC-C4** A timeline row for a `done` run shows the full badge; failed/running/cancelled rows do not.
- ✅ **AC-C5** The Run Trace drawer shows a COST tile in Stats; an old trace without `cost_usd` shows "—".

## Test plan
Every `it(...)` name carries its criterion id.
- `src/components/run-cost-badge/RunCostBadge.test.tsx` — AC-C1 (table of `formatUsd` cases), AC-C2 (both variants, no tokens).
- `pulls/_components/PRRow/PRRow.test.tsx` (new) — AC-C3: "$0.012" and "—".
- `RunHistory.test.tsx` — AC-C4: done with cost → "9,119 tok · $0.0013"; failed → no badge; done with `cost_usd: null` → "—".
- `RunTraceDrawer.test.tsx` — AC-C5: COST tile with price / "—" for a trace without the field.
- Existing `RunSummary` / `RunTrace` fixtures updated with `cost_usd`.

## Open questions
- None.
