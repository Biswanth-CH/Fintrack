import type { ReportRow } from '../../domain/customChart';
import { sumInCurrency } from '../../domain/plans';
import { useFinance } from '../../store/financeStore';
import { formatMoney } from '../../utils/money';

/** What a custom report found in all: how many transactions, and the expense and income among them. */
export function ReportTotals({ count, sums }: { count: number; sums: readonly Pick<ReportRow, 'kind' | 'currency' | 'totalMinor'>[] | null }) {
  const base = useFinance((s) => s.profile?.baseCurrency ?? 'INR');
  const quotes = useFinance((s) => s.rates.quotes);
  const parts = (['expense', 'income'] as const).flatMap((kind) => {
    const rows = (sums ?? []).filter((row) => row.kind === kind);
    return rows.length > 0 ? [{ kind, ...sumInCurrency(rows, base, quotes) }] : [];
  });
  const missing = [...new Set(parts.flatMap((part) => part.missingCurrencies))];
  return (
    <>
      <dl className="report-totals" role="status" data-testid="custom-count">
        <div>
          <dt>Transactions</dt>
          <dd>{count.toLocaleString('en-IN')}</dd>
        </div>
        {parts.map(({ kind, totalMinor }) => (
          <div key={kind} data-testid={`total-${kind}`}>
            <dt>{kind === 'expense' ? 'Total expense' : 'Total income'}</dt>
            <dd className={`amount--${kind}`}>{formatMoney(totalMinor, base)}</dd>
          </div>
        ))}
      </dl>
      {missing.length > 0 && <p className="inline-note">{missing.join(', ')} amounts not included (no exchange rate).</p>}
    </>
  );
}
