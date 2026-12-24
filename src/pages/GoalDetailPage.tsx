import { useState } from 'react';
import { Check, Eye, HandCoins, Pencil, Plus, Target, Trash2, Trophy, Wallet } from 'lucide-react';
import { EmptyNote } from '../components/EmptyNote';
import { EmptyState } from '../components/EmptyState';
import { ClearGoalDialog } from '../components/finance/ClearGoalDialog';
import { ContributionModal } from '../components/finance/ContributionModal';
import { formatDay } from '../components/finance/format';
import { GoalModal } from '../components/finance/GoalModal';
import { CustomCards } from '../components/finance/CustomCards';
import { PageHeader } from '../components/finance/PageHeader';
import { Piggy } from '../components/finance/Piggy';
import { Facts } from '../components/finance/Facts';
import { SwipeHint } from '../components/SwipeHint';
import { SwipeRow } from '../components/motion/SwipeRow';
import { AnimatedNumber } from '../components/ui/AnimatedNumber';
import { SkeletonBlock, SkeletonRows } from '../components/ui/Skeleton';
import { SkeletonHandoff } from '../components/ui/SkeletonHandoff';
import { todayKey } from '../domain/ledger';
import { formatPercent, goalProgress } from '../domain/plans';
import { useCardMorph } from '../hooks/useCardMorph';
import { useCloudQuery } from '../hooks/useCloudQuery';
import { useGoals } from '../hooks/useGoals';
import { errorMessage } from '../services/cloud/cloudErrors';
import { listContributions } from '../services/cloud/planService';
import { deleteContribution, useFinance } from '../store/financeStore';
import { showToast } from '../store/toastStore';
import { useBalanceText } from '../hooks/useBalanceText';
import { formatMoney } from '../utils/money';
import type { PageProps } from './pageProps';

const SOURCE_LABEL = { starting: 'Already saved', manual: 'Manual', transaction: 'From a transaction', recurring: 'From a schedule' } as const;

