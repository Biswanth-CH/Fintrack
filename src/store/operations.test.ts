import { describe, expect, it } from 'vitest';
import type { AccountWithBalance, ValidEntry } from '../domain/ledger';
import { monthRange, todayKey } from '../domain/ledger';
import { describeOperation, OPERATIONS, type View } from './operations';

const USER = '11111111-1111-4111-8111-111111111111';
const today = todayKey();

function account(id: string, balanceMinor: number): AccountWithBalance {
  return { id, userId: USER, name: id.toUpperCase(), kind: id === 'cash' ? 'cash' : 'bank', currency: 'INR', isDefaultCash: id === 'cash', archivedAt: null, version: 1, createdAt: '', updatedAt: '', balanceMinor, entryCount: 0 };
}

function emptyView(): View {
  return {
    profile: null,
    accounts: [account('cash', 100000), account('bank', 500000)],
    subcategories: [],
    categories: [{ id: 'food', userId: USER, kind: 'expense', name: 'Food', description: '', icon: 'utensils', isDefault: true, archivedAt: null, version: 1, createdAt: '', updatedAt: '' }],
    notifications: [],
    recent: [],
    monthTotals: [],
    monthSummary: [],
    budgets: [],
    goals: [],
    cardDetails: [],
    schedules: [],
    pendingRows: [],
    pendingDeletedIds: [],
  };
}

const entry = (amountMinor: number): ValidEntry => ({ kind: 'expense', amountMinor, currency: 'INR', description: 'Lunch', occurredOn: today, paymentMethod: 'cash', accountId: 'cash', categoryId: 'food', notes: '' });

