import { useEffect, useRef } from 'react';
import { Check } from 'lucide-react';
import type { AccountWithBalance } from '../../domain/ledger';
import { formatPercent } from '../../domain/plans';
import type { CardView } from '../../hooks/useCards';
import { formatMoney } from '../../utils/money';
import { AccountIcon } from './icons';

/** Accounts for the chosen payment method, right under it: one tap, no dropdown. */
export function AccountPicker({ accounts, selectedId, onSelect, labelledBy }: { accounts: readonly AccountWithBalance[]; selectedId: string | null; onSelect: (id: string) => void; labelledBy: string }) {
  return (
    <div className="account-picker cascade" role="radiogroup" aria-labelledby={labelledBy} data-testid="tx-account">
      {accounts.map((account) => (
        <button key={account.id} type="button" role="radio" aria-checked={account.id === selectedId} className={`account-option${account.id === selectedId ? ' is-selected' : ''}`} onClick={() => onSelect(account.id)} data-testid="account-option">
          <span className={`account-row__icon account-row__icon--${account.kind}`}>
            <AccountIcon kind={account.kind} />
          </span>
          <span className="account-row__text">
            <span className="account-row__name">{account.name}</span>
            <span className="account-row__meta">{formatMoney(account.balanceMinor, account.currency)}</span>
          </span>
          {account.id === selectedId && <Check size={18} aria-hidden="true" />}
        </button>
      ))}
    </div>
  );
}

/**
 * Credit cards as cards: swipe through them or tap one. The card resting in the middle after a swipe
 * is the one selected. Bank name and card number are not stored by FinTrack yet, so they are not shown.
 */
export function CardCarousel({ cards, selectedId, onSelect, labelledBy }: { cards: readonly CardView[]; selectedId: string | null; onSelect: (id: string) => void; labelledBy: string }) {
  const track = useRef<HTMLDivElement>(null);
  const swiped = useRef(false);
  const timer = useRef(0);

  const centre = (id: string | null, behavior: ScrollBehavior) => {
    const node = track.current;
    const card = id ? node?.querySelector<HTMLElement>(`[data-card="${id}"]`) : null;
    if (node && card) node.scrollTo({ left: card.offsetLeft - (node.clientWidth - card.offsetWidth) / 2, behavior });
  };
  const initial = useRef(selectedId);
  useEffect(() => {
    centre(initial.current, 'auto');
    return () => window.clearTimeout(timer.current);
  }, []);

  const onScroll = () => {
    if (!swiped.current) return;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      const node = track.current;
      swiped.current = false;
      if (!node) return;
      const middle = node.scrollLeft + node.clientWidth / 2;
      const distance = (element: HTMLElement) => Math.abs(element.offsetLeft + element.offsetWidth / 2 - middle);
      const nearest = [...node.querySelectorAll<HTMLElement>('[data-card]')].sort((a, b) => distance(a) - distance(b))[0]?.dataset.card;
      if (nearest) onSelect(nearest);
    }, 140);
  };

  return (
    <div
      ref={track}
      className="carousel"
      role="radiogroup"
      aria-labelledby={labelledBy}
      data-gesture=""
      data-testid="tx-account"
      onScroll={onScroll}
      onTouchMove={() => {
        swiped.current = true;
      }}
    >
      {cards.map(({ account, summary }) => {
        const selected = account.id === selectedId;
        return (
          <button
            key={account.id}
            type="button"
            role="radio"
            aria-checked={selected}
            data-card={account.id}
            className={`bank-card${selected ? ' is-selected' : ''}`}
            onClick={() => {
              onSelect(account.id);
              centre(account.id, 'smooth');
            }}
            data-testid="card-option"
          >
            <span className="bank-card__name">{account.name}</span>
            <span className="bank-card__label">Available credit</span>
            <span className="bank-card__value">{formatMoney(summary.availableMinor, account.currency)}</span>
            <span className="bank-card__meta">{formatPercent(summary.utilizationBasisPoints)} of limit used</span>
            {selected && (
              <span className="bank-card__check">
                <Check size={16} aria-hidden="true" />
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
