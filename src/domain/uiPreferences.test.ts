import { describe, expect, it } from 'vitest';
import { moveItem, rubberBand, swipeRest } from '../utils/motion';
import { accountsInTotal, arrangeCards, changedPreferences, chartKind, DEFAULT_UI_PREFERENCES, mergePreferences, normalizeUiPreferences, orderIds, rankCategories, reorderWithin, suggestDescriptions, withAccountStyle, withBudgetGroup, withChartKind, withoutCategory } from './uiPreferences';

it('shows three budgets on Home until a number or all is chosen', () => {
  const rows = (homeBudgetRows?: unknown) => normalizeUiPreferences({ homeBudgetRows }).homeBudgetRows;
  expect([rows(), rows(0), rows('5'), rows(99), rows(2.5)]).toEqual([3, 3, 3, 3, 3]);
  expect([rows(1), rows(10), rows('all')]).toEqual([1, 10, 'all']);
});

describe('preferences on several devices', () => {
  const local = { ...DEFAULT_UI_PREFERENCES, pieCharts: ['income.source'], excludedAccountIds: ['a'] };

  it('knows which settings changed', () => {
    expect(changedPreferences(DEFAULT_UI_PREFERENCES, local)).toEqual(['excludedAccountIds', 'pieCharts']);
    expect(changedPreferences(local, { ...local })).toEqual([]);
  });

  it('takes the server’s settings but keeps the ones not saved yet', () => {
    const merged = mergePreferences(local, { pieCharts: [], excludedAccountIds: ['b'], home: { order: ['x'], hidden: [] } }, ['pieCharts']);
    expect(merged.pieCharts).toEqual(['income.source']);
    expect(merged.excludedAccountIds).toEqual(['b']);
    expect(merged.home.order).toEqual(['x']);
  });

  it('keeps this device’s value for settings the server has never seen', () => {
    expect(mergePreferences(local, {}, [])).toEqual(local);
  });
});

describe('screen preferences', () => {
  it('starts every chart with bars, whatever the old shared switch said', () => {
    expect(normalizeUiPreferences({ categoryChart: 'pie' }).pieCharts).toEqual([]);
  });

  it('reads damaged or older data without failing', () => {
    expect(normalizeUiPreferences(null)).toEqual(DEFAULT_UI_PREFERENCES);
    expect(normalizeUiPreferences({ profile: { order: ['b'], hidden: ['a'] } }).profile).toEqual({ order: ['b'], hidden: ['a'] });
    expect(normalizeUiPreferences({ home: { order: ['a', 3, 'a'], hidden: 'x' }, pieCharts: ['a'], extra: 1 })).toEqual({ ...DEFAULT_UI_PREFERENCES, home: { order: ['a'], hidden: [] }, pieCharts: ['a'] });
  });

  it('keeps a card’s look, and never more than four digits of its number', () => {
    const styles = withAccountStyle({}, 'a', { color: '#3b82f6', owner: '  Asha Rao ', last4: '4821', bank: ' SBI ' });
    expect(styles).toEqual({ a: { color: '#3B82F6', owner: 'Asha Rao', last4: '4821', bank: 'SBI' } });
    expect(withAccountStyle(styles, 'b', { color: 'red', owner: '', last4: '4111111111111111', bank: '' })).toEqual(styles);
    expect(withAccountStyle(styles, 'a', { color: null, owner: '', last4: '', bank: '' })).toEqual({});
    expect(normalizeUiPreferences({ accountStyles: ['x'] }).accountStyles).toEqual({});
  });

  it('keeps a category in one budget group only, and drops damaged groups', () => {
    const living = { id: 'g1', name: 'Living', icon: 'letter-l', categoryIds: ['food', 'bills'], currency: 'INR', limitMinor: 500 };
    const groups = withBudgetGroup([], living);
    expect(groups).toEqual([living]);
    const next = withBudgetGroup(groups, { ...living, id: 'g2', name: 'Fun', categoryIds: ['bills', 'fun'] });
    expect(next.map((g) => g.categoryIds)).toEqual([['food'], ['bills', 'fun']]);
    expect(withBudgetGroup(next, { ...living, limitMinor: 900 })).toHaveLength(1 + 1);
    expect(normalizeUiPreferences({ budgetGroups: [{ id: 'x' }, { ...living, limitMinor: 1.5 }, { ...living, categoryIds: [] }] }).budgetGroups).toEqual([]);
    expect(normalizeUiPreferences({ mutedTopics: ['goals', 'other'], hideBalances: 'yes' })).toMatchObject({ mutedTopics: ['goals'], hideBalances: false });
  });

  it('keeps the saved order and puts a new card where it belongs by default', () => {
    expect(orderIds(['a', 'b', 'c'], [])).toEqual(['a', 'b', 'c']);
    expect(orderIds(['a', 'new', 'b', 'c'], ['c', 'a', 'b', 'gone'])).toEqual(['c', 'a', 'new', 'b']);
  });

  it('hides and restores cards without losing their place', () => {
    expect(arrangeCards(['a', 'b', 'c'], { order: ['c', 'b', 'a'], hidden: ['b'] })).toEqual({ visible: ['c', 'a'], hidden: ['b'] });
    expect(reorderWithin(['c', 'b', 'a'], ['a', 'c'])).toEqual(['a', 'b', 'c']);
    expect(reorderWithin([], ['a', 'c'])).toEqual(['a', 'c']);
  });

  it('counts new accounts in the total and never counts cards or removed accounts', () => {
    const account = (id: string, kind = 'bank', archivedAt: string | null = null) => ({ id, kind, archivedAt });
    const list = [account('a'), account('b', 'cash'), account('card', 'credit_card'), account('old', 'bank', '2026-01-01')];
    expect(accountsInTotal(list, []).map((a) => a.id)).toEqual(['a', 'b']);
    expect(accountsInTotal(list, ['a', 'missing']).map((a) => a.id)).toEqual(['b']);
  });

  it('ranks often and recently used categories first', () => {
    const uses = [
      ...Array.from({ length: 3 }, () => ({ categoryId: 'old', occurredOn: '2026-06-01' })),
      { categoryId: 'recent', occurredOn: '2026-12-20' },
      { categoryId: null, occurredOn: '2026-12-20' },
    ];
    expect(rankCategories([{ id: 'none' }, { id: 'old' }, { id: 'recent' }], uses, '2026-12-22').map((c) => c.id)).toEqual(['recent', 'old', 'none']);
  });

  it('suggests earlier descriptions once each, best match first', () => {
    const history = ['Big coffee', 'Coffee beans', 'coffee beans', 'Rent', 'Coffee'].map((description, i) => ({ description, occurredOn: `2026-12-0${i + 1}` }));
    expect(suggestDescriptions('cof', history)).toEqual(['coffee beans', 'Coffee', 'Big coffee']);
    expect(suggestDescriptions('  ', history)).toEqual([]);
    expect(suggestDescriptions('Rent', history)).toEqual([]);
  });
});

