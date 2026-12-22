import type { CSSProperties, ReactNode } from 'react';
import { Check } from 'lucide-react';
import { NO_ACCOUNT_STYLE, type AccountStyle } from '../../domain/uiPreferences';
import { useUiPreferences } from '../../store/uiPreferencesStore';
import type { AccountKind } from '../../types/finance';
import { cardGradient, defaultCardColor } from '../../utils/cardColor';
import { AccountIcon } from './icons';

export interface CardIdentity {
  id: string;
  kind: AccountKind;
  name: string;
}

export function useAccountStyle(id: string): AccountStyle {
  return useUiPreferences((p) => p.accountStyles[id]) ?? NO_ACCOUNT_STYLE;
}

/** The card's gradient and text colour as CSS variables. */
export function cardVars(id: string, kind: AccountKind, color: string | null): CSSProperties {
  const { from, to, ink } = cardGradient(color ?? defaultCardColor(id, kind));
  return { ['--card-from' as string]: from, ['--card-to' as string]: to, ['--card-ink' as string]: ink };
}

/** What is written on an account's card. Phrasing content only, so it can sit inside a button. */
export function BankCardFace({ account, look, label, value, picked = false }: { account: CardIdentity; look: AccountStyle; label: string; value: ReactNode; picked?: boolean }) {
  return (
    <>
      <span className="bank-card__row">
        <span className="bank-card__name">{account.name}</span>
        <span className={`bank-card__mark${picked ? ' bank-card__mark--picked' : ''}`}>{picked ? <Check size={15} aria-hidden="true" /> : <AccountIcon kind={account.kind} size={20} />}</span>
      </span>
      {look.last4 && (
        <span className="bank-card__number">
          <span aria-hidden="true">•••• </span>
          <span className="visually-hidden">ending </span>
          {look.last4}
        </span>
      )}
      <span className="bank-card__row bank-card__row--end">
        <span className="bank-card__figure">
          <span className="bank-card__label">{label}</span>
          <span className="bank-card__value">{value}</span>
        </span>
        {look.owner && <span className="bank-card__owner">{look.owner}</span>}
      </span>
    </>
  );
}

/** An account as the card it is, in the colour, name and last digits its owner gave it. */
export function BankCard({ account, look: draft, label, value, large = false }: { account: CardIdentity; look?: AccountStyle; label: string; value: ReactNode; large?: boolean }) {
  const saved = useAccountStyle(account.id);
  const look = draft ?? saved;
  return (
    <span className={`bank-card${large ? ' bank-card--large' : ''}`} style={cardVars(account.id, account.kind, look.color)} data-testid="bank-card">
      <BankCardFace account={account} look={look} label={label} value={value} />
    </span>
  );
}

/** The same card as a thumbnail, for rows. */
export function MiniCard({ account }: { account: Pick<CardIdentity, 'id' | 'kind'> }) {
  const look = useAccountStyle(account.id);
  return (
    <span className="mini-card" style={cardVars(account.id, account.kind, look.color)} aria-hidden="true">
      <AccountIcon kind={account.kind} size={16} />
    </span>
  );
}
