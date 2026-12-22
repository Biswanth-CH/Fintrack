import { CreditCard } from 'lucide-react';
import { todayKey } from '../../domain/ledger';
import { formatPercent, type CardStatus } from '../../domain/plans';
import { useCardMorph } from '../../hooks/useCardMorph';
import type { CardDue } from '../../hooks/useCardBills';
import type { CardView } from '../../hooks/useCards';
import { formatMoney } from '../../utils/money';
import { Facts } from './Facts';
import { formatDay } from './format';
import { ProgressBar } from './ProgressBar';

export function cardStatusText(status: CardStatus, nextDueOn: string | null): string {
  const due = nextDueOn ? formatDay(nextDueOn, todayKey()) : '';
  switch (status) {
    case 'clear':
      return 'Nothing owed';
    case 'credit':
      return 'Credit balance';
    case 'over_limit':
      return 'Over the limit';
    case 'due_soon':
      return `Payment due ${due}`;
    case 'due':
      return `Next due ${due}`;
    case 'outstanding':
      return 'Balance outstanding';
  }
}

export function limitTone(card: CardView): 'over' | 'near' | 'ok' {
  return card.summary.status === 'over_limit' ? 'over' : card.summary.utilizationBasisPoints >= 8000 ? 'near' : 'ok';
}

/** One card, one fact per line: what this month's bill still needs, spending, outstanding, available credit, limit used. */
export function CardTile({ card, due, spentMinor, onOpen }: { card: CardView; due?: CardDue; spentMinor: number; onOpen: () => void }) {
  const { account, summary } = card;
  const c = account.currency;
  const ref = useCardMorph<HTMLButtonElement>(`card:${account.id}`);
  return (
    <button type="button" ref={ref} className="card-tile" onClick={onOpen} data-testid="card-tile">
      <span className="card-tile__name">
        <CreditCard size={18} aria-hidden="true" /> {account.name}
      </span>
      <span className={`status-pill status-pill--${summary.status}`}>{cardStatusText(summary.status, summary.nextDueOn)}</span>
      <Facts
        inline
        items={[
          due && { label: 'To pay this month', value: formatMoney(due.toPayMinor, c), strong: true },
          { label: 'Monthly spending', value: formatMoney(spentMinor, c), strong: !due },
          { label: 'Outstanding', value: formatMoney(Math.max(0, summary.outstandingMinor), c) },
          { label: 'Available credit', value: formatMoney(summary.availableMinor, c) },
        ]}
      />
      <ProgressBar basisPoints={summary.utilizationBasisPoints} tone={limitTone(card)} label={`${account.name}: ${formatPercent(summary.utilizationBasisPoints)} of limit used`} />
      <span className="goal-card__meta">
        {formatPercent(summary.utilizationBasisPoints)} of the {formatMoney(summary.limitMinor, c)} limit used
      </span>
    </button>
  );
}
