import { useLock } from '../store/lockStore';
import { useUiPreferences } from '../store/uiPreferencesStore';
import { formatMoney } from '../utils/money';

const DOTS = '••••';

/** Writes what an account, card or goal holds, or dots while balances are hidden. */
export function useBalanceText(): { hidden: boolean; balance: (amountMinor: number, currency: string) => string } {
  const wanted = useUiPreferences((p) => p.hideBalances);
  const { revealed } = useLock();
  const hidden = wanted && !revealed;
  return { hidden, balance: (amountMinor, currency) => (hidden ? DOTS : formatMoney(amountMinor, currency)) };
}
