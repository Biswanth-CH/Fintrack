import type { BreakdownItem } from '../../domain/analytics';
import { formatPercent } from '../../domain/plans';
import { formatMoney } from '../../utils/money';

/** Shares, largest first. Each row is its own bar, with its name, amount and share written on it. */
export function BreakdownList({ title, items, currency, colorVar, emptyText }: { title: string; items: BreakdownItem[]; currency: string; colorVar: string; emptyText: string }) {
  return (
    <section className="card" aria-label={title}>
      <h2 className="card__title">{title}</h2>
      {items.length === 0 ? (
        <p className="chart__empty">{emptyText}</p>
      ) : (
        <ul className="breakdown">
          {items.map((item) => (
            <li key={item.key} className="breakdown__row" data-testid="breakdown-row">
              <span className="breakdown__fill" style={{ width: `${item.shareBasisPoints / 100}%`, ['--bar' as string]: `var(${colorVar})` }} aria-hidden="true" />
              <span className="breakdown__label">{item.label}</span>
              <span className="breakdown__value">{formatMoney(item.totalMinor, currency)}</span>
              <span className="breakdown__share">{formatPercent(item.shareBasisPoints)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
