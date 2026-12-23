import { useMemo } from 'react';
import { wantedNotifications } from '../domain/notificationTopics';
import { useClearedUntil } from '../store/clearingStore';
import { useFinance } from '../store/financeStore';
import { useUiPreferences } from '../store/uiPreferencesStore';
import type { AppNotification } from '../types/finance';

/** The notifications the person asked for, and how many are unread. Every list and badge uses this. */
export function useNotifications(): { notifications: AppNotification[]; unread: number } {
  const all = useFinance((s) => s.notifications);
  const cleared = useClearedUntil();
  const budgets = useFinance((s) => s.budgets);
  const muted = useUiPreferences((p) => p.mutedTopics);
  const groups = useUiPreferences((p) => p.budgetGroups);
  return useMemo(() => {
    const notifications = wantedNotifications(cleared === null ? all : all.filter((each) => Date.parse(each.createdAt) > Date.parse(cleared)), muted, groups, budgets);
    return { notifications, unread: notifications.filter((each) => each.readAt === null).length };
  }, [all, cleared, muted, groups, budgets]);
}
