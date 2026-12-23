import type { AppNotification } from '../types/finance';
import type { BudgetGroup, NotificationTopic } from './uiPreferences';

export const TOPIC_TEXT: Record<NotificationTopic, { label: string; hint: string }> = {
  budgets: { label: 'Budgets', hint: 'Close to or over a limit' },
  cards: { label: 'Credit card bills', hint: 'A bill is due soon' },
  upcoming: { label: 'Upcoming payments', hint: 'Before a payment is made' },
  recurring: { label: 'Recurring results', hint: 'Payments and income added or failed' },
  goals: { label: 'Savings goals', hint: 'Reached, or due soon' },
  accounts: { label: 'New accounts', hint: 'An account was added' },
};

const TOPIC_OF: Record<string, NotificationTopic> = {
  budget_near: 'budgets',
  budget_exceeded: 'budgets',
  upcoming_payment: 'upcoming',
  autopay_executed: 'recurring',
  autopay_failed: 'recurring',
  recurring_income: 'recurring',
  recurring_failed: 'recurring',
  card_due: 'cards',
  goal_achieved: 'goals',
  goal_due_soon: 'goals',
  account_created: 'accounts',
};

/**
 * What the person wants to see. A kind this version doesn't know always shows. Budget alerts of a
 * category that shares a limit are left out: they are about its old limit of its own.
 */
export function wantedNotifications(all: readonly AppNotification[], muted: readonly NotificationTopic[], groups: readonly BudgetGroup[], budgets: readonly { id: string; categoryId: string }[]): AppNotification[] {
  const grouped = new Set(groups.flatMap((group) => group.categoryIds));
  const sharing = new Set(budgets.filter((budget) => grouped.has(budget.categoryId)).map((budget) => budget.id));
  return all.filter((each) => {
    const topic = TOPIC_OF[each.kind];
    if (topic && muted.includes(topic)) return false;
    return !(topic === 'budgets' && each.entityId !== null && sharing.has(each.entityId));
  });
}
