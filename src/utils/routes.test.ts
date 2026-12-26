import { describe, expect, it } from 'vitest';
import { chainFor, initialChain, parseHash, planNavigation, routeToHash } from './routes';
import { activeNavTab, NAV_TABS, pillUnder, tabAt, tabRoute } from './navTabs';
import { routeDirection } from './routeMotion';

describe('hash routes', () => {
  it('round-trips every route', () => {
    for (const hash of ['#/', '#/analytics', '#/analytics/overview', '#/analytics/income', '#/analytics/budgets', '#/analytics/savings', '#/categories', '#/add', '#/transactions', '#/profile', '#/profile/sync', '#/profile/notifications', '#/profile/theme', '#/profile/security', '#/profile/login', '#/profile/feedback', '#/notifications']) {
      expect(routeToHash(parseHash(hash))).toBe(hash);
    }
  });

  it('round-trips the budget, goal, card and recurring routes (Phases 4–7)', () => {
    const id = '11111111-2222-4333-8444-555555555555';
    for (const hash of ['#/budgets', '#/goals', `#/goals/${id}`, '#/cards', '#/cards/new', `#/cards/${id}`, '#/recurring', '#/recurring/new/income', '#/recurring/new/expense', `#/recurring/${id}`, `#/recurring/${id}/edit`]) {
      expect(routeToHash(parseHash(hash))).toBe(hash);
    }
    expect(chainFor(parseHash(`#/goals/${id}`))).toEqual(['#/', '#/goals', `#/goals/${id}`]);
    expect(chainFor(parseHash('#/cards/new'))).toEqual(['#/', '#/cards', '#/cards/new']);
    expect(chainFor(parseHash(`#/recurring/${id}/edit`))).toEqual(['#/', '#/recurring', `#/recurring/${id}`, `#/recurring/${id}/edit`]);
    expect(routeDirection(parseHash('#/recurring'), parseHash(`#/recurring/${id}`))).toBe('forward');
  });

  it('falls back to Home / Expense for unknown input', () => {
    expect(parseHash('')).toEqual({ name: 'home' });
    expect(parseHash('#/nope')).toEqual({ name: 'home' });
    // Payments was a section once; an old link still opens Analytics.
    expect(parseHash('#/analytics/payments')).toEqual({ name: 'analytics', view: 'expense' });
    expect(parseHash('#/analytics/bogus')).toEqual({ name: 'analytics', view: 'expense' });
    expect(parseHash('#/analytics/expense')).toEqual(parseHash('#/analytics'));
    expect(tabRoute('analytics')).toEqual({ name: 'analytics', view: 'expense' });
  });
});

describe('navigation tabs', () => {
  it('has five tabs with Add in the centre and Profile last', () => {
    expect(NAV_TABS).toEqual(['home', 'analytics', 'add', 'transactions', 'profile']);
    expect(NAV_TABS[2]).toBe('add');
  });

  it('the Profile tab and the avatar open the same route', () => {
    expect(tabRoute('profile')).toEqual(parseHash('#/profile'));
  });

  it('Notifications keep the tab they were opened from lit', () => {
    expect(activeNavTab({ name: 'notifications' }, 'transactions')).toBe('transactions');
    expect(activeNavTab({ name: 'analytics', view: 'income' })).toBe('analytics');
  });

  it('the pill follows the finger over tabs of different widths', () => {
    const slots = [{ left: 0, width: 60 }, { left: 60, width: 40 }, { left: 100, width: 100 }];
    expect(pillUnder(-50, slots)).toEqual(slots[0]);
    expect(pillUnder(80, slots)).toEqual(slots[1]);
    expect(pillUnder(999, slots)).toEqual(slots[2]);
    expect(pillUnder(115, slots)).toEqual({ left: 80, width: 70 });
    expect([tabAt(-5, slots), tabAt(59, slots), tabAt(60, slots), tabAt(150, slots), tabAt(500, slots)]).toEqual([0, 0, 1, 2, 2]);
  });
});

