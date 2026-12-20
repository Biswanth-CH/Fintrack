import { useMemo } from 'react';
import { todayKey, type AccountWithBalance } from '../domain/ledger';
import { cardSummary, type CardSummary } from '../domain/plans';
import { useFinance } from '../store/financeStore';
import type { CreditCardDetails } from '../types/finance';

export interface CardView {
  account: AccountWithBalance;
  details: CreditCardDetails | undefined;
  summary: CardSummary;
}

/** Active credit cards with their outstanding, available credit and due date. */
export function useCards(includeRemoved = false): CardView[] {
  const accounts = useFinance((s) => s.accounts);
  const details = useFinance((s) => s.cardDetails);
  return useMemo(() => {
    const today = todayKey();
    return accounts
      .filter((a) => a.kind === 'credit_card' && (includeRemoved || a.archivedAt === null))
      .map((account) => {
        const d = details.find((x) => x.accountId === account.id);
        return { account, details: d, summary: cardSummary(account, d, today) };
      });
  }, [accounts, details, includeRemoved]);
}
