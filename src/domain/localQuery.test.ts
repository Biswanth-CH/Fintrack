import { describe, expect, it } from 'vitest';
import type { TransactionListItem } from '../types/finance';
import { matchesFilters, mergePending, queryLocal } from './localQuery';
import { DEFAULT_FILTERS, hiddenRecords, PAGE_SIZE } from './transactionQuery';

function row(id: string, patch: Partial<TransactionListItem> = {}): TransactionListItem {
  return {
    id,
    kind: 'expense',
    occurredOn: '2026-12-10',
    description: `Item ${id}`,
    notes: '',
    categoryId: 'food',
    categoryName: 'Food',
    categoryIcon: 'utensils',
    paymentMethod: 'cash',
    transferRate: null,
    version: 1,
    createdAt: `2026-12-10T10:00:${id.padStart(2, '0')}Z`,
    primary: { accountId: 'cash', accountName: 'Cash', amountMinor: -1000, currency: 'INR' },
    counter: null,
    ...patch,
  };
}

describe('offline history (Phase 8)', () => {
  it('applies the same filters offline as the server', () => {
    const lunch = row('1', { description: 'Team lunch' });
    const salary = row('2', { kind: 'income', categoryId: 'salary', description: 'Salary', primary: { accountId: 'bank', accountName: 'HDFC', amountMinor: 500000, currency: 'INR' } });
    const transfer = row('3', { kind: 'transfer', categoryId: null, categoryName: null, description: 'To savings' });
    expect(matchesFilters(lunch, { ...DEFAULT_FILTERS, search: 'LUNCH' })).toBe(true);
    expect(matchesFilters(salary, { ...DEFAULT_FILTERS, search: 'hdfc' })).toBe(true);
    expect(matchesFilters(lunch, { ...DEFAULT_FILTERS, type: 'income' })).toBe(false);
    expect(matchesFilters(transfer, { ...DEFAULT_FILTERS, type: 'transfer' })).toBe(true);
    expect(matchesFilters(lunch, { ...DEFAULT_FILTERS, from: '2026-12-11' })).toBe(false);
    expect(matchesFilters(lunch, { ...DEFAULT_FILTERS, categoryId: 'food' })).toBe(true);
  });

  it('leaves adjustments and opening balances out, or shows only them', () => {
    const adjustment = row('1', { kind: 'adjustment', categoryId: null });
    const opening = row('2', { kind: 'opening_balance', categoryId: null });
    const shown = (hideAdjustments: boolean, hideOpeningBalances: boolean) => [adjustment, opening, row('3')].filter((each) => matchesFilters(each, { ...DEFAULT_FILTERS, ...hiddenRecords({ hideAdjustments, hideOpeningBalances }) })).map((each) => each.id);
    expect([shown(false, false), shown(true, false), shown(false, true), shown(true, true)]).toEqual([['1', '2', '3'], ['2', '3'], ['1', '3'], ['3']]);
    expect([adjustment, opening, row('3')].map((each) => matchesFilters(each, { ...DEFAULT_FILTERS, only: 'opening_balance' }))).toEqual([false, true, false]);
  });

  it('filters by subcategory within its category, and finds one by name', () => {
    const market = row('1', { subcategoryId: 'groceries', subcategoryName: 'Groceries' });
    const inFood = { ...DEFAULT_FILTERS, categoryId: 'food', subcategoryId: 'groceries' };
    expect(matchesFilters(market, inFood)).toBe(true);
    expect(matchesFilters(row('2'), inFood)).toBe(false);
    expect(matchesFilters(row('2'), { ...DEFAULT_FILTERS, subcategoryId: 'groceries' })).toBe(true); // means nothing without a category
    expect(matchesFilters(market, { ...DEFAULT_FILTERS, search: 'grocer' })).toBe(true);
  });

  it('pages and sorts cached rows', () => {
    const items = Array.from({ length: PAGE_SIZE + 5 }, (_, i) => row(String(i + 1), { occurredOn: `2026-12-${String((i % 28) + 1).padStart(2, '0')}`, primary: { accountId: 'cash', accountName: 'Cash', amountMinor: -(i + 1) * 100, currency: 'INR' } }));
    const first = queryLocal(items, DEFAULT_FILTERS, 0);
    expect(first.items).toHaveLength(PAGE_SIZE);
    expect(first.hasMore).toBe(true);
    expect((first.items[0]?.occurredOn ?? '') >= (first.items[1]?.occurredOn ?? '')).toBe(true);
    expect(queryLocal(items, DEFAULT_FILTERS, 1).items).toHaveLength(5);
    const biggest = queryLocal(items, { ...DEFAULT_FILTERS, sort: 'amount_desc' }, 0).items[0];
    expect(biggest?.primary?.amountMinor).toBe(-(PAGE_SIZE + 5) * 100);
  });

  it('puts unsynced changes into a server list: new, edited and deleted rows', () => {
    const server = [row('1'), row('2'), row('3')];
    const edited = row('2', { description: 'Edited offline', pending: true });
    const added = row('9', { occurredOn: '2026-12-15', pending: true });
    const merged = mergePending(server, [edited, added], ['3'], DEFAULT_FILTERS, true);
    expect(merged.map((r) => r.id)).toEqual(['9', '2', '1']);
    expect(merged.find((r) => r.id === '2')?.description).toBe('Edited offline');
    expect(mergePending(server, [added], [], DEFAULT_FILTERS, false).map((r) => r.id)).not.toContain('9');
    expect(mergePending(server, [added], [], { ...DEFAULT_FILTERS, type: 'income' }, true)).toEqual([]);
  });
});
