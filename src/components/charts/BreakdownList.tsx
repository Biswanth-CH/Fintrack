import type { BreakdownItem } from '../../domain/analytics';
import type { SearchFilters } from '../../domain/customQuery';
import { ChartColumn } from 'lucide-react';
import { canOpen } from '../../domain/customChart';
import { formatPercent } from '../../domain/plans';
import { formatMoney } from '../../utils/money';
import { EmptyNote } from '../EmptyNote';
import { DatedTitle, type Dates } from '../finance/CardDates';
import { SwipeHint } from '../SwipeHint';
import { ChartStack, useGroupLevel } from './ChartStack';

/** Income by account, largest first, in the green of every income chart. Each row is its own bar, with its name, amount and share written on it, and opens into what came in there. */
export function BreakdownList({ title, items, currency, emptyText, filters, dates }: { /** The days it is of. */ dates: Dates; title: string; items: BreakdownItem[]; currency: string; emptyText: string; filters: SearchFilters }) {
  const levelOf = useGroupLevel();
  return (
    <section className="card" aria-label={title}>
      <ChartStack id="income.account" key={JSON.stringify(filters)} title={title}>
        {(open) => (
          <>
            <h2 className="card__title">
              <DatedTitle title={title} dates={dates} />
            </h2>
            {items.length === 0 ? (
              <EmptyNote icon={ChartColumn} text={emptyText} />
            ) : (
              <>
                <ul className="breakdown">
                  {items.map((item) => (
                    <li key={item.key}>
                      <button type="button" className="breakdown__row" disabled={!canOpen(item.key)} onClick={() => open(levelOf('account', item, filters, 'income', 'this income'), 'bar')} data-testid="breakdown-row">
                        <span className="breakdown__fill" style={{ width: `${item.shareBasisPoints / 100}%`, ['--bar' as string]: 'var(--series-1)' }} aria-hidden="true" />
                        <span className="breakdown__label">{item.label}</span>
                        <span className="breakdown__value">{formatMoney(item.totalMinor, currency)}</span>
                        <span className="breakdown__share">{formatPercent(item.shareBasisPoints)}</span>
                      </button>
                    </li>
                  ))}
                </ul>
                <SwipeHint>Tap a bar for details</SwipeHint>
              </>
            )}
          </>
        )}
      </ChartStack>
    </section>
  );
}
