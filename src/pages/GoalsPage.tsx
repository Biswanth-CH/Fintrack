import { useMemo, useState } from 'react';
import { Pencil, PiggyBank, Plus, Target, Trash2 } from 'lucide-react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { EmptyState } from '../components/EmptyState';
import { ContributionModal } from '../components/finance/ContributionModal';
import { CardHead } from '../components/finance/CardHead';
import { GoalCard } from '../components/finance/GoalCard';
import { GoalModal } from '../components/finance/GoalModal';
import { CustomCards } from '../components/finance/CustomCards';
import { PageHeader } from '../components/finance/PageHeader';
import { SwipeHint } from '../components/SwipeHint';
import { SwipeRow } from '../components/motion/SwipeRow';
import { goalsOverview } from '../domain/plans';
import { useCardMorph } from '../hooks/useCardMorph';
import { newId } from '../lib/ids';
import { errorMessage } from '../services/cloud/cloudErrors';
import { deleteGoal, useFinance } from '../store/financeStore';
import { showToast } from '../store/toastStore';
import { useBalanceText } from '../hooks/useBalanceText';
import { formatMoney } from '../utils/money';
import type { PageProps } from './pageProps';

/** Manage savings goals. Swipe a goal for quick actions, tap it for its history. */
export function GoalsPage({ navigate, goBack }: PageProps) {
  const goals = useFinance((s) => s.goals);
  const base = useFinance((s) => s.profile?.baseCurrency ?? 'INR');
  const rates = useFinance((s) => s.rates);
  const overview = useMemo(() => goalsOverview(goals, base, rates.quotes), [goals, base, rates]);
  const [adding, setAdding] = useState(false);
  const [target, setTarget] = useState<{ id: string; action: 'save' | 'edit' | 'delete' | null } | null>(null);
  const chosen = goals.find((g) => g.id === target?.id) ?? null;
  const close = () => setTarget((t) => t && { ...t, action: null });
  const [editing, setEditing] = useState(false);
  const { balance } = useBalanceText();
  const overviewRef = useCardMorph<HTMLElement>('section:goals');
  return (
    <div className="page">
      <PageHeader
        title="Savings goals"
        onBack={goBack}
        onRearrange={goals.length > 0 && !editing ? () => setEditing(true) : undefined}
        action={
          <button type="button" className="button button--primary button--small" onClick={() => setAdding(true)} data-testid="add-goal">
            <Plus size={18} aria-hidden="true" /> Add
          </button>
        }
      />
      {goals.length === 0 ? (
        <section className="card">
          <EmptyState
            icon={<Target size={28} aria-hidden="true" />}
            title="No goals yet"
            message="Set a target and save toward it."
            action={
              <button type="button" className="button button--primary" onClick={() => setAdding(true)}>
                <Plus size={18} aria-hidden="true" /> Add savings goal
              </button>
            }
          />
        </section>
      ) : (
        <div className="hinted">
        {!editing && <SwipeHint on="goal" />}
        <CustomCards
          screen="goals"
          editing={editing}
          onDone={() => setEditing(false)}
          cards={[
            {
              id: 'total',
              title: 'All goals',
              content: (
                <section ref={overviewRef} className="card summary" aria-label="All goals">
                  <CardHead title="Saved so far" value={balance(overview.savedMinor, base)} sub={`${overview.achieved} of ${goals.length} reached`} note={`of ${formatMoney(overview.targetMinor, base)}`} />
                  {overview.missingCurrencies.length > 0 && <p className="metric__note">{overview.missingCurrencies.join(', ')} goals not in the total (no exchange rate).</p>}
                </section>
              ),
            },
            ...goals.map((goal) => ({
              id: `goal:${goal.id}`, title: goal.name, content: (
                <SwipeRow
                  className="swipe-row--card"
                  testId="goal-swipe"
                  actions={[
                    { label: 'Save', icon: PiggyBank, tone: 'brand', onPress: () => setTarget({ id: goal.id, action: 'save' }) },
                    { label: 'Edit', icon: Pencil, onPress: () => setTarget({ id: goal.id, action: 'edit' }) },
                    { label: 'Delete', icon: Trash2, tone: 'danger', onPress: () => setTarget({ id: goal.id, action: 'delete' }) },
                  ]}
                >
                  <GoalCard goal={goal} onOpen={() => navigate({ name: 'goal', id: goal.id })} />
                </SwipeRow>
              )
            })),
          ]}
        />
        </div>
      )}
      <GoalModal isOpen={adding} goal={null} onClose={() => setAdding(false)} />
      {chosen && (
        <>
          <GoalModal isOpen={target?.action === 'edit'} goal={chosen} onClose={close} />
          <ContributionModal isOpen={target?.action === 'save'} goal={chosen} onClose={close} />
          <ConfirmDialog
            isOpen={target?.action === 'delete'}
            title={`Delete ${chosen.name}?`}
            description="Your transactions stay."
            confirmLabel="Delete goal"
            destructive
            onCancel={close}
            onConfirm={() => {
              close();
              deleteGoal(chosen.id, newId()).then(
                () => showToast('Goal deleted'),
                (cause: unknown) => showToast(errorMessage(cause), 'error'),
              );
            }}
          />
        </>
      )}
    </div>
  );
}
