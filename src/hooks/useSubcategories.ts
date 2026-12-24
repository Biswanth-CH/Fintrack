import { useMemo } from 'react';
import { subcategoriesMissing } from '../services/cloud/subcategoryService';
import { useFinance } from '../store/financeStore';
import { useUiPreferences } from '../store/uiPreferencesStore';
import type { Subcategory } from '../types/finance';

const NONE: Subcategory[] = [];

/** Switched on, and the database can keep them. */
export function useSubcategoriesOn(): boolean {
  useFinance((s) => s.loadedAt); // looked at again after each read
  return useUiPreferences((p) => p.subcategoriesOn) && !subcategoriesMissing();
}

/** The subcategories of one category; none while they are switched off. */
export function useSubcategories(categoryId: string | null | undefined): readonly Subcategory[] {
  const on = useSubcategoriesOn();
  const all = useFinance((s) => s.subcategories);
  return useMemo(() => (on && categoryId ? all.filter((each) => each.categoryId === categoryId) : NONE), [on, all, categoryId]);
}

/** Its name, unless it is gone or subcategories are switched off. */
export function useSubcategoryName(id: string | null | undefined): string | null {
  const on = useSubcategoriesOn();
  return useFinance((s) => (on && id ? (s.subcategories.find((each) => each.id === id)?.name ?? null) : null));
}
