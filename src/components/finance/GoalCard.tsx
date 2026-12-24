import { Link2, Trophy } from 'lucide-react';
import { todayKey } from '../../domain/ledger';
import { formatPercent, goalProgress, type ShownGoal } from '../../domain/plans';
import { useCardMorph } from '../../hooks/useCardMorph';
import { useBalanceText } from '../../hooks/useBalanceText';
import { formatMoney } from '../../utils/money';
import { formatDay } from './format';
import { Piggy } from './Piggy';

export function dueText(daysLeft: number | null, dueOn: string | null): string {
  if (daysLeft === null || !dueOn) return 'No due date';
  if (daysLeft < 0) return `Overdue since ${formatDay(dueOn, todayKey())}`;
  if (daysLeft === 0) return 'Due today';
  return `Due ${formatDay(dueOn, todayKey())}, ${daysLeft} day${daysLeft === 1 ? '' : 's'} left`;
}

/** Goal summary: a piggy bank, then name, saved of target, what is left and the due date. */
export function GoalCard({ goal, onOpen }: { goal: ShownGoal; onOpen: () => void }) {
  const { balance } = useBalanceText();
  const progress = goalProgress(goal, todayKey());
  const ref = useCardMorph<HTMLButtonElement>(`goal:${goal.id}`);
  return (
    <button type="button" ref={ref} className="goal-card" onClick={onOpen} data-testid="goal-card">
      <Piggy figure size={76} basisPoints={progress.percentBasisPoints} label={`${goal.name}: ${formatPercent(progress.percentBasisPoints)} saved`} />
      <span className="goal-card__text">
        <span className="goal-card__name">
          {goal.name} {progress.achieved && <Trophy size={16} aria-label="Achieved" />}
        </span>
        <span className="goal-card__value">
          {balance(goal.savedMinor, goal.currency)} <span className="goal-card__meta">of {formatMoney(goal.targetMinor, goal.currency)}</span>
        </span>
        <span className="goal-card__meta">{progress.achieved ? 'Goal reached' : `${balance(progress.remainingMinor, goal.currency)} to go`}</span>
        {goal.follows && (
          <span className="goal-card__meta goal-card__link">
            <Link2 size={14} aria-hidden="true" /> {goal.follows.name}
          </span>
        )}
        {(goal.dueOn || !goal.follows) && <span className="goal-card__meta">{dueText(progress.daysLeft, goal.dueOn)}</span>}
      </span>
    </button>
  );
}