describe('gesture maths', () => {
  it('rubber band resists more the further it is pulled, in both directions', () => {
    expect(rubberBand(0, 700)).toBe(0);
    expect(rubberBand(100, 700)).toBeLessThan(40);
    expect(rubberBand(200, 700)).toBeLessThan(2 * rubberBand(100, 700));
    expect(rubberBand(-100, 700)).toBeCloseTo(-rubberBand(100, 700));
  });

  it('a swiped row opens past half way or on a flick', () => {
    expect(swipeRest(-60, 0, 152)).toBe(0);
    expect(swipeRest(-90, 0, 152)).toBe(-152);
    expect(swipeRest(-60, -0.8, 152)).toBe(-152);
    expect(swipeRest(-90, 0.8, 152)).toBe(0);
    // A light flick that hardly moved it changes nothing.
    expect(swipeRest(-20, -0.8, 152)).toBe(0);
    expect(swipeRest(-140, 0.8, 152)).toBe(-152);
  });

  it('moves list items', () => {
    expect(moveItem(['a', 'b', 'c'], 0, 2)).toEqual(['b', 'c', 'a']);
    expect(moveItem(['a', 'b', 'c'], 2, 0)).toEqual(['c', 'a', 'b']);
  });
});

describe('how a chart is drawn', () => {
  it('is bars until chosen, and one thing at a time', () => {
    let kinds = { pieCharts: ['a'], lineCharts: [] as string[], barCharts: [] as string[] };
    expect([chartKind(kinds, 'a'), chartKind(kinds, 'b')]).toEqual(['pie', 'bar']);
    kinds = withChartKind(kinds, 'a', 'line');
    expect(kinds).toEqual({ pieCharts: [], lineCharts: ['a'], barCharts: [] });
    expect(withChartKind(kinds, 'a', 'bar')).toEqual({ pieCharts: [], lineCharts: [], barCharts: ['a'] });
  });
  it('is a line for income and expense, until bars are chosen', () => {
    expect(chartKind(DEFAULT_UI_PREFERENCES, 'income.source')).toBe('pie');
    expect(chartKind(withChartKind(DEFAULT_UI_PREFERENCES, 'income.source', 'bar'), 'income.source')).toBe('bar');
    expect(chartKind(withChartKind(DEFAULT_UI_PREFERENCES, 'income.source', 'line'), 'income.source')).toBe('line');
    expect(chartKind(DEFAULT_UI_PREFERENCES, 'overview.compare')).toBe('line');
    expect(chartKind(withChartKind(DEFAULT_UI_PREFERENCES, 'overview.compare', 'bar'), 'overview.compare')).toBe('bar');
  });
});

describe('subcategories', () => {
  it('are on for everyone, those with the older switch too, until switched off', () => {
    expect(DEFAULT_UI_PREFERENCES).toMatchObject({ subcategoriesOn: true });
    expect(normalizeUiPreferences({ subcategories: false })).toMatchObject({ subcategoriesOn: true });
    expect(normalizeUiPreferences({ subcategoriesOn: false })).toMatchObject({ subcategoriesOn: false });
  });
});

describe('settings after a category is deleted', () => {
  it('forgets it, and a group that held nothing else', () => {
    const group = (id: string, categoryIds: string[]) => ({ id, name: id, icon: '', categoryIds, currency: 'INR', limitMinor: 1 });
    const left = withoutCategory({ ...DEFAULT_UI_PREFERENCES, hiddenCategoryIds: ['a', 'b'], categoryOrder: ['b', 'a'], budgetGroups: [group('one', ['a']), group('two', ['a', 'b'])] }, 'a');
    expect(left).toEqual({ hiddenCategoryIds: ['b'], categoryOrder: ['b'], budgetGroups: [group('two', ['b'])] });
  });
});
