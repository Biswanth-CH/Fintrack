import type { ReactNode } from 'react';

/**
 * The top of every card that uses its right corner. Two lines, each sharing one baseline from edge to
 * edge: the title and its figure, then what explains each of them.
 *
 *   Budgets                    ₹986.95
 *   ₹26,613 of ₹27,600   left this month
 *
 * Phrasing elements only, so it can sit inside a button; pass a heading as `title` elsewhere.
 */
export function CardHead({ title, value, sub, note, tone, highlight = false, testId }: { title: ReactNode; value?: ReactNode; sub?: ReactNode; note?: ReactNode; tone?: 'income' | 'expense'; /** The figure to act on: larger and in the attention colour. */ highlight?: boolean; testId?: string }) {
  return (
    <span className="card-head">
      <span className="card-head__title">{title}</span>
      {value !== undefined && (
        <span className={`card-head__value${tone ? ` amount--${tone}` : ''}${highlight ? ' card-head__value--highlight' : ''}`} data-testid={testId}>
          {value}
        </span>
      )}
      {(sub || note) && <span className="card-head__sub">{sub}</span>}
      {note && <span className="card-head__note">{note}</span>}
    </span>
  );
}
