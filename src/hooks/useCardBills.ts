import { useMemo } from 'react';
import { todayKey } from '../domain/ledger';
import { addDays, billDueThisMonth, leftOnBill, sumInCurrency, type CardBill } from '../domain/plans';
import { ledgerSummary } from '../services/cloud/planService';
import { useFinance } from '../store/financeStore';
import type { CardView } from './useCards';
import { useCloudQuery } from './useCloudQuery';

export interface CardDue extends CardBill {
  toPayMinor: number;
}

/**
 * What each card's bill still needs this month, worked out from what is owed, the card's statement and
 * due day, and its purchases since that statement. A card that owes money but has no such days is
 * listed in `unknown`; no amount is made up for it.
 */
export function useCardBills(cards: readonly CardView[]) {
  const today = todayKey();
  const rates = useFinance((s) => s.rates);
  const base = useFinance((s) => s.profile?.baseCurrency ?? 'INR');
  const recent = useFinance((s) => s.recent);
  const owing = useMemo(
    () => cards.filter((card) => card.summary.outstandingMinor > 0).map((card) => ({ card, bill: billDueThisMonth(card.details, today) })),
    [cards, today],
  );
  const first = owing.reduce<string | null>((min, { bill }) => (bill && (min === null || bill.statementOn < min) ? bill.statementOn : min), null);
  const since = first ? addDays(first, 1) : null;
  const purchases = useCloudQuery(since ? `card-bills|${since}` : null, () => ledgerSummary(since, null, 'day'));

  return useMemo(() => {
    const perCard = new Map<string, CardDue>();
    const rows = purchases.data;
    for (const { card, bill } of owing) {
      if (!bill || !rows) continue;
      const id = card.account.id;
      const saved = rows.filter((row) => row.kind === 'expense' && row.accountId === id && row.bucket > bill.statementOn).reduce((sum, row) => sum + row.totalMinor, 0);
      // New purchases still on their way to the server are already in what is owed.
      const unsent = recent
        .filter((item) => item.pending && item.version === 1 && item.kind === 'expense' && item.primary?.accountId === id && item.occurredOn > bill.statementOn)
        .reduce((sum, item) => sum + Math.abs(item.primary?.amountMinor ?? 0), 0);
      perCard.set(id, { ...bill, toPayMinor: leftOnBill(card.summary.outstandingMinor, saved + unsent) });
    }
    const dues = [...perCard.values()].filter((due) => due.toPayMinor > 0).sort((a, b) => a.dueOn.localeCompare(b.dueOn));
    return {
      loading: purchases.loading,
      perCard,
      total: sumInCurrency(owing.flatMap(({ card }) => { const due = perCard.get(card.account.id); return due ? [{ totalMinor: due.toPayMinor, currency: card.account.currency }] : []; }), base, rates.quotes),
      /** Earliest bill that still needs money. */
      next: dues[0] ?? null,
      /** Some of the amount is on a statement that has not closed yet, so it can still grow. */
      open: dues.some((due) => due.statementOn >= today),
      /** Cards that owe money but whose bill can't be worked out. */
      unknown: purchases.loading ? [] : owing.filter(({ card }) => !perCard.has(card.account.id)).map(({ card, bill }) => ({ name: card.account.name, needsDays: bill === null })),
    };
  }, [owing, purchases.data, purchases.loading, recent, base, rates, today]);
}
