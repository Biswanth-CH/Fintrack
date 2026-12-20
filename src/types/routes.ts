export type AnalyticsView = 'overview' | 'income' | 'expense' | 'savings';

/** The five bottom-tab roots. */
export type TabRoute =
  | { name: 'home' }
  | { name: 'analytics'; view: AnalyticsView }
  | { name: 'add' }
  | { name: 'transactions' }
  | { name: 'profile' };

/** Pages opened on top of the current page (Back returns to whatever opened them). */
export type StackedRoute =
  | { name: 'notifications' }
  | { name: 'accounts' }
  | { name: 'account-new' }
  | { name: 'account'; id: string }
  | { name: 'transaction'; id: string }
  | { name: 'transaction-edit'; id: string }
  | { name: 'budgets' }
  | { name: 'goals' }
  | { name: 'goal'; id: string }
  | { name: 'cards' }
  | { name: 'card-new' }
  | { name: 'card'; id: string }
  | { name: 'recurring' }
  | { name: 'schedule-new'; kind: 'income' | 'expense' }
  | { name: 'schedule'; id: string }
  | { name: 'schedule-edit'; id: string };

export type Route = TabRoute | StackedRoute;
