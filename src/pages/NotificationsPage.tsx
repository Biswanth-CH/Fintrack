import { useEffect, useState } from 'react';
import { CalendarDays, CheckCheck, ClipboardList, CreditCard, PiggyBank, ReceiptText, Trash2, Wallet, type LucideIcon } from 'lucide-react';
import { Bell } from '../components/finance/Bell';
import { formatClock, formatDay } from '../components/finance/format';
import { SwipeHint } from '../components/SwipeHint';
import { SwipeRow } from '../components/motion/SwipeRow';
import { todayKey } from '../domain/ledger';
import { topicOf } from '../domain/notificationTopics';
import type { NotificationTopic } from '../domain/uiPreferences';
import { PageHeader } from '../components/finance/PageHeader';
import { errorMessage } from '../services/cloud/cloudErrors';
import { deleteNotification, markNotificationsRead, refreshFinance, useFinance } from '../store/financeStore';
import { useNotifications } from '../hooks/useNotifications';
import { clearAllNotifications } from '../store/clearingStore';
import { showToast } from '../store/toastStore';
import type { AppNotification } from '../types/finance';
import type { Route } from '../types/routes';
import type { PageProps } from './pageProps';

/** Where tapping a notification goes: the transaction, goal, budget list, schedule, card or account. */
export function targetOf(notification: AppNotification, accounts: readonly { id: string; kind: string; archivedAt: string | null }[], ids: { goals: ReadonlySet<string>; schedules: ReadonlySet<string> }): Route | null {
  const id = notification.entityId;
  if (!id) return null;
  switch (notification.entityType) {
    case 'account': {
      const account = accounts.find((a) => a.id === id && a.archivedAt === null);
      if (!account) return null;
      return account.kind === 'credit_card' ? { name: 'card', id } : { name: 'account', id };
    }
    case 'transaction':
      return { name: 'transaction', id };
    case 'goal':
      return ids.goals.has(id) ? { name: 'goal', id } : null;
    case 'budget':
      return { name: 'budgets' };
    case 'schedule':
      return ids.schedules.has(id) ? { name: 'schedule', id } : null;
    default:
      return null;
  }
}

const ICON: Record<NotificationTopic, LucideIcon> = { budgets: ClipboardList, cards: CreditCard, upcoming: CalendarDays, recurring: CalendarDays, goals: PiggyBank, accounts: Wallet };

/** What it is about, as on the Home cards: the calendar, the piggy bank, the clipboard, a card or the wallet. */
function iconOf(notification: AppNotification, target: Route | null): LucideIcon {
  if (target?.name === 'card') return CreditCard;
  const topic = topicOf(notification.kind);
  return topic ? ICON[topic] : ReceiptText;
}

export function NotificationsPage({ navigate, goBack }: PageProps) {
  const { notifications, unread } = useNotifications();
  const accounts = useFinance((s) => s.accounts);
  const [, setTick] = useState(0);
  const goals = useFinance((s) => s.goals);
  const schedules = useFinance((s) => s.schedules);
  const ids = { goals: new Set(goals.map((g) => g.id)), schedules: new Set(schedules.map((x) => x.id)) };

  useEffect(() => {
    void refreshFinance({ force: true });
    const timer = window.setInterval(() => setTick((t) => t + 1), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const today = todayKey();
  const fail = (error: unknown) => showToast(errorMessage(error), 'error');

  return (
    <div className="page">
      <PageHeader
        title="Notifications"
        onBack={goBack}
        action={
          notifications[0] ? (
            <>
              {unread > 0 && (
                <button type="button" className="link-button" onClick={() => markNotificationsRead(notifications.map((n) => n.id)).catch(fail)} aria-label="Mark all as read" data-testid="mark-all-read">
                  <CheckCheck size={18} aria-hidden="true" /> Read all
                </button>
              )}
              <button type="button" className="link-button" onClick={() => clearAllNotifications(notifications[0]!.createdAt)} aria-label="Clear all notifications" data-testid="clear-notifications">
                <Trash2 size={18} aria-hidden="true" /> Clear all
              </button>
            </>
          ) : undefined
        }
      />
      {notifications.length === 0 ? (
        <section className="bell-empty">
          <Bell />
          <h2 className="bell-empty__title">You’re all caught up</h2>
        </section>
      ) : (
        <>
        <section className="card bell-card" data-testid="bell-card">
          <Bell ringing={unread > 0} />
          {unread > 0 ? (
            <p className="bell-card__text">
              <strong className="bell-card__count">{unread}</strong> new
            </p>
          ) : (
            <p className="bell-card__text">You’re all caught up</p>
          )}
        </section>
        <div className="hinted">
        <SwipeHint>Swipe left on the notification to delete it</SwipeHint>
        <ul className="card list--swipe cascade" aria-label={`${notifications.length} notifications, ${unread} unread`}>
          {notifications.map((notification, index) => {
            const target = targetOf(notification, accounts, ids);
            const isUnread = notification.readAt === null;
            const Icon = iconOf(notification, target);
            const day = todayKey(new Date(notification.createdAt));
            const before = notifications[index - 1];
            const starts = !before || todayKey(new Date(before.createdAt)) !== day;
            return (
              <li key={notification.id} className={`notification${isUnread ? ' notification--unread' : ''}`} data-testid="notification">
                {starts && <h2 className="list__day">{formatDay(day, today)}</h2>}
                <SwipeRow actions={[{ label: 'Delete', icon: Trash2, tone: 'danger', onPress: () => void deleteNotification(notification.id).catch(fail) }]}>
                <button
                  type="button"
                  className="notification__body"
                  onClick={() => {
                    if (isUnread) markNotificationsRead([notification.id]).catch(fail);
                    if (target) navigate(target);
                  }}
                >
                  <Icon size={22} strokeWidth={1.75} aria-hidden="true" className="notification__icon" />
                  <span className="notification__title">{notification.title}</span>
                  <span className="notification__side">
                    <time className="notification__time" dateTime={notification.createdAt}>
                      {formatClock(notification.createdAt)}
                    </time>
                    {isUnread && <span className="notification__dot" role="img" aria-label="Unread" />}
                  </span>
                  {notification.body && <span className="notification__text">{notification.body}</span>}
                </button>
                </SwipeRow>
              </li>
            );
          })}
        </ul>
        </div>
        </>
      )}
    </div>
  );
}
