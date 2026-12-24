import { describe, expect, it } from 'vitest';
import type { Category, CategoryBudget, RecurringSchedule, SavingsGoal, SummaryRow } from '../types/finance';
import { breakdown, changeBasisPoints, periodRange, previousRange, rowsOfDay, summarize, timeSeries, topSlices } from './analytics';
import type { AccountWithBalance, RateQuote } from './ledger';
import {
  budgetLimit,
  budgetLines,
  budgetOverview,
  budgetStatus,
  cardSummary,
  firstIndexOnOrAfter,
  followGoals,
  followProblem,
  goalCheers,
  goalProgress,
  goalsOverview,
  nextDueDate,
  occurrence,
  recurringOverview,
  upcomingRuns,
  validateCardPayment, billDueThisMonth, leftOnBill } from './plans';
import type { CreditCardDetails } from '../types/finance';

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

  it('joins grouped categories into one line with its own limit', () => {
    const categories = [category('food', 'Food'), category('bills', 'Bills'), category('fun', 'Fun')];
    const rows = [row('expense', 300_000), row('expense', 200_000, { categoryId: 'bills' }), row('expense', 1_000, { categoryId: 'fun' })];
    const group = { id: 'g', name: 'Living', icon: '', categoryIds: ['food', 'bills'], currency: 'INR', limitMinor: 1_000_000 };
    const lines = budgetLines(categories, [fixed('food', 100_000), fixed('fun', 5_000)], rows, 'INR', rates, [group]);
    expect(lines.map((l) => l.category.name)).toEqual(['Living', 'Food', 'Fun']);
    expect(lines[0]).toMatchObject({ spentMinor: 500_000, limitMinor: 1_000_000, usedBasisPoints: 5_000, status: 'ok' });
    expect(budgetOverview(lines, rows, 'INR', rates)).toMatchObject({ allocatedMinor: 1_005_000, spentMinor: 501_000 });
    // Food's own budget stands next to the group's and adds nothing to the totals.
    expect(lines[1]).toMatchObject({ limitMinor: 100_000, spentMinor: 300_000, status: 'over', within: { id: 'g', name: 'Living' } });
    // Without the group, or with Food taken out of it, that budget is still there.
    expect(budgetLines(categories, [fixed('food', 100_000)], rows, 'INR', rates, []).find((l) => l.category.id === 'food')).toMatchObject({ limitMinor: 100_000, spentMinor: 300_000 });
    expect(budgetOverview(budgetLines(categories, [fixed('food', 100_000)], rows, 'INR', rates, [{ ...group, categoryIds: ['bills', 'fun'] }]), rows, 'INR', rates)).toMatchObject({ allocatedMinor: 1_100_000, spentMinor: 501_000 });
    // Its categories are gone: the group shows nothing instead of an empty limit.
    expect(budgetLines([category('fun', 'Fun')], [], rows, 'INR', rates, [group])).toHaveLength(1);
  });
});

describe('goals that follow an account', () => {
  const account = (id: string, balanceMinor: number, more: object = {}) => ({ id, balanceMinor, currency: 'INR', kind: 'bank', archivedAt: null, ...more }) as AccountWithBalance;
  const goal = (id: string, accountId: string | null, more: object = {}) => ({ id, name: id, accountId, currency: 'INR', targetMinor: 550_000, savedMinor: 20_000, dueOn: null, ...more }) as SavingsGoal;

  it('goes up and down with the balance, never below nothing', () => {
    const at = (balance: number) => followGoals([goal('trip', 'bank')], [account('bank', balance)], ['trip'])[0]!;
    expect(goalProgress(at(500_000), '2026-12-23')).toMatchObject({ savedMinor: 500_000, remainingMinor: 50_000, achieved: false });
    expect(goalProgress(at(400_000), '2026-12-23')).toMatchObject({ savedMinor: 400_000, remainingMinor: 150_000 });
    expect(goalProgress(at(600_000), '2026-12-23')).toMatchObject({ percentBasisPoints: 10_000, remainingMinor: 0, achieved: true });
    expect(goalProgress(at(-5_000), '2026-12-23')).toMatchObject({ savedMinor: 0, percentBasisPoints: 0 });
    expect(at(500_000).byHandMinor).toBe(20_000);
  });

  it('keeps to what was added by hand without a usable account', () => {
    const saved = (accounts: AccountWithBalance[], following = ['trip']) => followGoals([goal('trip', 'bank')], accounts, following)[0]!;
    for (const shown of [saved([account('bank', 500_000)], []), saved([]), saved([account('bank', 500_000, { archivedAt: 'x' })]), saved([account('bank', 500_000, { currency: 'USD' })]), saved([account('bank', 500_000, { kind: 'credit_card' })])]) {
      expect(shown).toMatchObject({ savedMinor: 20_000, follows: null });
    }
  });

  it('lets one goal follow an account, so money counts once', () => {
    const shown = followGoals([goal('trip', 'bank'), goal('car', 'bank')], [account('bank', 500_000)], ['trip', 'car']);
    expect(shown.map((each) => each.savedMinor)).toEqual([500_000, 20_000]);
    expect(followProblem(account('bank', 0), 'car', 'INR', shown)).toContain('trip');
    expect(followProblem(account('bank', 0), 'trip', 'INR', shown)).toBeNull();
  });

  it('cheers once each time the target is reached', () => {
    const at = (balance: number, cheered: string[]) => goalCheers(followGoals([goal('trip', 'bank')], [account('bank', balance)], ['trip']), cheered);
    expect(at(600_000, [])).toMatchObject({ reached: [{ id: 'trip' }], cheeredIds: ['trip'] });
    expect(at(700_000, ['trip'])).toEqual({ reached: [], cheeredIds: ['trip'] });
    expect(at(400_000, ['trip'])).toEqual({ reached: [], cheeredIds: [] });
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
    expect(periodRange({ kind: 'day', on: '2026-12-01' }, '2026-12-20')).toEqual({ from: '2026-12-01', to: '2026-12-01', bucket: 'day' });
    expect(previousRange(periodRange({ kind: 'day', on: '2026-12-01' }, '2026-12-20'))).toMatchObject({ from: '2026-11-30', to: '2026-11-30' });
    expect(previousRange(periodRange({ kind: 'all' }, '2026-12-20'))).toBeNull();
    expect(changeBasisPoints(150, 100)).toBe(5000);
    expect(changeBasisPoints(50, 100)).toBe(-5000);
    expect(changeBasisPoints(50, 0)).toBeNull();
  });
});

