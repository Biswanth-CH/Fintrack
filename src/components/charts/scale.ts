import type { MinorUnits } from '../../types/money';
import { numberFormat } from '../../utils/intl';
import { formatPercent } from '../../domain/plans';
import { currencySymbol, formatMoney } from '../../utils/money';

/** How a chart writes its values: in full, and short enough to stand on a mark. */
export interface Scale {
  full: (value: number) => string;
  compact: (value: number) => string;
  /** The sign for its values: ₹, or # for a number of transactions. */
  unit: string;
}

/** Compact amount, e.g. ₹12.5K, ₹3.4M. */
export function compactMoney(amountMinor: MinorUnits, currency: string): string {
  const exponent = currency === 'JPY' ? 0 : currency === 'KWD' ? 3 : 2;
  const major = amountMinor / 10 ** exponent;
  const formatted = numberFormat('en-IN', { notation: 'compact', maximumFractionDigits: 1 }).format(major);
  return `${currency === 'INR' ? '₹' : ''}${formatted}${currency === 'INR' ? '' : ` ${currency}`}`;
}

const scales = new Map<string, Scale>();
/** The same object each time for one currency, so charts are not drawn again for it. */
export function moneyScale(currency: string): Scale {
  let scale = scales.get(currency);
  if (!scale) scales.set(currency, (scale = { full: (value) => formatMoney(value, currency), compact: (value) => compactMoney(value, currency), unit: currencySymbol(currency) }));
  return scale;
}

export const COUNT_SCALE: Scale = { full: (value) => value.toLocaleString('en-IN'), compact: (value) => numberFormat('en-IN', { notation: 'compact', maximumFractionDigits: 1 }).format(value), unit: '#' };

const percent = (basisPoints: number) => `${basisPoints < 0 ? '−' : ''}${formatPercent(Math.abs(basisPoints))}`;
/** Shares, in basis points. */
export const PERCENT_SCALE: Scale = { full: percent, compact: percent, unit: '%' };
