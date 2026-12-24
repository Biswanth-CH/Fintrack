import type { ReactNode } from 'react';
import { formatPercent, type BudgetLine } from '../../domain/plans';
import { formatMoney } from '../../utils/money';
import { CategoryBadge } from './icons';

/** A push pin, seen a little from the side, with its shadow on the board. */
function Pin({ status }: { status: BudgetLine['status'] }) {
  return (
    <svg className={`budget-pin budget-pin--${status}`} viewBox="0 0 28 28" aria-hidden="true">
      <ellipse className="budget-pin__shadow" cx="17" cy="23.5" rx="8" ry="2.6" transform="rotate(-14 17 23.5)" />
      <path className="budget-pin__needle" d="M11.6 17.5L8 25" />
      <g transform="rotate(26 14 12)">
        <ellipse className="budget-pin__deep" cx="14" cy="17.2" rx="7.6" ry="3" />
        <ellipse className="budget-pin__side" cx="14" cy="16" rx="7.6" ry="3" />
        <path className="budget-pin__side" d="M10.4 6.5L9.6 15.6C11 17 17 17 18.4 15.6L17.6 6.5Z" />
        <path className="budget-pin__deep" d="M15.6 7L16 16.4C17.2 16.2 18 16 18.4 15.6L17.6 6.5Z" />
        <ellipse className="budget-pin__deep" cx="14" cy="6.6" rx="5.8" ry="2.7" />
        <ellipse className="budget-pin__top" cx="14" cy="5.4" rx="5.8" ry="2.7" />
        <ellipse className="budget-pin__light" cx="12.2" cy="4.8" rx="2.2" ry="0.9" />
      </g>
    </svg>
  );
}

/**
 * One budget as one bar: how full it is, with its name and what is left, and below them what was spent.
 * An overspent one is solid red. Phrasing elements only, so it can sit inside a button.
 */
export function BudgetBar({ line, listed = false, end }: { line: BudgetLine; /** On the board of Home: held by a pin, instead of the icon. */ listed?: boolean; end?: ReactNode }) {
  const { category, currency, limitMinor, spentMinor, status, usedBasisPoints } = line;
  const left = line.remainingMinor ?? 0;
  const word = left < 0 ? 'over' : 'left';
  return (
    <span className={`budget-bar budget-bar--${status}`}>
      {limitMinor !== null && usedBasisPoints > 0 && <span className="budget-bar__fill" style={{ width: `${Math.min(10000, usedBasisPoints) / 100}%` }} aria-hidden="true" />}
      {listed ? <Pin status={status} /> : <CategoryBadge icon={category.icon} size={20} />}
      <span className="budget-bar__text">
        <span className="budget-bar__line">
          <span className="budget-bar__name">{category.name}</span>
          {limitMinor !== null && (
            <span className="budget-bar__amount">
              {formatMoney(Math.abs(left), currency)}
              <span className="visually-hidden"> {word},</span>
            </span>
          )}
        </span>
        <span className="budget-bar__line budget-bar__detail">
          <span>
            {formatMoney(spentMinor, currency)} {limitMinor === null ? 'spent' : `of ${formatMoney(limitMinor, currency)}`}
          </span>
          {limitMinor !== null && (
            <span>
              <span aria-hidden="true">{word}</span>
              <span className="visually-hidden">, {formatPercent(usedBasisPoints)} used</span>
            </span>
          )}
        </span>
      </span>
      {end}
    </span>
  );
}
