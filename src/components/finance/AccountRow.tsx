import { ChevronRight } from 'lucide-react';
import type { AccountWithBalance } from '../../domain/ledger';
import { formatMoney } from '../../utils/money';
import { ACCOUNT_KIND_LABEL, AccountIcon } from './icons';

export function AccountRow({ account, onOpen }: { account: AccountWithBalance; onOpen: () => void }) {
  return (
    <button type="button" className="account-row" onClick={onOpen} data-testid="account-row">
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
      </span>
      <span className={`account-row__balance${account.balanceMinor < 0 ? ' amount--expense' : ''}`}>
        {account.kind === 'credit_card' ? `${formatMoney(Math.max(0, -account.balanceMinor), account.currency)} owed` : formatMoney(account.balanceMinor, account.currency)}
      </span>
      <ChevronRight size={18} aria-hidden="true" className="account-row__chevron" />
    </button>
  );
}
