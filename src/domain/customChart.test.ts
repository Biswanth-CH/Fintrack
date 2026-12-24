import { describe, expect, it } from 'vitest';
import { axesFor, buildChart, FIRST_SHAPE, measuresFor, reshape, type ReportRow } from './customChart';

const row = (key: string | null, kind: ReportRow['kind'], totalMinor: number, patch: Partial<ReportRow> = {}): ReportRow => ({ key, label: key, icon: null, kind, currency: 'INR', count: 1, totalMinor, ...patch });

describe('custom report as a chart', () => {
  it('asks only for what goes together', () => {
    expect(axesFor('pie', true)).toEqual(['category', 'subcategory', 'description', 'account', 'method', 'type']);
    expect(axesFor('bar', false)).not.toContain('subcategory');
    expect(measuresFor('month')).toContain('both');
    expect(measuresFor('category')).not.toContain('both');
    expect(measuresFor('type')).toEqual(['count']);
  });
  it('keeps choices that still make sense, and changes the others', () => {
    const line = reshape({ ...FIRST_SHAPE, type: 'line' }, { y: 'both' }, false);
    expect(reshape(line, { type: 'bar' }, false)).toEqual({ type: 'bar', x: 'month', y: 'both' });
    expect(reshape(line, { type: 'pie' }, false)).toEqual({ type: 'pie', x: 'category', y: 'expense' });
    expect(reshape({ type: 'pie', x: 'subcategory', y: 'income' }, {}, false)).toEqual({ type: 'pie', x: 'category', y: 'income' });
  });
  it('adds days up to weeks, months and years, with zero in between', () => {
    const rows = [row('2026-01-31', 'expense', 100), row('2026-01-02', 'expense', 50), row('2026-03-01', 'income', 700), row('2026-03-05', 'transfer', 999)];
    const months = buildChart(rows, { type: 'bar', x: 'month', y: 'both' }, 'INR', [], 1);
    expect(months).toMatchObject({ ok: true, points: [{ key: '2026-01-01', values: { expense: 150, income: 0 } }, { key: '2026-02-01', values: { expense: 0, income: 0 } }, { key: '2026-03-01', values: { expense: 0, income: 700 } }] });
    const count = buildChart(rows, { type: 'line', x: 'year', y: 'count' }, 'INR', [], 1);
    expect(count).toMatchObject({ points: [{ key: '2026-01-01', values: { count: 4 } }] });
    const weeks = buildChart(rows.slice(0, 2), { type: 'bar', x: 'week', y: 'expense' }, 'INR', [], 1);
    expect(weeks.ok && weeks.points?.map((point) => point.key)).toEqual(['2025-12-29', '2026-01-05', '2026-01-12', '2026-01-19', '2026-01-26']);
  });
  it('adds one description up over its subcategories, and keeps the word none apart from none', () => {
    const rows = [row('milk', 'expense', 100, { subcategoryId: 'a' }), row('milk', 'expense', 50, { subcategoryId: null }), row('none', 'expense', 30), row(null, 'expense', 20)];
    const chart = buildChart(rows, { type: 'bar', x: 'description', y: 'expense' }, 'INR', [], 1);
    expect(chart.ok && chart.items?.map(({ label, totalMinor }) => [label, totalMinor])).toEqual([['milk', 150], ['none', 30], ['No description', 20]]);
  });
  it('refuses more days than a chart can show', () => {
    const rows = [row('2026-01-01', 'expense', 1), row('2026-06-01', 'expense', 1)];
    expect(buildChart(rows, { type: 'bar', x: 'day', y: 'expense' }, 'INR', [], 1).ok).toBe(false);
    expect(buildChart(rows, { type: 'line', x: 'day', y: 'expense' }, 'INR', [], 1).ok).toBe(true);
  });
  it('splits by group, largest first, with names and shares, and says which currency has no rate', () => {
    const rows = [row('a', 'expense', 100, { label: 'Food' }), row('b', 'expense', 300, { label: 'Bills' }), row('b', 'income', 900), row('a', 'expense', 5, { currency: 'USD' }), row(null, 'expense', 100, { label: null })];
    const pie = buildChart(rows, { type: 'pie', x: 'category', y: 'expense' }, 'INR', [], 1);
    expect(pie).toMatchObject({ missingCurrencies: ['USD'], items: [{ label: 'Bills', totalMinor: 300, shareBasisPoints: 6000 }, { label: 'Food', totalMinor: 100 }, { label: 'No category', totalMinor: 100 }] });
    const types = buildChart([row('transfer', 'transfer', 5, { count: 3 })], { type: 'pie', x: 'type', y: 'count' }, 'INR', [], 1);
    expect(types).toMatchObject({ missingCurrencies: [], items: [{ label: 'Transfer', totalMinor: 3 }] });
  });
});
