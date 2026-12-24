import { useState } from 'react';
import { CalendarClock, History, Pause, Pencil, Play, Trash2 } from 'lucide-react';
import { EmptyNote } from '../components/EmptyNote';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { EmptyState } from '../components/EmptyState';
import { CardArt } from '../components/finance/CardArt';
import { Facts } from '../components/finance/Facts';
import { formatDay } from '../components/finance/format';
import { CustomCards } from '../components/finance/CustomCards';
import { PageHeader } from '../components/finance/PageHeader';
import { scheduleStatusText } from '../components/finance/ScheduleRow';
import { SkeletonHandoff } from '../components/ui/SkeletonHandoff';
import { SkeletonBlock, SkeletonRows } from '../components/ui/Skeleton';
import { todayKey } from '../domain/ledger';
import { FREQUENCY_LABEL, upcomingRuns } from '../domain/plans';
import { useCardMorph } from '../hooks/useCardMorph';
import { useSubcategoryName } from '../hooks/useSubcategories';
import { useCloudQuery } from '../hooks/useCloudQuery';
import { newId } from '../lib/ids';
import { errorMessage } from '../services/cloud/cloudErrors';
import { listRuns } from '../services/cloud/scheduleService';
import { deleteSchedule, setScheduleStatus, useFinance } from '../store/financeStore';
import { showToast } from '../store/toastStore';
import { formatMoney } from '../utils/money';
import type { PageProps } from './pageProps';

