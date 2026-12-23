import { describe, expect, it } from 'vitest';
import { parseHash } from '../utils/routes';
import { lockTabOf, pauseAfter } from './lock';

describe('locked tabs', () => {
  it('covers a tab’s own pages too', () => {
    const id = '11111111-2222-4333-8444-555555555555';
    expect(lockTabOf(parseHash('#/analytics/income'))).toBe('analytics');
    expect(lockTabOf(parseHash(`#/transactions/${id}/edit`))).toBe('transactions');
    expect(lockTabOf(parseHash(`#/accounts/${id}`))).toBe('profile');
    expect(lockTabOf(parseHash('#/profile/security'))).toBe('profile');
    expect(lockTabOf(parseHash(`#/cards/${id}`))).toBe('home');
    expect(lockTabOf(parseHash('#/add'))).toBeNull();
  });

  it('pauses after five wrong tries', () => {
    expect([1, 4, 5, 9].map(pauseAfter)).toEqual([0, 0, 30_000, 30_000]);
  });
});