describe('summaries on Home and in Analytics', () => {
  const goal = (id: string, savedMinor: number, targetMinor: number): SavingsGoal => ({ ...meta, id, name: id, currency: 'INR', targetMinor, dueOn: null, accountId: null, notes: '', achievedAt: null, savedMinor });
  const schedule = (id: string, kind: 'income' | 'expense', nextRunOn: string | null, status: RecurringSchedule['status'] = 'active') => ({ id, kind, nextRunOn, status }) as RecurringSchedule;

  it('adds goals up without letting an overfull goal hide an unfinished one', () => {
    const overview = goalsOverview([goal('a', 15000, 10000), goal('b', 0, 10000)], 'INR', []);
    expect(overview).toMatchObject({ savedMinor: 15000, targetMinor: 20000, percentBasisPoints: 5000, achieved: 1 });
    expect(goalsOverview([], 'INR', []).percentBasisPoints).toBe(0);
  });

  it('finds the next active schedule and counts each direction', () => {
    const overview = recurringOverview([schedule('rent', 'expense', '2026-12-28'), schedule('pay', 'income', '2027-01-01'), schedule('old', 'expense', '2026-12-01', 'paused')]);
    expect(overview.next?.id).toBe('rent');
    expect(overview).toMatchObject({ incomeCount: 1, paymentCount: 1 });
  });

  it('folds small slices into Other and keeps the total', () => {
    const items = [50, 30, 10, 6, 4].map((totalMinor, i) => ({ key: `k${i}`, label: `L${i}`, icon: null, totalMinor, shareBasisPoints: totalMinor * 100 }));
    const slices = topSlices(items, 3);
    expect(slices.map((s) => s.totalMinor)).toEqual([50, 30, 10, 10]);
    expect(slices[3]).toMatchObject({ key: 'other', shareBasisPoints: 1000 });
    expect(topSlices(items, 4)).toHaveLength(5);
  });

  it('reads one day', () => {
    const rows = [row('expense', 100), row('expense', 300, { accountId: 'amex', accountKind: 'credit_card' }), row('expense', 50, { bucket: '2026-12-06' }), row('income', 900)];
    expect(rowsOfDay(rows, '2026-12-06').map((r) => r.totalMinor)).toEqual([50]);
  });
});

describe('card bill due this month', () => {
  const card = (statementDay: number | null, dueDay: number | null) => ({ accountId: 'c', creditLimitMinor: 0, statementDay, dueDay, notes: '' }) as unknown as CreditCardDetails;

  it('takes the last statement before the due date', () => {
    expect(billDueThisMonth(card(5, 22), '2026-12-10')).toEqual({ statementOn: '2026-12-05', dueOn: '2026-12-22' });
    expect(billDueThisMonth(card(20, 8), '2026-12-10')).toEqual({ statementOn: '2026-11-20', dueOn: '2026-12-08' });
    expect(billDueThisMonth(card(20, 8), '2027-01-02')).toEqual({ statementOn: '2026-12-20', dueOn: '2027-01-08' });
    expect(billDueThisMonth(card(31, 31), '2027-02-10')).toEqual({ statementOn: '2027-01-31', dueOn: '2027-02-28' });
  });

  it('is unknown without both days', () => {
    expect(billDueThisMonth(card(null, 8), '2026-12-10')).toBeNull();
    expect(billDueThisMonth(card(5, null), '2026-12-10')).toBeNull();
    expect(billDueThisMonth(undefined, '2026-12-10')).toBeNull();
  });

  it('leaves purchases after the statement for the next bill', () => {
    expect(leftOnBill(100_00, 30_00)).toBe(70_00);
    expect(leftOnBill(20_00, 30_00)).toBe(0);
  });
});
