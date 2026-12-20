import { CURRENCIES } from '../../utils/currencies';

export function CurrencySelect({ id, value, onChange, disabled = false, compact = false, testId }: { id: string; value: string; onChange: (code: string) => void; disabled?: boolean; compact?: boolean; testId?: string }) {
  return (
    <select id={id} className="field__input field__select" value={value} disabled={disabled} onChange={(event) => onChange(event.target.value)} data-testid={testId}>
      {CURRENCIES.map((currency) => (
        <option key={currency.code} value={currency.code}>
          {compact ? currency.code : `${currency.code} · ${currency.name}`}
        </option>
      ))}
    </select>
  );
}
