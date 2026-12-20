import { CreditCard } from 'lucide-react';
import { todayKey } from '../../domain/ledger';
import { formatPercent, type CardStatus } from '../../domain/plans';
import type { CardView } from '../../hooks/useCards';
import { formatMoney } from '../../utils/money';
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

/** Card name, currency, limit, outstanding, available credit, due date and payment status. */
export function CardTile({ card, onOpen }: { card: CardView; onOpen: () => void }) {
  const { account, summary } = card;
  const c = account.currency;
  const tone = summary.status === 'over_limit' ? 'over' : summary.utilizationBasisPoints >= 8000 ? 'near' : 'ok';
  return (
    <button type="button" className="card-tile" onClick={onOpen} data-testid="card-tile">
      <span className="card-tile__top">
        <span className="card-tile__name">
          <CreditCard size={16} aria-hidden="true" /> {account.name} <span className="card-tile__currency">{c}</span>
        </span>
        <span className={`status-pill status-pill--${summary.status}`}>{cardStatusText(summary.status, summary.nextDueOn)}</span>
      </span>
      <span className="card-tile__figures">
        <span>
          <span className="metric__label">Outstanding</span>
          <span className="card-tile__value">{formatMoney(Math.max(0, summary.outstandingMinor), c)}</span>
        </span>
        <span>
          <span className="metric__label">Available</span>
          <span className="card-tile__value">{formatMoney(summary.availableMinor, c)}</span>
        </span>
        <span>
          <span className="metric__label">Limit</span>
          <span className="card-tile__value">{formatMoney(summary.limitMinor, c)}</span>
        </span>
      </span>
      <ProgressBar basisPoints={summary.utilizationBasisPoints} tone={tone} label={`${account.name}: ${formatPercent(summary.utilizationBasisPoints)} of limit used`} />
      <span className="goal-card__meta">{formatPercent(summary.utilizationBasisPoints)} of limit used</span>
    </button>
  );
}
