import { ChevronRight } from 'lucide-react';
import type { AccountWithBalance } from '../../domain/ledger';
import { useCardMorph } from '../../hooks/useCardMorph';
import { formatMoney } from '../../utils/money';
import { ACCOUNT_KIND_LABEL, AccountIcon } from './icons';

/** An account, top to bottom: name, what it is, balance. */
export function AccountRow({ account, onOpen }: { account: AccountWithBalance; onOpen: () => void }) {
  const isCard = account.kind === 'credit_card';
  const ref = useCardMorph<HTMLButtonElement>(`${isCard ? 'card' : 'account'}:${account.id}`);
  return (
    <button type="button" ref={ref} className="account-row" onClick={onOpen} data-testid="account-row">
      <span className={`account-row__icon account-row__icon--${account.kind}`}>
        <AccountIcon kind={account.kind} />
      </span>
      <span className="account-row__text">
        <span className="account-row__name">{account.name}</span>
        <span className="account-row__meta">
          {ACCOUNT_KIND_LABEL[account.kind]} · {account.currency}
          {account.isDefaultCash && ' · Default'}
          {account.archivedAt && ' · Removed'}
        </span>
        <span className={`account-row__balance${account.balanceMinor < 0 && !isCard ? ' amount--expense' : ''}`}>
          {isCard ? `${formatMoney(Math.max(0, -account.balanceMinor), account.currency)} owed` : formatMoney(account.balanceMinor, account.currency)}
        </span>
      </span>
      <ChevronRight size={18} aria-hidden="true" className="account-row__chevron" />
    </button>
  );
}
