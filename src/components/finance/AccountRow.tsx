import { ChevronRight } from 'lucide-react';
import type { AccountWithBalance } from '../../domain/ledger';
import { useCardMorph } from '../../hooks/useCardMorph';
import { useBalanceText } from '../../hooks/useBalanceText';
import { MiniCard, useAccountStyle } from './BankCard';
import { ACCOUNT_KIND_LABEL } from './icons';

/** An account: its card in small, name and kind, and what it holds. */
export function AccountRow({ account, onOpen }: { account: AccountWithBalance; onOpen: () => void }) {
  const isCard = account.kind === 'credit_card';
  const ref = useCardMorph<HTMLButtonElement>(`${isCard ? 'card' : 'account'}:${account.id}`);
  const { hidden, balance } = useBalanceText();
  const { last4, bank } = useAccountStyle(account.id);
  return (
    <button type="button" ref={ref} className="account-row" onClick={onOpen} data-testid="account-row">
      <MiniCard account={account} />
      <span className="account-row__text">
        <span className="account-row__name">{account.name}</span>
        <span className="account-row__meta">
          {account.kind === 'cash' ? ACCOUNT_KIND_LABEL.cash : [bank, last4 && `•••• ${last4}`].filter(Boolean).join(' ') || ACCOUNT_KIND_LABEL[account.kind]}
          {account.isDefaultCash && ' · Default'}
          {account.archivedAt && ' · Removed'}
        </span>
      </span>
      <span className={`account-row__balance${account.balanceMinor < 0 && !hidden ? ' amount--expense' : ''}`}>{isCard ? `${balance(Math.max(0, -account.balanceMinor), account.currency)} owed` : balance(account.balanceMinor, account.currency)}</span>
      <ChevronRight size={18} aria-hidden="true" className="account-row__chevron" />
    </button>
  );
}
