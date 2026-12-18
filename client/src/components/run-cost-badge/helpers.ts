/** Placeholder for a run whose cost is unknown (not recorded / failed / legacy). */
export const NO_COST = "—";

/**
 * Format a run cost in USD. Precision scales with magnitude so tiny per-run
 * costs stay readable:
 *   null/undefined → "—" (unknown, NOT zero) · 0 → "$0.00" (known free run)
 *   < 0.01 → 4 decimals ("$0.0013") · < 1 → 3 decimals ("$0.012") · ≥ 1 → 2 decimals.
 */
export function formatUsd(cost: number | null | undefined): string {
  if (cost == null || !Number.isFinite(cost)) return NO_COST;
  if (cost === 0) return "$0.00";
  if (cost >= 1) return `$${cost.toFixed(2)}`;
  if (cost >= 0.01) return `$${cost.toFixed(3)}`;
  return `$${cost.toFixed(4)}`;
}

/** "9,119 tok" — in+out token total with en-US separators; null when no token data. */
export function formatTokenTotal(
  tokensIn: number | null | undefined,
  tokensOut: number | null | undefined,
): string | null {
  if (tokensIn == null && tokensOut == null) return null;
  return `${((tokensIn ?? 0) + (tokensOut ?? 0)).toLocaleString("en-US")} tok`;
}
