import { Trophy } from 'lucide-react';
import { todayKey } from '../../domain/ledger';
import { formatPercent, goalProgress } from '../../domain/plans';
import type { SavingsGoal } from '../../types/finance';
import { formatMoney } from '../../utils/money';
import { formatDay } from './format';
import { ProgressBar } from './ProgressBar';

export function dueText(daysLeft: number | null, dueOn: string | null): string {
  if (daysLeft === null || !dueOn) return 'No due date';
  if (daysLeft < 0) return `Overdue since ${formatDay(dueOn, todayKey())}`;
  if (daysLeft === 0) return 'Due today';
  return `Due ${formatDay(dueOn, todayKey())} · ${daysLeft} day${daysLeft === 1 ? '' : 's'} left`;
}

/** Goal summary: name, target, saved, remaining, due date and progress. */
export function GoalCard({ goal, onOpen }: { goal: SavingsGoal; onOpen: () => void }) {
  const progress = goalProgress(goal, todayKey());
  return (
    <button type="button" className="goal-card" onClick={onOpen} data-testid="goal-card">
      <span className="goal-card__top">
        <span className="goal-card__name">
          {progress.achieved && <Trophy size={16} aria-label="Achieved" />} {goal.name}
        </span>
        <span className="goal-card__percent">{formatPercent(progress.percentBasisPoints)}</span>
      </span>
      <ProgressBar basisPoints={progress.percentBasisPoints} tone="goal" label={`${goal.name}: ${formatPercent(progress.percentBasisPoints)} saved`} />
      <span className="goal-card__meta">
        {formatMoney(goal.savedMinor, goal.currency)} of {formatMoney(goal.targetMinor, goal.currency)}
        {progress.achieved ? ' · Achieved' : ` · ${formatMoney(progress.remainingMinor, goal.currency)} to go`}
      </span>
      <span className="goal-card__meta">{dueText(progress.daysLeft, goal.dueOn)}</span>
    </button>
  );
}
