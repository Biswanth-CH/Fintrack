import type { AppNotification } from '../types/finance';
import type { NotificationTopic } from './uiPreferences';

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

export const topicOf = (kind: string): NotificationTopic | undefined => TOPIC_OF[kind];

/** What the person wants to see. A kind this version doesn't know always shows. */
export function wantedNotifications(all: readonly AppNotification[], muted: readonly NotificationTopic[]): AppNotification[] {
  return all.filter((each) => {
    const topic = TOPIC_OF[each.kind];
    return !topic || !muted.includes(topic);
  });
}
