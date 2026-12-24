import { useMemo, useState } from 'react';
import { CalendarClock, Pause, Pencil, Play, Plus, Repeat, Trash2, TrendingUp } from 'lucide-react';
import { EmptyNote } from '../components/EmptyNote';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { EmptyState } from '../components/EmptyState';
import { CardArt } from '../components/finance/CardArt';
import { CardHead } from '../components/finance/CardHead';
import { Facts } from '../components/finance/Facts';
import { formatDay } from '../components/finance/format';
import { CustomCards } from '../components/finance/CustomCards';
import { PageHeader } from '../components/finance/PageHeader';
import { ScheduleRow } from '../components/finance/ScheduleRow';
import { SwipeHint } from '../components/SwipeHint';
import { SwipeRow } from '../components/motion/SwipeRow';
import { todayKey } from '../domain/ledger';
import { recurringOverview } from '../domain/plans';
import { useCardMorph } from '../hooks/useCardMorph';
import { newId } from '../lib/ids';
import { errorMessage } from '../services/cloud/cloudErrors';
import { deleteSchedule, setScheduleStatus, useFinance } from '../store/financeStore';
import { showToast } from '../store/toastStore';
import type { RecurringSchedule } from '../types/finance';
import { formatMoney } from '../utils/money';
import type { PageProps } from './pageProps';

/** Recurring income and automatic payments. Runs happen on the server; nothing here moves real money. */
export function RecurringPage({ navigate, goBack }: PageProps) {
  const schedules = useFinance((s) => s.schedules);
  const accounts = useFinance((s) => s.accounts);
  const [deleting, setDeleting] = useState<RecurringSchedule | null>(null);
  const { next, incomeCount, paymentCount } = useMemo(() => recurringOverview(schedules), [schedules]);
  const [editing, setEditing] = useState(false);
  const overviewRef = useCardMorph<HTMLElement>('section:recurring');
  const nameOf = (id: string) => accounts.find((a) => a.id === id)?.name ?? 'Removed account';
  const fail = (cause: unknown) => showToast(errorMessage(cause), 'error');
  const toggle = (s: RecurringSchedule) => {
    const status = s.status === 'paused' ? 'active' : 'paused';
    setScheduleStatus(s, status, newId()).then(() => showToast(status === 'paused' ? `${s.name} paused` : `${s.name} resumed`), fail);
  };

  const group = (title: string, kind: 'income' | 'expense', empty: string) => {
    const list = schedules.filter((s) => s.kind === kind);
    return (
      <section className="group" aria-label={title}>
        <div className="card__header">
          <h2 className="group__title">{title}</h2>
          <button type="button" className="button button--ghost button--small" onClick={() => navigate({ name: 'schedule-new', kind })} data-testid={`add-schedule-${kind}`}>
            <Plus size={16} aria-hidden="true" /> Add
          </button>
        </div>
        {list.length === 0 ? (
          <div className="card">
            <EmptyNote row icon={kind === 'income' ? TrendingUp : CalendarClock} text={empty} />
          </div>
        ) : (
          <div className="card list--swipe cascade">
            {list.map((s) => (
              <SwipeRow
                key={s.id}
                testId="schedule-swipe"
                actions={[
                  ...(s.status === 'ended' ? [] : [{ label: s.status === 'paused' ? 'Resume' : 'Pause', icon: s.status === 'paused' ? Play : Pause, tone: 'brand' as const, onPress: () => toggle(s) }]),
                  { label: 'Edit', icon: Pencil, tone: 'brand', onPress: () => navigate({ name: 'schedule-edit', id: s.id }) },
                  { label: 'Delete', icon: Trash2, tone: 'danger', onPress: () => setDeleting(s) },
                ]}
              >
                <ScheduleRow schedule={s} accountName={nameOf(s.accountId)} onOpen={() => navigate({ name: 'schedule', id: s.id })} />
              </SwipeRow>
            ))}
          </div>
        )}
      </section>
    );
  };

  return (
    <div className="page">
      <PageHeader title="Recurring" onBack={goBack} onRearrange={editing ? undefined : () => setEditing(true)} />
      {!editing && schedules.length > 0 && <SwipeHint on="schedule" />}
      <CustomCards
        screen="recurring"
        editing={editing}
        onDone={() => setEditing(false)}
        cards={[
          {
            id: 'summary', title: 'Summary', content: schedules.length === 0 ? (
              <section className="card">
                <EmptyState icon={<Repeat size={28} aria-hidden="true" />} title="Nothing recurring yet" message="Add a salary or a monthly bill." />
              </section>
            ) : (
              <section ref={overviewRef} className="card summary card--month" aria-label="Summary">
                <CardArt kind="month" day={next?.nextRunOn ? Number(next.nextRunOn.slice(8, 10)) : undefined} />
                {next?.nextRunOn && (
                  <CardHead title={next.name} value={`${next.kind === 'income' ? '+' : '−'}${formatMoney(next.amountMinor, next.currency)}`} tone={next.kind === 'income' ? 'income' : 'expense'} sub="Next" note={formatDay(next.nextRunOn, todayKey())} />
                )}
                <Facts
                  items={[
                    { label: 'Recurring income', value: `${incomeCount} active` },
                    { label: 'Automatic payments', value: `${paymentCount} active` },
                  ]}
                />
              </section>
            ),
          },
          { id: 'income', title: 'Recurring income', content: group('Recurring income', 'income', 'Salary, rent received, interest…') },
          { id: 'payments', title: 'Automatic payments', content: group('Automatic payments', 'expense', 'Rent, subscriptions, EMIs…') },
        ]}
      />
      <ConfirmDialog
        isOpen={deleting !== null}
        title={`Delete ${deleting?.name ?? 'schedule'}?`}
        description="Past transactions stay in your history."
        confirmLabel="Delete schedule"
        destructive
        onCancel={() => setDeleting(null)}
        onConfirm={() => {
          const target = deleting;
          setDeleting(null);
          if (target) deleteSchedule(target.id, newId()).then(() => showToast('Schedule deleted'), fail);
        }}
      />
    </div>
  );
}
