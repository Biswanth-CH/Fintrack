import { useMemo } from 'react';
import { todayKey } from '../domain/ledger';
import { orderIds, rankCategories } from '../domain/uiPreferences';
import { useFinance } from '../store/financeStore';
import { useUiPreferences } from '../store/uiPreferencesStore';
import type { Category, CategoryKind } from '../types/finance';
import { useHistorySample } from './useHistorySample';

/** Active categories of one kind in the person's order: their own, or most used first. */
export function useOrderedCategories(kind: CategoryKind): Category[] {
  const categories = useFinance((s) => s.categories);
  const sort = useUiPreferences((p) => p.categorySort);
  const order = useUiPreferences((p) => p.categoryOrder);
  const history = useHistorySample();
  return useMemo(() => {
    const active = categories.filter((c) => c.kind === kind && c.archivedAt === null);
    if (sort === 'smart') return rankCategories(active, history, todayKey());
    const byId = new Map(active.map((c) => [c.id, c]));
    return orderIds([...byId.keys()], order).flatMap((id) => byId.get(id) ?? []);
  }, [categories, kind, sort, order, history]);
}
