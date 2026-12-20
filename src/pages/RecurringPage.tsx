import { Plus, Repeat } from 'lucide-react';
import { EmptyState } from '../components/EmptyState';
import { PageHeader } from '../components/finance/PageHeader';
import { ScheduleRow } from '../components/finance/ScheduleRow';
import { useFinance } from '../store/financeStore';
import type { PageProps } from './pageProps';

/** Recurring income and autopay schedules. Runs happen on the server; nothing here moves real money. */
export function RecurringPage({ navigate, goBack }: PageProps) {
  const schedules = useFinance((s) => s.schedules);
  const accounts = useFinance((s) => s.accounts);
  const nameOf = (id: string) => accounts.find((a) => a.id === id)?.name ?? 'Removed account';
  const income = schedules.filter((s) => s.kind === 'income');
  const autopay = schedules.filter((s) => s.kind === 'expense');
  const group = (title: string, kind: 'income' | 'expense', list: typeof schedules, empty: string) => (
    <section className="card" aria-label={title}>
      <div className="card__header">
        <h2 className="card__title">{title}</h2>
        <button type="button" className="button button--ghost button--small" onClick={() => navigate({ name: 'schedule-new', kind })} data-testid={`add-schedule-${kind}`}>
          <Plus size={16} aria-hidden="true" /> Add
        </button>
      </div>
      {list.length === 0 ? (
        <p className="card__text">{empty}</p>
      ) : (
        <div className="list">
          {list.map((s) => (
            <ScheduleRow key={s.id} schedule={s} accountName={nameOf(s.accountId)} onOpen={() => navigate({ name: 'schedule', id: s.id })} />
          ))}
        </div>
      )}
    </section>
  );
  return (
    <div className="page">
      <PageHeader title="Recurring" onBack={goBack} />
      {schedules.length === 0 && (
        <section className="card">
          <EmptyState icon={<Repeat size={28} aria-hidden="true" />} title="Nothing recurring yet" message="Add a salary or a monthly bill. Each run records a transaction in FinTrack; it does not move money at your bank." />
        </section>
      )}
      {group('Recurring income', 'income', income, 'Salary, rent received, interest…')}
      {group('Autopay', 'expense', autopay, 'Rent, subscriptions, EMIs… An autopay run is skipped and you are told if the account cannot cover it.')}
    </div>
  );
}
