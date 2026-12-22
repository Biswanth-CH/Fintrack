import { useMemo } from 'react';
import { sumInCurrency } from '../domain/plans';
import { useFinance } from '../store/financeStore';
import type { CardView } from './useCards';

/** This month's purchases on each card (its own currency) and on all of them (base currency). */
export function useMonthCardSpend(cards: readonly CardView[]) {
  const monthSummary = useFinance((s) => s.monthSummary);
  const rates = useFinance((s) => s.rates);
  const base = useFinance((s) => s.profile?.baseCurrency ?? 'INR');
  return useMemo(() => {
    const purchases = monthSummary.filter((row) => row.kind === 'expense' && row.accountKind === 'credit_card');
    const perCard = new Map(cards.map(({ account }) => [account.id, sumInCurrency(purchases.filter((row) => row.accountId === account.id), account.currency, rates.quotes).totalMinor]));
    return { base, perCard, total: sumInCurrency(purchases, base, rates.quotes) };
  }, [cards, monthSummary, rates, base]);
}
