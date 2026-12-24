import { useEffect, useMemo, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import type { AccountWithBalance } from '../../domain/ledger';
import { NO_ACCOUNT_STYLE } from '../../domain/uiPreferences';
import { useCards } from '../../hooks/useCards';
import { useUiPreferences } from '../../store/uiPreferencesStore';
import { useBalanceText } from '../../hooks/useBalanceText';
import { prefersReducedMotion } from '../../utils/motion';
import { Modal } from '../Modal';
import { BankCardFace, MiniCard, accountColor, cardClass, cardVars } from './BankCard';

interface AccountCarouselProps {
  accounts: readonly AccountWithBalance[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  labelledBy: string;
  /** Adds a first card that picks no account; `onSelect` gets ''. */
  noneLabel?: string;
  testId?: string;
}

/**
 * The one way to choose an account anywhere in the app: swipe through the cards or tap one. After a
 * swipe, the card resting in the middle is the one selected.
 */
export function AccountCarousel({ accounts, selectedId, onSelect, labelledBy, noneLabel, testId = 'tx-account' }: AccountCarouselProps) {
  const track = useRef<HTMLDivElement>(null);
  const swiped = useRef(false);
  const timer = useRef(0);
  const placed = useRef(false);
  const [listed, setListed] = useState(false);
  const { balance } = useBalanceText();
  const looks = useUiPreferences((p) => p.accountStyles);
  const creditCards = useCards(true);
  const available = useMemo(() => new Map(creditCards.map((card) => [card.account.id, card.summary.availableMinor])), [creditCards]);
  const order = accounts.map((account) => account.id).join(',');

  // Keeps the chosen card in the middle, also when it was chosen for the person (another method, another list).
  useEffect(() => {
    const node = track.current;
    const card = node?.querySelector<HTMLElement>(`[data-card="${selectedId ?? ''}"]`);
    if (node && card) node.scrollTo({ left: card.offsetLeft - (node.clientWidth - card.offsetWidth) / 2, behavior: placed.current && !prefersReducedMotion() ? 'smooth' : 'auto' });
    placed.current = true;
  }, [selectedId, order]);
  useEffect(() => () => window.clearTimeout(timer.current), []);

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
      if (nearest !== undefined && nearest !== (selectedId ?? '')) onSelect(nearest);
    }, 140);
  };

  const valueOf = (account: AccountWithBalance) => balance(account.kind === 'credit_card' ? (available.get(account.id) ?? 0) : account.balanceMinor, account.currency);
  const none = !selectedId;
  return (
    <>
    <div
      ref={track}
      className={`carousel${accounts.length === 1 && !noneLabel ? ' carousel--single' : ''}`}
      role="radiogroup"
      aria-labelledby={labelledBy}
      data-gesture=""
      data-testid={testId}
      onScroll={onScroll}
      onTouchMove={() => {
        swiped.current = true;
      }}
    >
      {/* In the room before the first card: every account in a list, for when there are many to swipe past. */}
      {accounts.length > 1 && (
        <button type="button" className="carousel__all" onClick={() => setListed(true)} aria-label="Choose from a list" data-testid="account-list">
          <span>Choose</span>
        </button>
      )}
      {noneLabel && (
        <button type="button" role="radio" aria-checked={none} data-card="" className={`bank-card bank-card--none${none ? ' is-selected' : ''}`} onClick={() => onSelect('')} data-testid="account-none">
          <span className="bank-card__row">
            <span className="bank-card__name">{noneLabel}</span>
            {none && (
              <span className="bank-card__mark bank-card__mark--picked">
                <Check size={15} aria-hidden="true" />
              </span>
            )}
          </span>
        </button>
      )}
      {accounts.map((account) => {
        const selected = account.id === selectedId;
        const look = looks[account.id] ?? NO_ACCOUNT_STYLE;
        const isCard = account.kind === 'credit_card';
        return (
          <button
            key={account.id}
            type="button"
            role="radio"
            aria-checked={selected}
            data-card={account.id}
            className={`${cardClass(account.kind)}${selected ? ' is-selected' : ''}`}
            style={cardVars(account.kind, accountColor(account, look))}
            onClick={() => onSelect(account.id)}
            data-testid="account-option"
          >
            <BankCardFace account={account} look={look} picked={selected} label={isCard ? 'Available credit' : 'Balance'} value={valueOf(account)} />
          </button>
        );
      })}
    </div>
    <Modal isOpen={listed} onClose={() => setListed(false)} title="Account">
      <div className="account-choices" role="radiogroup" aria-label="Account">
        {accounts.map((account) => (
          <button
            key={account.id}
            type="button"
            role="radio"
            aria-checked={account.id === selectedId}
            className="account-choice"
            onClick={() => {
              onSelect(account.id);
              setListed(false);
            }}
            data-testid="account-choice"
          >
            <MiniCard account={account} />
            <span className="account-choice__name">{account.name}</span>
            <span className="account-choice__value">{valueOf(account)}</span>
            <span className="account-choice__mark">{account.id === selectedId && <Check size={18} aria-hidden="true" />}</span>
          </button>
        ))}
      </div>
    </Modal>
    </>
  );
}