describe('history chains (Back always goes up)', () => {
  it('tabs sit on top of Home; Notifications stack on the current page', () => {
    expect(chainFor({ name: 'home' })).toEqual(['#/']);
    expect(chainFor({ name: 'transactions' })).toEqual(['#/', '#/transactions']);
    expect(chainFor({ name: 'notifications' }, ['#/', '#/transactions'])).toEqual(['#/', '#/transactions', '#/notifications']);
  });

  it('plans pushes and backs without stale entries', () => {
    expect(planNavigation(['#/'], ['#/', '#/add'])).toEqual({ back: 0, push: ['#/add'] });
    // Tab → tab: back to Home, then push (Back from Transactions returns Home, not Add).
    expect(planNavigation(['#/', '#/add'], ['#/', '#/transactions'])).toEqual({ back: 1, push: ['#/transactions'] });
    expect(planNavigation(['#/', '#/add'], ['#/'])).toEqual({ back: 1, push: [] });
    expect(planNavigation(['#/', '#/profile', '#/notifications'], ['#/', '#/analytics/income'])).toEqual({ back: 2, push: ['#/analytics/income'] });
    expect(planNavigation(['#/', '#/add'], ['#/', '#/add'])).toEqual({ back: 0, push: [] });
  });

  it('directions: tabs slide by their order, drill-in forward, return back', () => {
    expect(routeDirection(null, { name: 'home' })).toBe('tab');
    expect(routeDirection({ name: 'home' }, { name: 'add' })).toBe('tab-next');
    expect(routeDirection({ name: 'profile' }, { name: 'transactions' })).toBe('tab-prev');
    expect(routeDirection({ name: 'analytics', view: 'expense' }, { name: 'analytics', view: 'savings' })).toBe('tab-next');
    expect(routeDirection({ name: 'analytics', view: 'income' }, { name: 'analytics', view: 'overview' })).toBe('tab-next');
    expect(routeDirection({ name: 'home' }, { name: 'notifications' })).toBe('forward');
    expect(routeDirection({ name: 'notifications' }, { name: 'home' })).toBe('back');
  });
});

describe('Phase 1–3 pages', () => {
  it('the data pages open from Profile', () => {
    for (const hash of ['#/profile/transactions', '#/profile/reset', '#/profile/delete-account']) {
      const route = parseHash(hash);
      expect(routeToHash(route)).toBe(hash);
      expect(initialChain(route)).toEqual(['#/', '#/profile', hash]);
      expect(activeNavTab(route)).toBe('profile');
    }
  });

  it('round-trips stacked routes', () => {
    const id = '0b8f2f52-1d1c-4c8b-9a51-2f1f5a0d9e11';
    for (const hash of ['#/accounts', '#/accounts/new', `#/accounts/${id}`, `#/transactions/${id}`, `#/transactions/${id}/edit`]) {
      expect(routeToHash(parseHash(hash))).toBe(hash);
    }
    expect(parseHash('#/accounts/not-a-uuid')).toEqual({ name: 'accounts' });
  });

  it('stacked pages sit on the page that opened them, without duplicates', () => {
    expect(chainFor({ name: 'accounts' }, ['#/', '#/profile'])).toEqual(['#/', '#/profile', '#/accounts']);
    expect(chainFor({ name: 'accounts' }, ['#/', '#/profile', '#/accounts', '#/accounts/new'])).toEqual(['#/', '#/profile', '#/accounts']);
  });

  it('deep links rebuild the natural parents', () => {
    const id = '0b8f2f52-1d1c-4c8b-9a51-2f1f5a0d9e11';
    expect(initialChain({ name: 'account', id })).toEqual(['#/', '#/profile', '#/accounts', `#/accounts/${id}`]);
    expect(initialChain({ name: 'transaction-edit', id })).toEqual(['#/', '#/transactions', `#/transactions/${id}`, `#/transactions/${id}/edit`]);
  });

  it('stacked pages keep the opening tab lit and slide forward', () => {
    expect(activeNavTab({ name: 'accounts' }, 'profile')).toBe('profile');
    expect(routeDirection({ name: 'accounts' }, { name: 'account-new' })).toBe('forward');
  });
});
