import { ChevronRight } from 'lucide-react';
import type { AccountWithBalance } from '../../domain/ledger';
import { useCardMorph } from '../../hooks/useCardMorph';
import { formatMoney } from '../../utils/money';
import { MiniCard, useAccountStyle } from './BankCard';
import { ACCOUNT_KIND_LABEL } from './icons';

/** An account: its card in small, name and kind, and what it holds. */
export function AccountRow({ account, onOpen }: { account: AccountWithBalance; onOpen: () => void }) {
  const isCard = account.kind === 'credit_card';
  const ref = useCardMorph<HTMLButtonElement>(`${isCard ? 'card' : 'account'}:${account.id}`);
  const { last4 } = useAccountStyle(account.id);
  return (
    <button type="button" ref={ref} className="account-row" onClick={onOpen} data-testid="account-row">
      <MiniCard account={account} />
      <span className="account-row__text">
        <span className="account-row__name">{account.name}</span>
        <span className="account-row__meta">
          {last4 ? `•••• ${last4}` : ACCOUNT_KIND_LABEL[account.kind]}
          {account.isDefaultCash && ' · Default'}
          {account.archivedAt && ' · Removed'}
        </span>
      </span>
      <span className={`account-row__balance${account.balanceMinor < 0 && !isCard ? ' amount--expense' : ''}`}>{isCard ? `${formatMoney(Math.max(0, -account.balanceMinor), account.currency)} owed` : formatMoney(account.balanceMinor, account.currency)}</span>
      <ChevronRight size={18} aria-hidden="true" className="account-row__chevron" />
    </button>
  );
}
