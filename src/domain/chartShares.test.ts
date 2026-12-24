import { describe, expect, it } from 'vitest';
import { chartShares } from './chartShares';

describe('percentages of a chart over time', () => {
  it('are shares of everything in the chart', () => {
    expect(chartShares([{ values: { expense: 100 } }, { values: { expense: 300 } }, { values: {} }], ['expense'], 'total')).toEqual([{ expense: 2500 }, { expense: 7500 }, { expense: 0 }]);
  });
  it('are of the income of the same month for income beside expense, and for savings', () => {
    expect(chartShares([{ values: { income: 200, expense: 50, savings: 150 } }], ['income', 'expense'], 'income')).toEqual([{ income: 10000, expense: 2500 }]);
    expect(chartShares([{ values: { income: 100, expense: 150, savings: -50 } }], ['savings'], 'income')).toEqual([{ savings: -5000 }]);
  });
  it('say nothing where there is nothing to be a share of', () => {
    expect(chartShares([{ values: { income: 0, expense: 50 } }], ['income', 'expense'], 'income')).toEqual([{ income: null, expense: null }]);
    expect(chartShares([{ values: {} }], ['expense'], 'total')).toEqual([{ expense: null }]);
  });
});
