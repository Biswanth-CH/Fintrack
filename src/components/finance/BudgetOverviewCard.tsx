import type { BudgetOverview } from '../../domain/plans';
import { formatMoney } from '../../utils/money';
import { AnimatedNumber } from '../ui/AnimatedNumber';

/** Total monthly income, allocated, spent (budgeted categories) and remaining, in the base currency. */
export function BudgetOverviewCard({ overview }: { overview: BudgetOverview }) {
  const { currency } = overview;
  return (
    <div className="budget-overview" data-testid="budget-overview">
      <div className="budget-overview__item">
        <span className="metric__label">Monthly income</span>
        <AnimatedNumber className="budget-overview__value" value={formatMoney(overview.incomeMinor, currency)} />
      </div>
      <div className="budget-overview__item">
        <span className="metric__label">Allocated</span>
        <AnimatedNumber className="budget-overview__value" value={formatMoney(overview.allocatedMinor, currency)} />
      </div>
      <div className="budget-overview__item">
        <span className="metric__label">Spent</span>
        <AnimatedNumber className="budget-overview__value" value={formatMoney(overview.spentMinor, currency)} />
      </div>
      <div className="budget-overview__item">
        <span className="metric__label">{overview.remainingMinor < 0 ? 'Over budget' : 'Remaining'}</span>
        <AnimatedNumber className={`budget-overview__value${overview.remainingMinor < 0 ? ' amount--expense' : ''}`} value={formatMoney(Math.abs(overview.remainingMinor), currency)} />
      </div>
      {overview.missingCurrencies.length > 0 && <p className="metric__note budget-overview__note">{overview.missingCurrencies.join(', ')} not converted (no exchange rate).</p>}
    </div>
  );
}
