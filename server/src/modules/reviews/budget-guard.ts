import { budgetStatus, estimateReviewCost } from './budget.js';
import type { BudgetStatus, ModelPrice, ReviewFile } from './budget.js';

export interface SpendingSource {
  /** USD spent on reviews since the first day of the month. */
  spentThisMonth(workspaceId: string): Promise<number>;
  /** Monthly limit in USD, or `null` if none is set. */
  monthlyLimit(workspaceId: string): Promise<number | null>;
}

export interface BudgetDecision {
  allowed: boolean;
  status: BudgetStatus;
  estimatedUsd: number;
}

/** Decides before a run whether the workspace can still afford the review. */
export class BudgetGuard {
  constructor(private spending: SpendingSource) {}

  async check(
    workspaceId: string,
    files: ReviewFile[],
    price: ModelPrice,
  ): Promise<BudgetDecision> {
    const [spent, limit] = await Promise.all([
      this.spending.spentThisMonth(workspaceId),
      this.spending.monthlyLimit(workspaceId),
    ]);
    const estimatedUsd = estimateReviewCost(files, price);
    const status = budgetStatus(spent + estimatedUsd, limit);
    return { allowed: status !== 'exceeded', status, estimatedUsd };
  }
}
