import { AlertTriangle } from 'lucide-react';
import { totalInBase, type AccountWithBalance } from '../../domain/ledger';
import type { RateSnapshot } from '../../services/cloud/exchangeRateService';
import { formatMoney } from '../../utils/money';
import { AnimatedNumber } from '../ui/AnimatedNumber';

/** Total of active accounts in the base currency, honest about missing or stale rates. */
export function BalanceSummary({ accounts, baseCurrency, rates, label = 'Total balance' }: { accounts: readonly AccountWithBalance[]; baseCurrency: string; rates: RateSnapshot; label?: string }) {
  const active = accounts.filter((a) => a.archivedAt === null && a.kind !== 'credit_card');
  const total = totalInBase(active.map((a) => ({ amountMinor: a.balanceMinor, currency: a.currency })), baseCurrency, rates.quotes);
  return (
    <div className="balance-summary">
      <p className="balance-summary__label">{label}</p>
      {total.hasValue ? (
        <AnimatedNumber className="balance-summary__value" value={formatMoney(total.totalMinor, baseCurrency)} data-testid="total-balance" />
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
          Converted with rates from {new Date(`${total.oldestRateDate}T00:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}
          {rates.fromCache ? ' (saved on this device)' : ''}.
        </p>
      )}
    </div>
  );
}
