import type { CSSProperties, ReactNode } from 'react';
import { Check } from 'lucide-react';
import { NO_ACCOUNT_STYLE, type AccountStyle } from '../../domain/uiPreferences';
import { useUiPreferences } from '../../store/uiPreferencesStore';
import type { AccountKind } from '../../types/finance';
import { bankMark } from '../../utils/banks';
import { cardGradient, defaultCardColor, noteColors } from '../../utils/cardColor';
import { currencySymbol } from '../../utils/money';
import { AccountIcon } from './icons';
import { CardChip } from './CardArt';
import { NotePrint } from './NotePrint';

export interface CardIdentity {
  id: string;
  kind: AccountKind;
  name: string;
  currency: string;
}

export function useAccountStyle(id: string): AccountStyle {
  return useUiPreferences((p) => p.accountStyles[id]) ?? NO_ACCOUNT_STYLE;
}

export function accountColor(account: Pick<CardIdentity, 'id' | 'kind'>, look: AccountStyle): string {
  return look.color ?? defaultCardColor(account.id, account.kind, look.bank);
}

/** The colours of the card, or of the banknote for cash, as CSS variables. */
export function cardVars(kind: AccountKind, color: string): CSSProperties {
  const { from, to, ink } = kind === 'cash' ? noteColors(color) : cardGradient(color);
  return { ['--card-from' as string]: from, ['--card-to' as string]: to, ['--card-ink' as string]: ink };
}

/** Cash is a banknote, everything else a card. */
export function cardClass(kind: AccountKind): string {
  return `bank-card${kind === 'cash' ? ' bank-card--note' : ''}`;
}

/** Names this long are written smaller, so they show in full without a tall card. */
const LONG_NAME = 26;

/** What is written on an account's card. Phrasing content only, so it can sit inside a button. */
export function BankCardFace({ account, look, label, value, picked = false }: { account: CardIdentity; look: AccountStyle; label: string; value: ReactNode; picked?: boolean }) {
  const isCash = account.kind === 'cash';
  const typed = look.bank.trim();
  const bank = isCash || typed.toLowerCase() === account.name.trim().toLowerCase() ? '' : typed;
  const check = picked && (
    <span className="bank-card__mark bank-card__mark--picked">
      <Check size={14} aria-hidden="true" />
    </span>
  );
  const name = <span className={`bank-card__name${account.name.length > LONG_NAME ? ' bank-card__name--long' : ''}`}>{account.name}</span>;
  const figure = (
    <span className="bank-card__figure">
      <span className="bank-card__label">{label}</span>
      {/* A long amount is written smaller instead of breaking (controls.css). */}
      <span className="bank-card__value" style={typeof value === 'string' ? { ['--chars' as string]: value.length } : undefined}>
        {value}
      </span>
    </span>
  );
  if (isCash) {
    return (
      <>
        <NotePrint symbol={currencySymbol(account.currency)} />
        <span className="bank-card__row">
          {name}
          {check}
        </span>
        {figure}
      </>
    );
  }
  // Two columns from top to bottom: what it is on the left, the bank, the digits and the check on the right.
  return (
    <>
      <span className="bank-card__row bank-card__row--top">
        {account.kind === 'bank' || account.kind === 'credit_card' ? <CardChip /> : <span />}
        <span className="bank-card__corner">
          {bank && <span className="bank-card__bank">{bank}</span>}
          <AccountIcon kind={account.kind} size={18} />
        </span>
      </span>
      <span className="bank-card__who">
        {name}
        {(look.last4 || look.owner) && (
          <span className="bank-card__details">
            {look.owner && <span className="bank-card__owner">{look.owner}</span>}
            {look.last4 && (
              <span className="bank-card__number">
                <span aria-hidden="true">•• </span>
                <span className="visually-hidden">ending </span>
                {look.last4}
              </span>
            )}
          </span>
        )}
      </span>
      <span className="bank-card__row bank-card__row--foot">
        {figure}
        {check}
      </span>
    </>
  );
}

/** What a card shows while it waits at the side of the stack: whose it is and its last digits. */
export function BankCardSide({ name, last4 }: { name: string; last4?: string }) {
  return (
    <span className="bank-card__side" aria-hidden="true">
      <span className="bank-card__side-name">{name}</span>
      {last4 && <span>{last4}</span>}
    </span>
  );
}

/** An account as the card (or note) it is, in the colour, bank, name and last digits its owner gave it. */
export function BankCard({ account, look: draft, label, value, large = false }: { account: CardIdentity; look?: AccountStyle; label: string; value: ReactNode; large?: boolean }) {
  const saved = useAccountStyle(account.id);
  const look = draft ?? saved;
  return (
    <span className={`${cardClass(account.kind)}${large ? ' bank-card--large' : ''}`} style={cardVars(account.kind, accountColor(account, look))} data-testid="bank-card">
      <BankCardFace account={account} look={look} label={label} value={value} />
    </span>
  );
}

/** The same card as a thumbnail, for rows. */
export function MiniCard({ account }: { account: Pick<CardIdentity, 'id' | 'kind' | 'currency'> }) {
  const look = useAccountStyle(account.id);
  const isCash = account.kind === 'cash';
  const bank = isCash ? null : bankMark(look.bank);
  return (
    <span className={`mini-card${isCash ? ' mini-card--note' : ''}`} style={cardVars(account.kind, accountColor(account, look))} aria-hidden="true">
      {isCash ? <span className="mini-card__symbol">{currencySymbol(account.currency)}</span> : bank ? <span className="mini-card__brand">{bank.short}</span> : <AccountIcon kind={account.kind} size={16} />}
    </span>
  );
}
