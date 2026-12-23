import { todayKey } from '../../domain/ledger';
import { formatPercent, type CardStatus } from '../../domain/plans';
import { useCardMorph } from '../../hooks/useCardMorph';
import type { CardDue } from '../../hooks/useCardBills';
import type { CardView } from '../../hooks/useCards';
import { useBalanceText } from '../../hooks/useBalanceText';
import { formatMoney } from '../../utils/money';
import { BankCard } from './BankCard';
import { CardDuePanel } from './CardDuePanel';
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

/** The card itself (name, digits, available credit), under it what it needs this month, then the rest: owed, spent, limit used. */
export function CardTile({ card, due, loading, spentMinor, onOpen }: { card: CardView; due?: CardDue; loading: boolean; spentMinor: number; onOpen: () => void }) {
  const { account, summary } = card;
  const { balance } = useBalanceText();
  const c = account.currency;
  const ref = useCardMorph<HTMLButtonElement>(`card:${account.id}`);
  return (
    <button type="button" ref={ref} className="card-tile" onClick={onOpen} data-testid="card-tile">
      <BankCard account={account} label="Available credit" value={balance(summary.availableMinor, c)} />
      <CardDuePanel card={card} due={due} loading={loading} />
      <Facts
        inline
        row
        items={[
          { label: 'Outstanding', value: formatMoney(Math.max(0, summary.outstandingMinor), c) },
          { label: 'Spent this month', value: formatMoney(spentMinor, c) },
        ]}
      />
      <ProgressBar basisPoints={summary.utilizationBasisPoints} tone={limitTone(card)} label={`${account.name}: ${formatPercent(summary.utilizationBasisPoints)} of limit used`} />
      <span className="home-card__line">
        <span>
          {formatPercent(summary.utilizationBasisPoints)} of {formatMoney(summary.limitMinor, c)} used
        </span>
        {(summary.status === 'over_limit' || summary.status === 'credit') && <span className={`status-pill status-pill--${summary.status}`}>{cardStatusText(summary.status, summary.nextDueOn)}</span>}
      </span>
    </button>
  );
}
