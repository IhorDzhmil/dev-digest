import { describe, expect, it, vi } from 'vitest';

vi.mock('../src/modules/reviews/budget.js', () => ({
  budgetStatus: vi.fn(() => 'ok'),
  estimateReviewCost: vi.fn(() => 0.5),
}));

import { budgetStatus, estimateReviewCost } from '../src/modules/reviews/budget.js';
import { BudgetGuard } from '../src/modules/reviews/budget-guard.js';

describe('BudgetGuard', () => {
  it('checks the budget before a review', async () => {
    const spending = {
      spentThisMonth: vi.fn().mockResolvedValue(3),
      monthlyLimit: vi.fn().mockResolvedValue(10),
    };
    const guard = new BudgetGuard(spending);

    const decision = await guard.check('ws-1', [], { input: 1, output: 1 });

    expect(spending.spentThisMonth).toHaveBeenCalledWith('ws-1');
    expect(spending.monthlyLimit).toHaveBeenCalledWith('ws-1');
    expect(estimateReviewCost).toHaveBeenCalled();
    expect(budgetStatus).toHaveBeenCalled();
    expect(decision.status).toBe('ok');
  });
});
