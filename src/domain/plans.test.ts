import { describe, expect, it } from 'vitest';
import type { Category, CategoryBudget, SummaryRow } from '../types/finance';
import { breakdown, changeBasisPoints, periodRange, previousRange, summarize, timeSeries } from './analytics';
import type { AccountWithBalance, RateQuote } from './ledger';
import {
  budgetLimit,
  budgetLines,
  budgetOverview,
  budgetStatus,
  cardSummary,
  firstIndexOnOrAfter,
  goalProgress,
  nextDueDate,
  occurrence,
  upcomingRuns,
  validateCardPayment,
} from './plans';

const meta = { userId: 'u', version: 1, createdAt: '', updatedAt: '' };
const category = (id: string, name: string, kind: 'income' | 'expense' = 'expense'): Category => ({ ...meta, id, kind, name, description: '', icon: 'utensils', isDefault: true, archivedAt: null });
const fixed = (categoryId: string, amountMinor: number): CategoryBudget => ({ ...meta, id: `b-${categoryId}`, categoryId, currency: 'INR', rule: { mode: 'fixed', amountMinor } });
const percent = (categoryId: string, basisPoints: number): CategoryBudget => ({ ...meta, id: `b-${categoryId}`, categoryId, currency: 'INR', rule: { mode: 'percent', basisPoints } });
const row = (kind: 'income' | 'expense', totalMinor: number, extra: Partial<SummaryRow> = {}): SummaryRow => ({
  bucket: '2026-12-05',
  kind,
  categoryId: kind === 'expense' ? 'food' : 'salary',
  categoryName: kind === 'expense' ? 'Food' : 'Salary',
  categoryIcon: null,
  accountId: 'bank',
  accountName: 'HDFC',
  accountKind: 'bank',
  currency: 'INR',
  totalMinor,
  entryCount: 1,
  ...extra,
});
const rates: RateQuote[] = [{ base: 'USD', quote: 'INR', rate: '83.0000000000', rateDate: '2026-12-19' }];

describe('budgets', () => {
  it('fixed budgets remain unchanged when income changes (#11)', () => {
    const budget = fixed('food', 1_000_000);
    expect(budgetLimit(budget, 10_000_000)).toBe(1_000_000);
    expect(budgetLimit(budget, 20_000_000)).toBe(1_000_000);
    expect(budgetLimit(budget, 0)).toBe(1_000_000);
  });

  it('percentage budgets follow the month income (#12): ₹1,00,000 × 10% = ₹10,000', () => {
    const budget = percent('food', 1000);
    expect(budgetLimit(budget, 10_000_000)).toBe(1_000_000);
    expect(budgetLimit(budget, 15_000_000)).toBe(1_500_000);
    expect(budgetLimit(budget, 0)).toBe(0);
  });

  it('status: ok below 80 %, near from 80 %, over above 100 %', () => {
    expect(budgetStatus(79, 100)).toBe('ok');
    expect(budgetStatus(80, 100)).toBe('near');
    expect(budgetStatus(100, 100)).toBe('near');
    expect(budgetStatus(101, 100)).toBe('over');
    expect(budgetStatus(5, null)).toBe('none');
  });

  it('builds lines and the overview, converting with stored rates only', () => {
    const categories = [category('food', 'Food'), category('bills', 'Bills'), category('salary', 'Salary', 'income')];
    const rows = [row('income', 10_000_000), row('expense', 850_000), row('expense', 1_000, { currency: 'USD' }), row('expense', 500, { currency: 'EUR' })];
    const lines = budgetLines(categories, [fixed('food', 1_000_000), percent('bills', 500)], rows, 'INR', rates);
    expect(lines.map((l) => l.category.name)).toEqual(['Food', 'Bills']);
    const food = lines[0]!;
    expect(food.spentMinor).toBe(850_000 + 83_000);
    expect(food.status).toBe('near');
    expect(food.missingCurrencies).toEqual(['EUR']);
    expect(lines[1]!.limitMinor).toBe(500_000);
    const overview = budgetOverview(lines, rows, 'INR', rates);
    expect(overview).toMatchObject({ incomeMinor: 10_000_000, allocatedMinor: 1_500_000, spentMinor: 933_000, remainingMinor: 567_000 });
  });
});

describe('goals', () => {
  it('savings contributions update goal progress (#13)', () => {
    expect(goalProgress({ savedMinor: 250_000, targetMinor: 1_000_000, dueOn: '2026-12-31' }, '2026-12-20')).toEqual({
      savedMinor: 250_000,
      remainingMinor: 750_000,
      percentBasisPoints: 2500,
      achieved: false,
      daysLeft: 11,
    });
    expect(goalProgress({ savedMinor: 1_200_000, targetMinor: 1_000_000, dueOn: null }, '2026-12-20')).toMatchObject({ remainingMinor: 0, percentBasisPoints: 10000, achieved: true, daysLeft: null });
  });
});

