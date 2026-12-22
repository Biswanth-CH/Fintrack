import type { ReactNode } from 'react';
import type { CardDue } from '../../hooks/useCardBills';
import type { CardView } from '../../hooks/useCards';
import { formatMoney } from '../../utils/money';
import { DueText } from './CardBillNote';
import { CardHead } from './CardHead';

/**
 * What this card needs this month, always in the same highlighted place: also when it is nothing, and
 * when it can't be known because the card has no statement or due day (no amount is made up then).
 */
export function CardDuePanel({ card, due, loading, note }: { card: CardView; due?: CardDue; loading: boolean; note?: ReactNode }) {
  const c = card.account.currency;
  const days = card.details?.statementDay && card.details.dueDay;
  const [state, value, sub]: ['due' | 'clear' | 'unknown', string, ReactNode] =
    card.summary.outstandingMinor <= 0
      ? ['clear', formatMoney(0, c), 'Nothing due']
      : due
        ? due.toPayMinor > 0
          ? ['due', formatMoney(due.toPayMinor, c), <DueText key="due" bill={due} />]
          : ['clear', formatMoney(0, c), 'Paid for this month']
        : !days
          ? ['unknown', 'Not set', 'Add its statement and due day']
          : ['unknown', loading ? '…' : 'Not known', loading ? '' : 'Couldn’t work out the bill'];
  return (
    <span className={`due-panel due-panel--${state}`}>
      <CardHead title="To pay this month" value={value} sub={sub} note={note} testId="card-to-pay" />
    </span>
  );
}
