import { useEffect } from 'react';
import { goalCheers } from '../domain/plans';
import { useFinance } from '../store/financeStore';
import { showToast } from '../store/toastStore';
import { updateUiPreferences, useUiPreferences } from '../store/uiPreferencesStore';
import { celebrate } from '../utils/celebrate';
import { useGoals } from './useGoals';

/** After the message and the effect of what was just saved. */
const AFTER_MS = 1200;

/** Confetti when an account brings the goal that follows it to its target, once each time. */
export function useGoalCheers(paused: boolean, onOpen: (goalId: string) => void): void {
  const goals = useGoals();
  const cheered = useUiPreferences((p) => p.cheeredGoalIds);
  const ready = useFinance((s) => s.status === 'ready');
  useEffect(() => {
    if (!ready || paused) return undefined;
    const next = goalCheers(goals, cheered);
    if (next.reached.length === 0 && next.cheeredIds.length === cheered.length) return undefined;
    const timer = window.setTimeout(() => {
      updateUiPreferences(() => ({ cheeredGoalIds: next.cheeredIds }));
      const first = next.reached[0];
      if (!first) return;
      celebrate();
      showToast(`${first.name} reached`, 'success', { label: 'View', onPress: () => onOpen(first.id), lasts: 6000 });
    }, AFTER_MS);
    return () => window.clearTimeout(timer);
  }, [goals, cheered, ready, paused]);
}
