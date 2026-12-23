import { describe, expect, it } from 'vitest';
import { buildFilters, crossesMidnight, isTurned, newCondition, nextSort, openKinds, settled, withCondition, withoutStrays, type Condition } from './customQuery';

const one = (id: string, kind: Condition['kind'], patch: Partial<Condition> = {}): Condition => ({ ...newCondition(id, kind), ...patch });

describe('custom report', () => {
  it('puts the conditions together: any of one kind, all of different kinds', () => {
    const built = buildFilters([one('1', 'category', { values: ['food', 'bills'] }), one('3', 'type', { values: ['income', 'transfer'] }), one('4', 'amount', { from: '100', to: '2500.50' })], 'INR');
    expect(built).toEqual({ ok: true, filters: { category: ['food', 'bills'], type: ['income', 'transfer', 'card_payment'], amount: [{ from: '100.00', to: '2500.50' }] } });
    expect(buildFilters([], 'INR')).toEqual({ ok: true, filters: {} });
  });
  it('takes a range with one end, both ends the same, and a time past midnight', () => {
    expect(buildFilters([one('1', 'amount', { from: '20', to: '20' }), one('2', 'date', { from: '2026-12-10', to: '2026-12-10' }), one('3', 'date', { to: '2026-01-01' }), one('4', 'time', { from: '22:00', to: '06:00' })], 'INR')).toEqual({
      ok: true,
      filters: { amount: [{ from: '20.00', to: '20.00' }], date: [{ from: '2026-12-10', to: '2026-12-10' }, { from: null, to: '2026-01-01' }], time: [{ from: '22:00', to: '06:00' }] },
    });
  });
  it('does not take a range that ends before it starts', () => {
    const turned = one('1', 'amount', { from: '500', to: '20' });
    expect([isTurned(turned, 'INR'), isTurned({ ...turned, to: '500' }, 'INR'), isTurned({ ...turned, exact: true }, 'INR')]).toEqual([true, false, false]);
    expect(buildFilters([turned, one('2', 'date', { from: '2026-12-15', to: '2026-12-12' })], 'INR')).toEqual({ ok: false, incomplete: ['1', '2'] });
    const range = one('3', 'date', { from: '2026-12-12', to: '2026-12-15' });
    expect(settled(range)).toEqual(range);
    expect(settled({ ...range, from: '2026-12-16' }).to).toBe('');
    expect([crossesMidnight(one('4', 'time', { from: '22:00', to: '02:00' })), crossesMidnight(one('4', 'time', { from: '02:00', to: '02:00' }))]).toEqual([true, false]);
  });
  it('takes one exact value as well as a range, and joins several', () => {
    const day = one('1', 'date', { exact: true, from: '2026-12-15', to: '2026-12-20' });
    expect(buildFilters([day, one('2', 'date', { from: '2026-12-01', to: '2026-12-03' }), one('3', 'amount', { exact: true, from: '99' }), one('4', 'time', { exact: true, from: '18:30' })], 'INR')).toEqual({
      ok: true,
      filters: { date: [{ from: '2026-12-15', to: '2026-12-15' }, { from: '2026-12-01', to: '2026-12-03' }], amount: [{ from: '99.00', to: '99.00' }], time: [{ from: '18:30', to: '18:30' }] },
    });
    expect(buildFilters([one('1', 'date', { exact: true, to: '2026-12-20' })], 'INR').ok).toBe(false);
  });
  it('offers a list once, and a range again', () => {
    const open = openKinds([one('1', 'category'), one('2', 'date')], false);
    expect(open).not.toContain('category');
    expect(open).not.toContain('subcategory');
    expect(open).toContain('date');
  });
  it('says which conditions are not filled in', () => {
    expect(buildFilters([one('1', 'category'), one('2', 'amount'), one('3', 'amount', { from: '.' }), one('4', 'type', { values: ['income'] })], 'INR')).toEqual({ ok: false, incomplete: ['1', '2', '3'] });
  });
  it('sorts by one column at a time and turns round on a second tap', () => {
    const byAmount = nextSort({ column: 'date', descending: true }, 'amount');
    expect(byAmount).toEqual({ column: 'amount', descending: true });
    expect(nextSort(byAmount, 'amount')).toEqual({ column: 'amount', descending: false });
    expect(nextSort(byAmount, 'category')).toEqual({ column: 'category', descending: false });
  });
  it('keeps conditions of one kind together, and a subcategory only with its category', () => {
    const list = withCondition([one('1', 'date'), one('2', 'category', { values: ['food', 'bills'] })], one('3', 'date'));
    expect(list.map((each) => each.id)).toEqual(['1', '3', '2']);
    const subs = [{ id: 's', categoryId: 'food' }, { id: 't', categoryId: 'bills' }, { id: 'u', categoryId: 'home' }];
    const sub = one('4', 'subcategory', { values: ['s', 't'] });
    expect(withoutStrays([...list, sub], subs)[3]?.values).toEqual(['s', 't']);
    expect(withoutStrays([one('2', 'category', { values: ['bills'] }), sub], subs)[1]?.values).toEqual(['t']);
    expect(withoutStrays([one('2', 'category', { values: ['other'] }), sub], subs).map((each) => each.id)).toEqual(['2']);
  });
});
