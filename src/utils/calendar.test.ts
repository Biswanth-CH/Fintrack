import { describe, expect, it } from 'vitest';
import { periodRange, previousRange } from '../domain/analytics';
import { cardGradient } from './cardColor';
import { monthCells, shiftMonth, weekRange } from './calendar';
import { contrastRatio } from './themeColor';

describe('calendar', () => {
  it('lays a month out in weeks from the chosen first day', () => {
    // 1 December 2026 is a Tuesday.
    expect(monthCells({ year: 2026, month: 12 }, 1).slice(0, 3)).toEqual([null, '2026-12-01', '2026-12-02']);
    expect(monthCells({ year: 2026, month: 12 }, 0).slice(0, 3)).toEqual([null, null, '2026-12-01']);
    expect(monthCells({ year: 2028, month: 2 }, 1).pop()).toBe('2028-02-29');
  });

  it('steps over the ends of a year', () => {
    expect(shiftMonth({ year: 2026, month: 12 }, 1)).toEqual({ year: 2027, month: 1 });
    expect(shiftMonth({ year: 2026, month: 1 }, -1)).toEqual({ year: 2025, month: 12 });
  });

  it('finds the week a day is in', () => {
    expect(weekRange('2026-12-22', 1)).toEqual({ from: '2026-12-21', to: '2026-12-27' });
    expect(weekRange('2026-12-27', 1)).toEqual({ from: '2026-12-21', to: '2026-12-27' });
    expect(weekRange('2026-12-27', 0)).toEqual({ from: '2026-12-27', to: '2027-01-02' });
  });
});

describe('analytics periods', () => {
  it('covers this week and this year, and what each is compared with', () => {
    const week = periodRange({ kind: 'week' }, '2026-12-22', 1);
    expect(week).toEqual({ from: '2026-12-21', to: '2026-12-27', bucket: 'day' });
    expect(previousRange(week)).toEqual({ from: '2026-12-14', to: '2026-12-20', bucket: 'day' });
    const year = periodRange({ kind: 'year' }, '2028-06-01');
    expect(year).toEqual({ from: '2028-01-01', to: '2028-12-31', bucket: 'month' });
    expect(previousRange(year)).toEqual({ from: '2027-01-01', to: '2027-12-31', bucket: 'month' });
  });
});

describe('card colours', () => {
  it('text stays readable on any colour someone picks', () => {
    for (const hex of ['#000000', '#FFFFFF', '#FFFF00', '#777777', '#3B82F6', '#F2C14E', '#FF0000']) {
      const { from, to, ink } = cardGradient(hex);
      expect(contrastRatio(ink, from)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(ink, to)).toBeGreaterThanOrEqual(4.5);
    }
  });
});
