import { describe, expect, it } from 'vitest';
import { targetOf } from '../../pages/NotificationsPage';
import { parseDay } from './EditCardModal';
import type { AppNotification } from '../../types/finance';
import { compactMoney } from '../charts/scale';
import { formatDateRange } from './format';
import { datesOf } from './CardDates';
import { describeRule, parseBudgetDraft } from './BudgetModal';

describe('dates of a card', () => {
  it('writes each day with its ending', () => {
    expect(formatDateRange('2026-12-01', '2026-12-31')).toBe('Dec 1st of 2026 - Dec 31st of 2026');
    expect(formatDateRange(null, null)).toBe('All time');
    expect(formatDateRange('2026-01-05', null)).toBe('From Jan 5th of 2026');
    const endings = Array.from({ length: 31 }, (_, index) => {
      const day = `2026-01-${String(index + 1).padStart(2, '0')}`;
      return formatDateRange(day, day).slice(4, -8);
    });
    expect(endings.filter((each) => !each.endsWith('th'))).toEqual(['1st', '2nd', '3rd', '21st', '22nd', '23rd', '31st']);
    expect(endings.slice(9, 14)).toEqual(['10th', '11th', '12th', '13th', '14th']);
  });
  it('says nothing for two stretches of time at once', () => {
    expect(datesOf({})).toEqual({ from: null, to: null });
    expect(datesOf({ date: [{ from: '2026-01-01', to: '2026-01-31' }, { from: '2026-03-01', to: '2026-03-31' }] })).toBeUndefined();
  });
});

const note = (entityType: AppNotification['entityType'], entityId: string | null): AppNotification => ({
  id: 'n',
  userId: 'u',
  kind: 'x',
  title: '',
  body: '',
  entityType,
  entityId,
  dedupeKey: 'k',
  readAt: null,
  createdAt: '2026-12-20T00:00:00Z',
});

describe('budget form', () => {
  it('parses a fixed amount or a percentage of income', () => {
    expect(parseBudgetDraft('fixed', '10,000', 'INR')).toEqual({ ok: true, rule: { mode: 'fixed', amountMinor: 1_000_000 } });
    expect(parseBudgetDraft('percent', '10', 'INR')).toEqual({ ok: true, rule: { mode: 'percent', basisPoints: 1000 } });
    expect(parseBudgetDraft('percent', '120', 'INR').ok).toBe(false);
    expect(parseBudgetDraft('fixed', '', 'INR').ok).toBe(false);
  });

  it('describes a budget as amount and share of monthly income', () => {
    expect(describeRule({ mode: 'fixed', amountMinor: 1_000_000 }, 'INR', 10_000_000)).toBe('₹10,000.00, 10% of monthly income');
    expect(describeRule({ mode: 'percent', basisPoints: 1000 }, 'INR', 10_000_000)).toMatch(/^₹10,000\.00, 10% of monthly income$/);
    expect(describeRule({ mode: 'fixed', amountMinor: 500_000 }, 'INR', 0)).toBe('₹5,000.00 fixed');
  });
});

describe('notification targets', () => {
  const accounts = [
    { id: 'bank', kind: 'bank', archivedAt: null },
    { id: 'card', kind: 'credit_card', archivedAt: null },
    { id: 'gone', kind: 'bank', archivedAt: '2026-12-01T00:00:00Z' },
  ];
  const ids = { goals: new Set(['g1']), schedules: new Set(['s1']) };
  it('opens the related page, and nothing for deleted items', () => {
    expect(targetOf(note('account', 'bank'), accounts, ids)).toEqual({ name: 'account', id: 'bank' });
    expect(targetOf(note('account', 'card'), accounts, ids)).toEqual({ name: 'card', id: 'card' });
    expect(targetOf(note('account', 'gone'), accounts, ids)).toBeNull();
    expect(targetOf(note('goal', 'g1'), accounts, ids)).toEqual({ name: 'goal', id: 'g1' });
    expect(targetOf(note('goal', 'g2'), accounts, ids)).toBeNull();
    expect(targetOf(note('budget', 'b'), accounts, ids)).toEqual({ name: 'budgets' });
    expect(targetOf(note('schedule', 's1'), accounts, ids)).toEqual({ name: 'schedule', id: 's1' });
    expect(targetOf(note('transaction', 't'), accounts, ids)).toEqual({ name: 'transaction', id: 't' });
    expect(targetOf(note(null, null), accounts, ids)).toBeNull();
  });
});

describe('card form and chart helpers', () => {
  it('accepts statement / due days 1–31 or blank', () => {
    expect(parseDay('')).toEqual({ ok: true, day: null });
    expect(parseDay('31')).toEqual({ ok: true, day: 31 });
    expect(parseDay('0').ok).toBe(false);
    expect(parseDay('2.5').ok).toBe(false);
  });

  it('formats compact axis amounts', () => {
    expect(compactMoney(1_250_000, 'INR')).toMatch(/^₹12\.5/);
    expect(compactMoney(0, 'USD')).toBe('0 USD');
  });
});