export function ScheduleDetailPage({ id, navigate, goBack }: PageProps & { id: string }) {
  const schedule = useFinance((s) => s.schedules.find((x) => x.id === id));
  const status = useFinance((s) => s.status);
  const account = useFinance((s) => s.accounts.find((a) => a.id === schedule?.accountId));
  const category = useFinance((s) => s.categories.find((c) => c.id === schedule?.categoryId));
  const subcategory = useSubcategoryName(schedule?.subcategoryId);
  const goal = useFinance((s) => s.goals.find((g) => g.id === schedule?.goalId));
  const runs = useCloudQuery(`runs:${id}`, () => listRuns(id));
  const [editing, setEditing] = useState(false);
  const heroRef = useCardMorph<HTMLElement>(`schedule:${id}`);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  if (!schedule) {
    return (
      <div className="page">
        <PageHeader title="Schedule" onBack={goBack} />
        {status === 'loading' ? <SkeletonBlock height={120} /> : <EmptyState icon={<CalendarClock size={28} aria-hidden="true" />} title="Schedule not found" message="It may have been deleted." />}
      </div>
    );
  }
  const today = todayKey();
  const upcoming = upcomingRuns(schedule, 5);
  const fail = (cause: unknown) => showToast(errorMessage(cause), 'error');
  const toggle = async () => {
    setBusy(true);
    try {
      const next = schedule.status === 'paused' ? 'active' : 'paused';
      await setScheduleStatus(schedule, next, newId());
      showToast(next === 'paused' ? 'Paused' : 'Resumed');
    } catch (cause) {
      fail(cause);
    } finally {
      setBusy(false);
    }
  };
  const rows: [string, string][] = [
    ['Type', schedule.kind === 'income' ? 'Recurring income' : 'Autopay'],
    ['Repeats', FREQUENCY_LABEL[schedule.frequency]],
    ['Started', formatDay(schedule.startOn, today)],
    ['Ends', schedule.endOn ? formatDay(schedule.endOn, today) : 'Never'],
    [schedule.kind === 'income' ? 'Paid into' : 'Paid from', account?.name ?? 'Removed account'],
    ['Category', category?.name ?? '—'],
    ...(subcategory ? [['Subcategory', subcategory] as [string, string]] : []),
    schedule.status === 'active' && schedule.nextRunOn ? ['Next run', formatDay(schedule.nextRunOn, today)] : ['Status', scheduleStatusText(schedule)],
    ['Time zone', schedule.timeZone],
  ];
  if (goal) rows.push(['Goal', goal.name]);
  if (schedule.description) rows.push(['Description', schedule.description]);

  return (
    <div className="page">
      <PageHeader detail title={schedule.name} onBack={goBack} onRearrange={editing ? undefined : () => setEditing(true)} />
      <CustomCards
        screen="schedule"
        editing={editing}
        onDone={() => setEditing(false)}
        cards={[
          {
            id: 'summary',
            title: 'Details',
            content: (
              <section ref={heroRef} className="card tx-detail card--month">
                <CardArt kind="month" />
                <p className={`tx-detail__amount amount--${schedule.kind === 'income' ? 'income' : 'expense'}`}>
                  {schedule.kind === 'income' ? '+' : '−'}
                  {formatMoney(schedule.amountMinor, schedule.currency)}
                </p>
                <Facts items={rows.map(([label, value]) => ({ label, value }))} />
                <div className="action-row">
                  {schedule.status !== 'ended' && (
                    <button type="button" className="button button--ghost button--small" onClick={() => void toggle()} disabled={busy} data-testid="schedule-toggle">
                      {schedule.status === 'paused' ? <Play size={16} aria-hidden="true" /> : <Pause size={16} aria-hidden="true" />} {schedule.status === 'paused' ? 'Resume' : 'Pause'}
                    </button>
                  )}
                  <button type="button" className="button button--ghost button--small" onClick={() => navigate({ name: 'schedule-edit', id })} data-testid="schedule-edit">
                    <Pencil size={16} aria-hidden="true" /> Edit
                  </button>
                  <button type="button" className="button button--ghost button--small" onClick={() => setDeleteOpen(true)} data-testid="schedule-delete">
                    <Trash2 size={16} aria-hidden="true" /> Delete
                  </button>
                </div>
              </section>
            ),
          },
          {
            id: 'upcoming',
            title: 'Upcoming runs',
            content: (
              <section className="card">
                <h2 className="card__title">Upcoming runs</h2>
                {upcoming.length === 0 ? (
                  <EmptyNote icon={schedule.status === 'paused' ? Pause : CalendarClock} text={schedule.status === 'paused' ? 'Paused' : 'No more runs'} />
                ) : (
                  <ul className="date-list" data-testid="upcoming-runs">
                    {upcoming.map((d) => (
                      <li key={d}>{formatDay(d, today)}</li>
                    ))}
                  </ul>
                )}
              </section>
            ),
          },
          {
            id: 'history',
            title: 'Run history',
            content: (
              <section className="card">
                <h2 className="card__title">Run history</h2>
                <SkeletonHandoff loading={runs.loading} skeleton={<SkeletonRows rows={2} />}>
                  {runs.error && <p className="inline-alert">{runs.error}</p>}
                  {runs.data?.length === 0 && <EmptyNote icon={History} text="No runs yet" />}
                  {runs.data && runs.data.length > 0 && (
                    <ul className="list" aria-label="Run history">
                      {runs.data.map((run) => (
                        <li key={run.id} className="tx-row" data-testid="run-row">
                          <span className={`status-dot status-dot--${run.status}`} aria-hidden="true" />
                          <span className="tx-row__text">
                            <span className="tx-row__title">{run.status === 'created' ? 'Recorded' : 'Failed'}</span>
                            <span className="tx-row__meta">
                              {formatDay(run.runOn, today)}
                            </span>
                            {run.message && <span className="tx-row__meta">{run.message}</span>}
                          </span>
                          {run.transactionId && (
                            <button type="button" className="link-button" onClick={() => run.transactionId && navigate({ name: 'transaction', id: run.transactionId })}>
                              View
                            </button>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </SkeletonHandoff>
              </section>
            ),
          },
        ]}
      />

      <ConfirmDialog
        isOpen={deleteOpen}
        title={`Delete ${schedule.name}?`}
        description="Past transactions stay in your history."
        confirmLabel="Delete schedule"
        destructive
        onCancel={() => setDeleteOpen(false)}
        onConfirm={() => {
          setDeleteOpen(false);
          deleteSchedule(id, newId()).then(() => {
            showToast('Schedule deleted');
            goBack();
          }, fail);
        }}
      />
    </div>
  );
}
