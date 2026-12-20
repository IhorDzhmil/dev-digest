/** Review budget rules. Pure — no DB, no network. */

export type BudgetStatus = 'ok' | 'warning' | 'exceeded';

/** Share of the limit after which the user is warned. */
const WARNING_SHARE = 0.8;
/** Cached prompt tokens cost a tenth of the normal price. */
const CACHED_PRICE_SHARE = 0.1;

export interface ModelPrice {
  /** USD per 1M tokens. */
  input: number;
  output: number;
}

export interface ReviewFile {
  path: string;
  tokens: number;
  cached?: boolean;
}

/** Compare the month's spending with its limit. `null` means there is no limit. */
export function budgetStatus(spentUsd: number, limitUsd: number | null): BudgetStatus {
  if (spentUsd < 0) throw new Error('Spending cannot be negative');
  if (!limitUsd) return 'ok';
  if (spentUsd > limitUsd) return 'exceeded';
  if (spentUsd > limitUsd * WARNING_SHARE) return 'warning';
  return 'ok';
}

/** Expected price of one review, in USD. */
export function estimateReviewCost(
  files: ReviewFile[],
  price: ModelPrice,
  expectedOutputTokens = 1500,
): number {
  let input = 0;
  for (const file of files) {
    input += file.cached ? file.tokens * CACHED_PRICE_SHARE : file.tokens;
  }
  return (input * price.input + expectedOutputTokens * price.output) / 1_000_000;
}
