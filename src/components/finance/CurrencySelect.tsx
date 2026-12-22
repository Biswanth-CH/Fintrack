import { CURRENCIES } from '../../utils/currencies';
import { Select } from '../ui/Select';

const OPTIONS = CURRENCIES.map((currency) => ({ value: currency.code as string, label: currency.code as string, hint: currency.name }));

export function CurrencySelect({ id, value, onChange, disabled = false, compact = false, ariaLabel, testId }: { id: string; value: string; onChange: (code: string) => void; disabled?: boolean; compact?: boolean; ariaLabel?: string; testId?: string }) {
  return <Select id={id} value={value} options={OPTIONS} onChange={onChange} disabled={disabled} compact={compact} ariaLabel={ariaLabel} testId={testId} />;
}