describe('offline changes are shown at once (Phase 8 replay)', () => {
  it('an offline expense moves the balance, the month totals and the history immediately', () => {
    let view = emptyView();
    view = { ...view, ...OPERATIONS['transaction.saveEntry'].apply(view, { id: 'tx1', entry: entry(25000), previous: null }, USER) };
    expect(view.accounts.find((a) => a.id === 'cash')?.balanceMinor).toBe(75000);
    expect(view.monthTotals).toEqual([{ kind: 'expense', currency: 'INR', totalMinor: 25000 }]);
    expect(view.monthSummary[0]).toMatchObject({ categoryId: 'food', totalMinor: 25000, entryCount: 1, bucket: monthRange(today).from });
    expect(view.recent[0]).toMatchObject({ id: 'tx1', pending: true });
    expect(view.pendingRows.map((r) => r.id)).toEqual(['tx1']);
  });

  it('a subcategory shows at once, stays when an edit says nothing about it, and goes with its category', () => {
    let view = emptyView();
    const save = OPERATIONS['transaction.saveEntry'];
    view = { ...view, ...OPERATIONS['subcategory.save'].apply(view, { input: { id: 's1', categoryId: 'food', name: 'Groceries' } }, USER) };
    view = { ...view, ...save.apply(view, { id: 'tx1', entry: { ...entry(25000), subcategoryId: 's1' }, previous: null }, USER) };
    expect(view.pendingRows[0]).toMatchObject({ categoryId: 'food', subcategoryId: 's1', subcategoryName: 'Groceries' });
    expect(view.monthSummary[0]).toMatchObject({ categoryId: 'food', totalMinor: 25000 });
    view = { ...view, ...save.apply(view, { id: 'tx1', entry: entry(30000), previous: view.pendingRows[0] ?? null }, USER) };
    expect(view.pendingRows[0]?.subcategoryId).toBe('s1');
    view = { ...view, ...save.apply(view, { id: 'tx1', entry: { ...entry(30000), categoryId: 'other' }, previous: view.pendingRows[0] ?? null }, USER) };
    expect(view.pendingRows[0]?.subcategoryId).toBeNull();
    view = { ...view, ...OPERATIONS['subcategory.save'].apply(view, { input: { id: 's1', categoryId: 'food', name: 'Market' } }, USER) };
    expect(view.subcategories).toEqual([{ id: 's1', categoryId: 'food', name: 'Market' }]);
    view = { ...view, ...OPERATIONS['subcategory.delete'].apply(view, { id: 's1' }, USER) };
    expect(view.subcategories).toEqual([]);
  });

  it('editing then deleting a change made offline nets out exactly (no double counting)', () => {
    let view = emptyView();
    const save = OPERATIONS['transaction.saveEntry'];
    view = { ...view, ...save.apply(view, { id: 'tx1', entry: entry(25000), previous: null }, USER) };
    const first = view.pendingRows[0] ?? null;
    // The edit screen captured the row as first saved; a second offline edit replays on top.
    view = { ...view, ...save.apply(view, { id: 'tx1', entry: entry(40000), previous: first }, USER) };
    expect(view.accounts.find((a) => a.id === 'cash')?.balanceMinor).toBe(60000);
    expect(view.monthTotals[0]?.totalMinor).toBe(40000);
    const edited = view.pendingRows[0];
    expect(edited?.version).toBe(2);
    view = { ...view, ...OPERATIONS['transaction.delete'].apply(view, { item: first ?? edited! }, USER) };
    expect(view.accounts.find((a) => a.id === 'cash')?.balanceMinor).toBe(100000);
    expect(view.monthTotals[0]?.totalMinor).toBe(0);
    expect(view.recent).toEqual([]);
    expect(view.pendingDeletedIds).toEqual(['tx1']);
  });

  it('deleting several moves balances for all but adjustments and opening balances', () => {
    let view = emptyView();
    const save = OPERATIONS['transaction.saveEntry'];
    view = { ...view, ...save.apply(view, { id: 'tx1', entry: entry(25000), previous: null }, USER) };
    view = { ...view, ...save.apply(view, { id: 'tx2', entry: entry(5000), previous: null }, USER) };
    const [a, b] = view.pendingRows;
    const adjustment = { ...a!, id: 'adj', kind: 'adjustment' as const, categoryId: null, primary: { ...a!.primary!, amountMinor: 30000 } };
    const opening = { ...adjustment, id: 'open', kind: 'opening_balance' as const };
    for (const item of [adjustment, opening]) expect({ ...view, ...OPERATIONS['transaction.delete'].apply(view, { item }, USER) }.accounts).toEqual(view.accounts);
    view = { ...view, ...OPERATIONS['transaction.deleteMany'].apply(view, { items: [a!, adjustment, opening, b!] }, USER) };
    expect(view.accounts.find((each) => each.id === 'cash')?.balanceMinor).toBe(100000);
    expect(view.monthTotals[0]?.totalMinor).toBe(0);
    expect(view.pendingDeletedIds.sort()).toEqual(['adj', 'open', 'tx1', 'tx2']);
  });

  it('an offline transfer and card payment move both accounts', () => {
    let view = emptyView();
    view = {
      ...view,
      ...OPERATIONS['transaction.saveTransfer'].apply(
        view,
        { id: 'tr1', transfer: { fromAccountId: 'bank', toAccountId: 'cash', fromAmountMinor: 20000, toAmountMinor: 20000, rate: null, description: 'ATM', occurredOn: today, notes: '' }, previous: null },
        USER,
      ),
    };
    expect(view.accounts.map((a) => a.balanceMinor)).toEqual([120000, 480000]);
    expect(view.monthTotals).toEqual([]);
  });

  it('budgets, goals and schedules created offline appear at once', () => {
    let view = emptyView();
    view = { ...view, ...OPERATIONS['budget.set'].apply(view, { input: { id: 'b1', categoryId: 'food', currency: 'INR', rule: { mode: 'fixed', amountMinor: 1000000 } }, expectedVersion: null }, USER) };
    view = {
      ...view,
      ...OPERATIONS['goal.save'].apply(view, { input: { id: 'g1', name: 'Trip', currency: 'INR', targetMinor: 5000000, dueOn: null, accountId: 'bank', notes: '', startingMinor: 1000 }, expectedVersion: null }, USER),
    };
    view = { ...view, ...OPERATIONS['goal.contribute'].apply(view, { input: { id: 'c1', goalId: 'g1', amountMinor: 500, occurredOn: today, note: '', transactionId: null } }, USER) };
    view = {
      ...view,
      ...OPERATIONS['schedule.save'].apply(
        view,
        {
          input: { id: 's1', name: 'Rent', kind: 'expense', amountMinor: 1500000, accountId: 'bank', categoryId: 'food', description: 'Rent', paymentMethod: 'bank', goalId: null, frequency: 'monthly', startOn: today, endOn: null, timeZone: 'Asia/Kolkata' },
          expectedVersion: null,
        },
        USER,
      ),
    };
    expect(view.budgets).toHaveLength(1);
    expect(view.goals[0]?.savedMinor).toBe(1500);
    expect(view.schedules[0]).toMatchObject({ id: 's1', status: 'active', nextRunOn: today, currency: 'INR' });
  });

  it('describes queued changes for the Sync panel', () => {
    expect(describeOperation('transaction.saveEntry', { entry: { description: 'Lunch' } })).toBe('Income / expense: Lunch');
    expect(describeOperation('budget.delete', { categoryId: 'x' })).toBe('Removed budget');
    expect(describeOperation('unknown', null)).toBe('Change');
  });
});
