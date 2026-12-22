import type { ReactNode } from 'react';
import { AlertTriangle } from 'lucide-react';
import { totalInBase, type AccountWithBalance } from '../../domain/ledger';
import { accountsInTotal } from '../../domain/uiPreferences';
import type { RateSnapshot } from '../../services/cloud/exchangeRateService';
import { useUiPreferences } from '../../store/uiPreferencesStore';
import { formatMoney } from '../../utils/money';
import { AnimatedNumber } from '../ui/AnimatedNumber';

/**
 * Total of the accounts the person chose to count, in the base currency; honest about left-out
 * accounts and missing or stale rates. Every screen that shows a total uses this, so they agree.
 */
export function BalanceSummary({ accounts, baseCurrency, rates, label = 'Total balance', action }: { accounts: readonly AccountWithBalance[]; baseCurrency: string; rates: RateSnapshot; label?: ReactNode; action?: ReactNode }) {
  const excluded = useUiPreferences((p) => p.excludedAccountIds);
  const all = accountsInTotal(accounts, []);
  const counted = accountsInTotal(accounts, excluded);
  const total = totalInBase(counted.map((a) => ({ amountMinor: a.balanceMinor, currency: a.currency })), baseCurrency, rates.quotes);
  return (
    <div className="balance-summary">
      <div className="balance-summary__head">
        <p className="balance-summary__label">{label}</p>
        {action}
      </div>
      {total.hasValue && counted.length > 0 ? (
        <AnimatedNumber className="balance-summary__value" value={formatMoney(total.totalMinor, baseCurrency)} data-testid="total-balance" />
      ) : (
        <span className="balance-summary__value" data-testid="total-balance">
          —
        </span>
      )}
      {all.length > 0 && (
        <p className="balance-summary__count" data-testid="total-count">
          {counted.length === 0 ? 'No accounts are counted' : counted.length === all.length ? `Across ${all.length} account${all.length === 1 ? '' : 's'}` : `${counted.length} of ${all.length} accounts counted`}
        </p>
      )}
      {total.missingCurrencies.length > 0 && (
        <p className="balance-summary__note" data-testid="missing-rates">
          <AlertTriangle size={14} aria-hidden="true" /> Excludes {total.missingCurrencies.join(', ')} balances: no exchange rate to {baseCurrency} is available yet.
        </p>
      )}
      {total.oldestRateDate && (
        <p className="balance-summary__note balance-summary__note--muted">
          Converted with rates from {new Date(`${total.oldestRateDate}T00:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}
          {rates.fromCache ? ' (saved on this device)' : ''}.
        </p>
      )}
    </div>
  );
}
