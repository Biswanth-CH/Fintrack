import { useMemo } from 'react';
import { budgetLines, budgetOverview, sumInCurrency } from '../domain/plans';
import { useFinance } from '../store/financeStore';
import { useUiPreferences } from '../store/uiPreferencesStore';

/** This month's budget lines and overview, recomputed when the store changes. */
export function useBudgets() {
  const categories = useFinance((s) => s.categories);
  const budgets = useFinance((s) => s.budgets);
  const monthSummary = useFinance((s) => s.monthSummary);
  const base = useFinance((s) => s.profile?.baseCurrency ?? 'INR');
  const rates = useFinance((s) => s.rates);
  const groups = useUiPreferences((p) => p.budgetGroups);
  return useMemo(() => {
    const lines = budgetLines(categories, budgets, monthSummary, base, rates.quotes, groups);
    const overview = budgetOverview(lines, monthSummary, base, rates.quotes);
    /** Month income in a given currency (for percentage budgets in that currency). */
    const incomeIn = (currency: string) => sumInCurrency(monthSummary.filter((r) => r.kind === 'income'), currency, rates.quotes).totalMinor;
    return { lines, overview, base, incomeIn };
  }, [categories, budgets, monthSummary, base, rates, groups]);
}
