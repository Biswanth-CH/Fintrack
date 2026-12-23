import { useMemo } from 'react';
import { followGoals, type ShownGoal } from '../domain/plans';
import { useFinance } from '../store/financeStore';
import { useUiPreferences } from '../store/uiPreferencesStore';

/** The savings goals with what they hold right now. Every screen reads them here, so all agree. */
export function useGoals(): ShownGoal[] {
  const goals = useFinance((s) => s.goals);
  const accounts = useFinance((s) => s.accounts);
  const following = useUiPreferences((p) => p.followingGoalIds);
  return useMemo(() => followGoals(goals, accounts, following), [goals, accounts, following]);
}
