import { goalProgress, type ShownGoal } from '../../domain/plans';
import { todayKey } from '../../domain/ledger';
import { newId } from '../../lib/ids';
import { errorMessage } from '../../services/cloud/cloudErrors';
import { deleteGoal } from '../../store/financeStore';
import { showToast } from '../../store/toastStore';
import { updateUiPreferences } from '../../store/uiPreferencesStore';
import { ConfirmDialog } from '../ConfirmDialog';

/** Takes a goal off Savings: "clear" once it is reached, "delete" before. Accounts are never touched. */
export function ClearGoalDialog({ goal, isOpen, onClose, onDone }: { goal: ShownGoal; isOpen: boolean; onClose: () => void; onDone?: () => void }) {
  const { achieved } = goalProgress(goal, todayKey());
  const verb = achieved ? 'Clear' : 'Delete';
  const remove = async () => {
    onClose();
    try {
      await deleteGoal(goal.id, newId());
      updateUiPreferences((p) => ({ followingGoalIds: p.followingGoalIds.filter((id) => id !== goal.id), cheeredGoalIds: p.cheeredGoalIds.filter((id) => id !== goal.id) }));
      showToast(achieved ? `${goal.name} cleared` : 'Goal deleted');
      onDone?.();
    } catch (cause) {
      showToast(errorMessage(cause), 'error');
    }
  };
  return (
    <ConfirmDialog
      isOpen={isOpen}
      title={`${verb} ${goal.name}?`}
      description={goal.follows ? `${goal.follows.name} and your transactions stay.` : 'Your transactions stay.'}
      confirmLabel={`${verb} goal`}
      destructive={!achieved}
      onCancel={onClose}
      onConfirm={() => void remove()}
    />
  );
}
