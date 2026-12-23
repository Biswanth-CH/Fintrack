import { ChartColumn } from 'lucide-react';
import { EmptyNote } from '../EmptyNote';
import type { BreakdownItem } from '../../domain/analytics';
import { formatPercent } from '../../domain/plans';
import { formatMoney } from '../../utils/money';

/** Income by account, largest first, in the green of every income chart. Each row is its own bar, with its name, amount and share written on it. */
export function BreakdownList({ title, items, currency, emptyText }: { title: string; items: BreakdownItem[]; currency: string; emptyText: string }) {
  return (
    <section className="card" aria-label={title}>
      <h2 className="card__title">{title}</h2>
      {items.length === 0 ? (
        <EmptyNote icon={ChartColumn} text={emptyText} />
      ) : (
        <ul className="breakdown">
          {items.map((item) => (
            <li key={item.key} className="breakdown__row" data-testid="breakdown-row">
              <span className="breakdown__fill" style={{ width: `${item.shareBasisPoints / 100}%`, ['--bar' as string]: 'var(--series-1)' }} aria-hidden="true" />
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
