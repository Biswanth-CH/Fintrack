import type { ReactNode } from 'react';
import { AlertTriangle } from 'lucide-react';
import { totalInBase, type AccountWithBalance } from '../../domain/ledger';
import { accountsInTotal } from '../../domain/uiPreferences';
import type { RateSnapshot } from '../../services/cloud/exchangeRateService';
import { useUiPreferences } from '../../store/uiPreferencesStore';
import { useBalanceText } from '../../hooks/useBalanceText';
import { AnimatedNumber } from '../ui/AnimatedNumber';
import { formatDate } from '../../utils/intl';

/**
 * Total of the accounts the person chose to count, in the base currency; honest about left-out
 * accounts and missing or stale rates. Every screen that shows a total uses this, so they agree.
 */
export function BalanceSummary({ accounts, baseCurrency, rates, label = 'Total balance', action }: { action?: ReactNode; accounts: readonly AccountWithBalance[]; baseCurrency: string; rates: RateSnapshot; label?: ReactNode }) {
  const { balance } = useBalanceText();
  const excluded = useUiPreferences((p) => p.excludedAccountIds);
  const all = accountsInTotal(accounts, []);
  const counted = accountsInTotal(accounts, excluded);
  const total = totalInBase(counted.map((a) => ({ amountMinor: a.balanceMinor, currency: a.currency })), baseCurrency, rates.quotes);
  return (
    <div className="balance-summary">
      <div className="balance-summary__head">
        <p className="balance-summary__label">{label}</p>
        {all.length > 0 && (
          <p className="balance-summary__count" data-testid="total-count">
            {counted.length === 0 ? 'None counted' : counted.length === all.length ? `${all.length} account${all.length === 1 ? '' : 's'}` : `${counted.length} of ${all.length} accounts`}
          </p>
        )}
        {action}
      </div>
      {total.hasValue && counted.length > 0 ? (
        <AnimatedNumber className="balance-summary__value" value={balance(total.totalMinor, baseCurrency)} data-testid="total-balance" />
      ) : (
        <span className="balance-summary__value" data-testid="total-balance">
          —
        </span>
      )}
      {total.missingCurrencies.length > 0 && (
        <p className="balance-summary__note" data-testid="missing-rates">
          <AlertTriangle size={14} aria-hidden="true" /> Excludes {total.missingCurrencies.join(', ')} balances: no exchange rate to {baseCurrency} is available yet.
        </p>
      )}
      {total.oldestRateDate && (
        <p className="balance-summary__note balance-summary__note--muted">
          Converted with rates from {formatDate(new Date(`${total.oldestRateDate}T00:00:00`), { day: 'numeric', month: 'short', year: 'numeric' })}
          {rates.fromCache ? ' (saved on this device)' : ''}.
        </p>
      )}
    </div>
  );
}