describe('credit cards', () => {
  const card = (balanceMinor: number): AccountWithBalance => ({ ...meta, id: 'c', name: 'Card', kind: 'credit_card', currency: 'INR', isDefaultCash: false, archivedAt: null, balanceMinor, entryCount: 1 });
  const details = { accountId: 'c', creditLimitMinor: 10_000_000, statementDay: 5, dueDay: 25, notes: '' };

  it('outstanding = −balance, available = limit − outstanding (#4)', () => {
    expect(cardSummary(card(-2_500_000), details, '2026-12-10')).toMatchObject({ outstandingMinor: 2_500_000, availableMinor: 7_500_000, utilizationBasisPoints: 2500, nextDueOn: '2026-12-25', status: 'due' });
    expect(cardSummary(card(-2_500_000), details, '2026-12-23').status).toBe('due_soon');
    expect(cardSummary(card(0), details, '2026-12-10').status).toBe('clear');
    expect(cardSummary(card(-11_000_000), details, '2026-12-10')).toMatchObject({ status: 'over_limit', availableMinor: -1_000_000 });
  });

  it('next due date clamps short months and rolls over', () => {
    expect(nextDueDate(31, '2027-02-10')).toBe('2027-02-28');
    expect(nextDueDate(5, '2026-12-20')).toBe('2027-01-05');
  });

  it('payments: partial and full allowed, more than owed refused', () => {
    expect(validateCardPayment(100, 2_500_000)).toBeNull();
    expect(validateCardPayment(2_500_000, 2_500_000)).toBeNull();
    expect(validateCardPayment(2_500_001, 2_500_000)).toMatch(/more than/);
    expect(validateCardPayment(0, 100)).toMatch(/greater/);
  });
});

describe('schedules', () => {
  it('monthly on the 31st clamps and returns (same as the database)', () => {
    expect([0, 1, 2, 3].map((n) => occurrence('2027-01-31', 'monthly', 31, n))).toEqual(['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30']);
    expect(occurrence('2028-02-29', 'yearly', 29, 1)).toBe('2029-02-28');
    expect(occurrence('2026-12-20', 'weekly', 20, 3)).toBe('2027-01-10');
  });

  it('first index on or after a day', () => {
    expect(firstIndexOnOrAfter('2027-01-31', 'monthly', 31, '2027-03-01')).toBe(2);
    expect(firstIndexOnOrAfter('2026-12-01', 'daily', 1, '2026-11-01')).toBe(0);
    expect(firstIndexOnOrAfter('2026-12-01', 'weekly', 1, '2026-12-09')).toBe(2);
  });

  it('upcoming runs stop at the end date and are empty when paused', () => {
    const base = { startOn: '2026-12-01', frequency: 'monthly' as const, anchorDay: 1, nextRunOn: '2027-01-01', endOn: '2027-02-15', status: 'active' as const };
    expect(upcomingRuns(base, 5)).toEqual(['2027-01-01', '2027-02-01']);
    expect(upcomingRuns({ ...base, status: 'paused' }, 5)).toEqual([]);
  });
});

describe('analytics', () => {
  const rows = [
    row('income', 10_000_000, { bucket: '2026-12-01' }),
    row('expense', 600_000, { bucket: '2026-12-03' }),
    row('expense', 400_000, { bucket: '2026-12-03', categoryId: 'bills', categoryName: 'Bills', accountId: 'cash', accountName: 'Cash' }),
    row('expense', 1_000, { bucket: '2026-12-04', currency: 'USD' }),
  ];

  it('summary: income − expense, savings rate, missing currencies', () => {
    const summary = summarize([...rows, row('expense', 10, { currency: 'EUR' })], 'INR', rates);
    expect(summary).toMatchObject({ incomeMinor: 10_000_000, expenseMinor: 1_083_000, savingsMinor: 8_917_000, savingsRateBasisPoints: 8917, missingCurrencies: ['EUR'] });
  });

  it('transfers and card payments never appear: summary only counts income/expense rows', () => {
    expect(summarize([], 'INR', rates)).toMatchObject({ incomeMinor: 0, expenseMinor: 0, savingsRateBasisPoints: null, hasData: false });
  });

  it('daily series fills gaps and stops at today', () => {
    const range = periodRange({ kind: 'month' }, '2026-12-04');
    const series = timeSeries(rows, range, 'INR', rates, '2026-12-04');
    expect(series.map((p) => p.bucket)).toEqual(['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04']);
    expect(series[2]).toMatchObject({ expenseMinor: 1_000_000, savingsMinor: -1_000_000 });
  });

  it('breakdown by category and account with shares', () => {
    expect(breakdown(rows, 'expense', 'category', 'INR', rates).map((b) => [b.label, b.totalMinor, b.shareBasisPoints])).toEqual([
      ['Food', 683_000, 6306],
      ['Bills', 400_000, 3693],
    ]);
    expect(breakdown(rows, 'expense', 'account', 'INR', rates).map((b) => b.label)).toEqual(['HDFC', 'Cash']);
  });

  it('periods: custom ranges pick buckets; previous period of a month is the previous month', () => {
    expect(periodRange({ kind: 'custom', from: '2026-01-01', to: '2026-12-31' }, '2026-12-20').bucket).toBe('month');
    expect(previousRange(periodRange({ kind: 'month' }, '2026-01-15'))).toMatchObject({ from: '2025-12-01', to: '2025-12-31' });
    expect(previousRange({ from: '2026-12-11', to: '2026-12-20', bucket: 'day' })).toMatchObject({ from: '2026-12-01', to: '2026-12-10' });
    expect(previousRange(periodRange({ kind: 'all' }, '2026-12-20'))).toBeNull();
    expect(changeBasisPoints(150, 100)).toBe(5000);
    expect(changeBasisPoints(50, 100)).toBe(-5000);
    expect(changeBasisPoints(50, 0)).toBeNull();
  });
});
