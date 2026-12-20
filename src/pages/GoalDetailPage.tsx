import { useState } from 'react';
import { Pencil, Plus, Target, Trash2, Trophy } from 'lucide-react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { EmptyState } from '../components/EmptyState';
import { ContributionModal } from '../components/finance/ContributionModal';
import { formatDay } from '../components/finance/format';
import { dueText } from '../components/finance/GoalCard';
import { GoalModal } from '../components/finance/GoalModal';
import { PageHeader } from '../components/finance/PageHeader';
import { ProgressBar } from '../components/finance/ProgressBar';
import { AnimatedNumber } from '../components/ui/AnimatedNumber';
import { SkeletonBlock } from '../components/ui/Skeleton';
import { todayKey } from '../domain/ledger';
import { formatPercent, goalProgress } from '../domain/plans';
import { useCloudQuery } from '../hooks/useCloudQuery';
import { newId } from '../lib/ids';
import { errorMessage } from '../services/cloud/cloudErrors';
import { listContributions } from '../services/cloud/planService';
import { deleteContribution, deleteGoal, useFinance } from '../store/financeStore';
import { showToast } from '../store/toastStore';
import { formatMoney } from '../utils/money';
import type { PageProps } from './pageProps';

const SOURCE_LABEL = { starting: 'Already saved', manual: 'Manual', transaction: 'From a transaction', recurring: 'From a schedule' } as const;

export function GoalDetailPage({ id, navigate, goBack }: PageProps & { id: string }) {
  const goal = useFinance((s) => s.goals.find((g) => g.id === id));
  const status = useFinance((s) => s.status);
  const account = useFinance((s) => s.accounts.find((a) => a.id === goal?.accountId));
  const { data: contributions, error } = useCloudQuery(`goal:${id}`, () => listContributions(id));
  const [editOpen, setEditOpen] = useState(false);
  const [contributeOpen, setContributeOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);

  if (!goal) {
    return (
      <div className="page">
        <PageHeader title="Goal" onBack={goBack} />
        {status === 'loading' ? <SkeletonBlock height={120} /> : <EmptyState icon={<Target size={28} aria-hidden="true" />} title="Goal not found" message="It may have been deleted on another device." />}
      </div>
    );
  }
  const progress = goalProgress(goal, todayKey());
  const fail = (cause: unknown) => showToast(errorMessage(cause), 'error');

  return (
    <div className="page">
      <PageHeader title={goal.name} onBack={goBack} />
      <section className="card account-hero">
        <p className="account-hero__meta">
          {progress.achieved ? (
            <>
              <Trophy size={14} aria-hidden="true" /> Achieved
            </>
          ) : (
            dueText(progress.daysLeft, goal.dueOn)
          )}
          {account && ` · Saved in ${account.name}`}
        </p>
        <AnimatedNumber className="account-hero__balance" value={formatMoney(goal.savedMinor, goal.currency)} data-testid="goal-saved" />
        <p className="account-hero__meta">
          of {formatMoney(goal.targetMinor, goal.currency)} · {formatPercent(progress.percentBasisPoints)} · {formatMoney(progress.remainingMinor, goal.currency)} remaining
        </p>
        <ProgressBar basisPoints={progress.percentBasisPoints} tone="goal" label={`${formatPercent(progress.percentBasisPoints)} saved`} />
        <div className="action-row">
          <button type="button" className="button button--primary button--small" onClick={() => setContributeOpen(true)} data-testid="add-contribution">
            <Plus size={16} aria-hidden="true" /> Add contribution
          </button>
          <button type="button" className="button button--ghost button--small" onClick={() => setEditOpen(true)} data-testid="edit-goal">
            <Pencil size={16} aria-hidden="true" /> Edit
          </button>
        </div>
      </section>

      <section className="card" aria-labelledby="contrib-heading">
        <h2 id="contrib-heading" className="card__title">
          Contribution history
        </h2>
        {error && <p className="inline-alert">{error}</p>}
        {!contributions && !error && <SkeletonBlock height={56} />}
        {contributions && contributions.length === 0 && <p className="card__text">No contributions yet. Add one, or open an income or transfer and choose “Count toward a goal”.</p>}
        {contributions && contributions.length > 0 && (
          <ul className="list" aria-label="Contributions">
            {contributions.map((c) => (
              <li key={c.id} className="tx-row" data-testid="contribution-row">
                <span className="tx-row__text">
                  <span className="tx-row__title">{c.note || SOURCE_LABEL[c.source]}</span>
                  <span className="tx-row__meta">
                    {SOURCE_LABEL[c.source]} · {formatDay(c.occurredOn, todayKey())}
                    {c.transactionId && (
                      <>
                        {' · '}
                        <button type="button" className="link-button link-button--inline" onClick={() => c.transactionId && navigate({ name: 'transaction', id: c.transactionId })}>
                          View transaction
                        </button>
                      </>
                    )}
                  </span>
                </span>
                <span className={`tx-row__amount amount--${c.amountMinor < 0 ? 'expense' : 'income'}`}>
                  {c.amountMinor < 0 ? '−' : '+'}
                  {formatMoney(Math.abs(c.amountMinor), goal.currency)}
                </span>
                <button type="button" className="icon-button" aria-label="Remove contribution" onClick={() => deleteContribution(goal.id, c.id, c.amountMinor).then(() => showToast('Contribution removed'), fail)}>
                  <Trash2 size={16} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card settings-list">
        <button type="button" className="settings-row settings-row--danger" onClick={() => setDeleteOpen(true)} data-testid="delete-goal">
          <Trash2 size={18} aria-hidden="true" />
          <span className="settings-row__label">Delete goal</span>
        </button>
      </section>

      <GoalModal isOpen={editOpen} goal={goal} onClose={() => setEditOpen(false)} />
      <ContributionModal isOpen={contributeOpen} goal={goal} onClose={() => setContributeOpen(false)} />
      <ConfirmDialog
        isOpen={deleteOpen}
        title={`Delete ${goal.name}?`}
        description="The goal disappears. Your transactions are not changed."
        confirmLabel="Delete goal"
        destructive
        onCancel={() => setDeleteOpen(false)}
        onConfirm={() => {
          setDeleteOpen(false);
          deleteGoal(goal.id, newId()).then(() => {
            showToast('Goal deleted');
            goBack();
          }, fail);
        }}
      />
    </div>
  );
}
