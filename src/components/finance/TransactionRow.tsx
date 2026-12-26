import { ArrowLeftRight, Check, Scale } from 'lucide-react';
import { todayKey } from '../../domain/ledger';
import { useSubcategoryName } from '../../hooks/useSubcategories';
import type { TransactionListItem } from '../../types/finance';
import { formatMoney } from '../../utils/money';
import { CategoryBadge } from './icons';
import { formatDay } from './format';

const KIND_LABEL: Partial<Record<TransactionListItem['kind'], string>> = {
  transfer: 'Transfer',
  card_payment: 'Card payment',
  adjustment: 'Balance adjustment',
  opening_balance: 'Opening balance',
};

/** How the row's amount reads: + income, − expense, neutral for transfers. */
export function rowAmount(item: TransactionListItem): { text: string; tone: 'income' | 'expense' | 'neutral' } {
  if (!item.primary) return { text: '—', tone: 'neutral' };
  const { amountMinor, currency } = item.primary;
  if (item.kind === 'transfer' || item.kind === 'card_payment') return { text: formatMoney(Math.abs(amountMinor), currency), tone: 'neutral' };
  const sign = amountMinor < 0 ? '−' : '+';
  return { text: `${sign}${formatMoney(Math.abs(amountMinor), currency)}`, tone: amountMinor < 0 ? 'expense' : 'income' };
}

export function rowTitle(item: TransactionListItem): string {
  return item.description || KIND_LABEL[item.kind] || 'Transaction';
}

export function rowSubtitle(item: TransactionListItem, subcategory: string | null = null): string {
  if (item.kind === 'transfer' || item.kind === 'card_payment') return `${item.primary?.accountName ?? '?'} → ${item.counter?.accountName ?? '?'}`;
  return [item.categoryName ?? KIND_LABEL[item.kind], subcategory, item.primary?.accountName].filter(Boolean).join(' · ');
}

/** Title with its category and account on the left, the amount with its date on the right. */
export function TransactionRow({ item, onOpen, showDate = true, selected }: { item: TransactionListItem; onOpen?: () => void; showDate?: boolean; /** Set while several are being picked: a box to tick in front. */ selected?: boolean }) {
  const amount = rowAmount(item);
  const subcategory = useSubcategoryName(item.subcategoryId);
  const isMove = item.kind === 'transfer' || item.kind === 'card_payment';
  const picking = selected !== undefined;
  const content = (
    <>
      {picking && (
        <span className="menu__box" aria-hidden="true">
          <Check size={14} strokeWidth={3} />
        </span>
      )}
      {isMove || item.kind === 'adjustment' || item.kind === 'opening_balance' ? (
        <span className="tx-row__icon">{isMove ? <ArrowLeftRight size={20} aria-hidden="true" /> : <Scale size={20} aria-hidden="true" />}</span>
      ) : (
        <CategoryBadge icon={item.categoryIcon} />
      )}
      <span className="tx-row__text">
        <span className="tx-row__title">{rowTitle(item)}</span>
        <span className="tx-row__meta">{rowSubtitle(item, subcategory)}</span>
      </span>
      <span className="tx-row__end">
        <span className={`tx-row__amount amount--${amount.tone}`}>{amount.text}</span>
        {(showDate || item.pending) && <span className="tx-row__meta tx-row__meta--quiet">{item.pending ? 'Not synced yet' : formatDay(item.occurredOn, todayKey())}</span>}
      </span>
    </>
  );
  return onOpen ? (
    <button type="button" className="tx-row" onClick={onOpen} {...(picking ? { role: 'checkbox', 'aria-checked': selected } : {})} data-testid="transaction-row">
      {content}
    </button>
  ) : (
    <div className="tx-row">{content}</div>
  );
}
