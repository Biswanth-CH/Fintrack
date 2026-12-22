import { useId, useState, type ReactNode } from 'react';
import { Check, Palette } from 'lucide-react';
import { MAX_OWNER_LENGTH, type AccountStyle } from '../../domain/uiPreferences';
import { useFinance } from '../../store/financeStore';
import { CARD_COLORS, defaultCardColor } from '../../utils/cardColor';
import { ColorWheel } from '../ui/ColorWheel';
import { BankCard, cardVars, type CardIdentity } from './BankCard';

/** Designs an account's card: a live preview, its colour, the owner's name and the last digits. */
export function CardLook({ account, look, onChange, label, value }: { account: CardIdentity; look: AccountStyle; onChange: (look: AccountStyle) => void; label: string; value: ReactNode }) {
  const profileName = useFinance((s) => s.profile?.fullName);
  const [wheel, setWheel] = useState(false);
  const fid = useId();
  const shown = (look.color ?? defaultCardColor(account.id, account.kind)).toUpperCase();
  const preset = CARD_COLORS.some((option) => option.hex === shown);

  return (
    <div className="card-look">
      <BankCard account={account} look={look} label={label} value={value} large />
      <div className="field">
        <span className="field__label" id={`${fid}-color`}>
          Card colour
        </span>
        <div className="swatches" role="radiogroup" aria-labelledby={`${fid}-color`}>
          {CARD_COLORS.map((option) => (
            <button
              key={option.hex}
              type="button"
              role="radio"
              aria-checked={shown === option.hex}
              aria-label={option.name}
              className={`swatch${shown === option.hex ? ' is-active' : ''}`}
              style={cardVars(account.id, account.kind, option.hex)}
              onClick={() => {
                setWheel(false);
                onChange({ ...look, color: option.hex });
              }}
              data-testid={`card-color-${option.name.toLowerCase()}`}
            >
              {shown === option.hex && <Check size={16} aria-hidden="true" />}
            </button>
          ))}
          <button
            type="button"
            role="radio"
            aria-checked={!preset}
            aria-label="Any colour"
            aria-expanded={wheel}
            className={`swatch swatch--custom${preset ? '' : ' is-active'}`}
            style={cardVars(account.id, account.kind, shown)}
            onClick={() => setWheel((open) => !open)}
            data-testid="card-color-custom"
          >
            <Palette size={16} aria-hidden="true" />
          </button>
        </div>
        {wheel && (
          <div className="card-look__wheel">
            <ColorWheel value={shown} onChange={(color) => onChange({ ...look, color: color.toUpperCase() })} />
          </div>
        )}
      </div>
      <div className="field-pair">
        <div className="field">
          <label htmlFor={`${fid}-owner`} className="field__label">
            Name on card
          </label>
          <input id={`${fid}-owner`} className="field__input" maxLength={MAX_OWNER_LENGTH} autoComplete="off" placeholder={profileName || 'Optional'} value={look.owner} onChange={(event) => onChange({ ...look, owner: event.target.value })} data-testid="card-owner" />
        </div>
        <div className="field">
          <label htmlFor={`${fid}-last4`} className="field__label">
            Last 4 digits
          </label>
          {/* Digits past the fourth are dropped, so a pasted full number is never kept. */}
          <input
            id={`${fid}-last4`}
            className="field__input"
            inputMode="numeric"
            autoComplete="off"
            maxLength={4}
            placeholder="Optional"
            value={look.last4}
            onChange={(event) => onChange({ ...look, last4: event.target.value.replace(/\D/g, '').slice(0, 4) })}
            data-testid="card-last4"
          />
        </div>
      </div>
    </div>
  );
}
