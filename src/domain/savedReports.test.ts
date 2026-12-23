import { describe, expect, it } from 'vitest';
import { newCondition } from './customQuery';
import { normalizeSavedReports, restoreReport, withSavedReport, type SavedReport } from './savedReports';

const report: SavedReport = {
  id: 'r1',
  name: 'Food and fuel',
  shape: { type: 'pie', x: 'subcategory', y: 'expense' },
  conditions: [{ ...newCondition('1', 'category'), values: ['food', 'fuel'] }, { ...newCondition('2', 'subcategory'), values: ['snacks'] }, { ...newCondition('3', 'date'), from: '2026-12-01', to: '2026-12-31' }],
};
const all = { categoryIds: ['food', 'fuel'], accountIds: [], subcategories: [{ id: 'snacks', categoryId: 'food' }], withSubcategories: true };

describe('saved reports', () => {
  it('come back as they were saved', () => {
    expect(normalizeSavedReports(JSON.parse(JSON.stringify([report])))).toEqual([report]);
    expect(restoreReport(report, all)).toEqual({ shape: report.shape, conditions: report.conditions, changed: false });
  });
  it('drops one that can not be read whole, rather than finding more than it was made for', () => {
    expect(normalizeSavedReports([{ ...report, conditions: [...report.conditions, { id: 'x', kind: 'nonsense' }] }, { ...report, name: ' ' }, null, 'x'])).toEqual([]);
    expect(normalizeSavedReports([{ ...report, shape: { type: 'pie', x: 'month', y: 'both' } }])[0]?.shape).toEqual({ type: 'pie', x: 'category', y: 'expense' });
    expect(normalizeSavedReports({})).toEqual([]);
  });
  it('adds, replaces in place, and refuses what does not fit', () => {
    const two = withSavedReport([report], { ...report, id: 'r2', name: 'Two' })!;
    expect(withSavedReport(two, { ...report, name: 'New name' })?.map((each) => each.name)).toEqual(['New name', 'Two']);
    const big = { ...report, conditions: [{ ...newCondition('1', 'category'), values: Array.from({ length: 200 }, (_, i) => `${i}`.padStart(36, '0')) }] };
    let reports: SavedReport[] | null = [];
    let count = 0;
    while (reports && count < 40) reports = withSavedReport(reports, { ...big, id: `b${(count += 1)}` });
    expect(reports).toBeNull();
    expect(count).toBeLessThan(5);
  });
  it('says when something in it is gone, moved or switched off', () => {
    expect(restoreReport(report, { ...all, categoryIds: ['food'] })).toMatchObject({ changed: true, conditions: [{ values: ['food'] }, { values: ['snacks'] }, {}] });
    expect(restoreReport(report, { ...all, subcategories: [{ id: 'snacks', categoryId: 'other' }] }).changed).toBe(true);
    const off = restoreReport(report, { ...all, subcategories: [], withSubcategories: false });
    expect(off).toMatchObject({ changed: true, shape: { x: 'category' } });
    expect(off.conditions.map((each) => each.kind)).toEqual(['category', 'date']);
  });
});
