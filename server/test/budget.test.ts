import { describe, expect, it } from 'vitest';
import { budgetStatus, estimateReviewCost } from '../src/modules/reviews/budget.js';

describe('budgetStatus', () => {
  it('compares the spending with the limit', () => {
    expect(budgetStatus(1, 10)).toBe('ok');
  });
});

describe('estimateReviewCost', () => {
  it('calculates the price of a review', () => {
    const files = [{ path: 'src/app.ts', tokens: 1_000_000 }];
    expect(estimateReviewCost(files, { input: 2, output: 0 })).toBe(2);
  });
});