export function GoalDetailPage({ id, navigate, goBack }: PageProps & { id: string }) {
  const goal = useGoals().find((g) => g.id === id);
  const status = useFinance((s) => s.status);
  const account = useFinance((s) => s.accounts.find((a) => a.id === goal?.accountId));
  const { data: contributions, error } = useCloudQuery(`goal:${id}`, () => listContributions(id));
  const [editing, setEditing] = useState(false);
  const { balance } = useBalanceText();
  const heroRef = useCardMorph<HTMLElement>(`goal:${id}`);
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
      <PageHeader detail title={goal.name} onBack={goBack} onRearrange={editing ? undefined : () => setEditing(true)} />
      <CustomCards
        screen="goal"
        editing={editing}
        onDone={() => setEditing(false)}
        cards={[
          {
            id: 'summary',
            title: 'Progress',
            content: (
              <section ref={heroRef} className="card account-hero">
                <Piggy figure size={148} basisPoints={progress.percentBasisPoints} label={`${formatPercent(progress.percentBasisPoints)} saved`} />
                <span className="metric__label">
                  {progress.achieved ? (
                    <>
                      <Trophy size={14} aria-hidden="true" /> Goal reached
                    </>
                  ) : (
                    'Saved so far'
                  )}
                </span>
                <AnimatedNumber className="account-hero__balance" value={balance(goal.savedMinor, goal.currency)} data-testid="goal-saved" />
                <Facts
                  items={[
                    { label: 'Target', value: formatMoney(goal.targetMinor, goal.currency) },
                    { label: 'Still to save', value: balance(progress.remainingMinor, goal.currency) },
                    { label: 'Due', value: goal.dueOn ? formatDay(goal.dueOn, todayKey()) : 'No due date' },
                    progress.daysLeft !== null && !progress.achieved && { label: progress.daysLeft < 0 ? 'Days overdue' : 'Days left', value: String(Math.abs(progress.daysLeft)) },
                    account && { label: goal.follows ? 'Follows' : 'Saved in', value: account.name },
                  ]}
                />
                <div className="action-row">
                  {progress.achieved && (
                    <button type="button" className="button button--primary button--small" onClick={() => setDeleteOpen(true)} data-testid="clear-goal">
                      <Check size={16} aria-hidden="true" /> Clear goal
                    </button>
                  )}
                  {goal.follows ? (
                    <button type="button" className="button button--ghost button--small" onClick={() => account && navigate({ name: 'account', id: account.id })} data-testid="goal-open-account">
                      <Wallet size={16} aria-hidden="true" /> Open account
                    </button>
                  ) : (
                    <button type="button" className={`button button--${progress.achieved ? 'ghost' : 'primary'} button--small`} onClick={() => setContributeOpen(true)} data-testid="add-contribution">
                      <Plus size={16} aria-hidden="true" /> Add contribution
                    </button>
                  )}
                  <button type="button" className="button button--ghost button--small" onClick={() => setEditOpen(true)} data-testid="edit-goal">
                    <Pencil size={16} aria-hidden="true" /> Edit
                  </button>
                </div>
              </section>
            ),
          },
          // Contributions don't count while the goal follows an account. They come back without it.
          ...(goal.follows ? [] : [{
            id: 'history',
            title: 'Contribution history',
            content: (
              <section className="card" aria-labelledby="contrib-heading">
                <h2 id="contrib-heading" className="card__title">
                  Contribution history
                </h2>
                {error && <p className="inline-alert">{error}</p>}
                <SkeletonHandoff loading={!contributions && !error} skeleton={<SkeletonRows rows={3} />}>
                  {contributions && contributions.length === 0 && <EmptyNote icon={HandCoins} text="No contributions yet" />}
                  {contributions && contributions.length > 0 && (
                    <div className="hinted">
                    <SwipeHint on="contribution" />
                    <div className="list cascade" role="list" aria-label="Contributions">
                      {contributions.map((c) => (
                        <SwipeRow
                          key={c.id}
                          actions={[
                            ...(c.transactionId ? [{ label: 'View', icon: Eye, onPress: () => c.transactionId && navigate({ name: 'transaction', id: c.transactionId }) }] : []),
                            { label: 'Remove', icon: Trash2, tone: 'danger' as const, onPress: () => void deleteContribution(goal.id, c.id, c.amountMinor).then(() => showToast('Contribution removed'), fail) },
                          ]}
                        >
                          <div className="tx-row" role="listitem" data-testid="contribution-row">
                            <span className="tx-row__text">
                              <span className="tx-row__title">{c.note || SOURCE_LABEL[c.source]}</span>
                              {c.note && c.note !== SOURCE_LABEL[c.source] && <span className="tx-row__meta">{SOURCE_LABEL[c.source]}</span>}
                              <span className="tx-row__meta tx-row__meta--quiet">{formatDay(c.occurredOn, todayKey())}</span>
                            </span>
                            <span className={`tx-row__amount amount--${c.amountMinor < 0 ? 'expense' : 'income'}`}>
                              {c.amountMinor < 0 ? '−' : '+'}
                              {formatMoney(Math.abs(c.amountMinor), goal.currency)}
                            </span>
                          </div>
                        </SwipeRow>
                      ))}
                    </div>
                    </div>
                  )}
                </SkeletonHandoff>
              </section>
            ),
          }]),
        ]}
      />

      {/* A reached goal is cleared, with the button above. */}
      {!progress.achieved && <section className="card settings-list">
        <button type="button" className="settings-row settings-row--danger" onClick={() => setDeleteOpen(true)} data-testid="delete-goal">
          <Trash2 size={18} aria-hidden="true" />
          <span className="settings-row__label">Delete goal</span>
        </button>
      </section>}

      <GoalModal isOpen={editOpen} goal={goal} onClose={() => setEditOpen(false)} />
      <ContributionModal isOpen={contributeOpen} goal={goal} onClose={() => setContributeOpen(false)} />
      <ClearGoalDialog goal={goal} isOpen={deleteOpen} onClose={() => setDeleteOpen(false)} onDone={goBack} />
    </div>
  );
}
