import type { CurrencyCode, MinorUnits } from '../types/money';
import { currencyInfo } from './currencies';
import { numberFormat } from './intl';

/**
 * Financial arithmetic on integer minor units. No step uses floating-point maths: amounts are
 * parsed from text digit by digit, multiplied/divided with BigInt and rounded explicitly.
 * Display formatting hands Intl a decimal STRING, so even formatting never rounds through a float.
 */

export class MoneyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MoneyError';
  }
}

function assertSafe(value: MinorUnits, label = 'Amount'): MinorUnits {
  if (!Number.isSafeInteger(value)) throw new MoneyError(`${label} must be a whole number of minor units.`);
  return value;
}

function toSafeNumber(value: bigint): MinorUnits {
  if (value > BigInt(Number.MAX_SAFE_INTEGER) || value < BigInt(Number.MIN_SAFE_INTEGER)) {
    throw new MoneyError('Amount is too large.');
  }
  return Number(value);
}

export type ParseAmountResult = { ok: true; amountMinor: MinorUnits } | { ok: false; error: string };

/**
 * Parses what a person typed ("1,234.5", "₹ 99", "0.07") into minor units for `currency`.
 * Rejects negatives, more decimals than the currency allows, and anything that is not a number.
 * Use `allowZero` only where zero is meaningful (opening balances).
 */
export function parseAmount(input: string, currency: CurrencyCode, options: { allowZero?: boolean } = {}): ParseAmountResult {
  const { exponent } = currencyInfo(currency);
  const cleaned = input.trim().replace(/[\s,_]/g, '').replace(/^[^\d.-]+/, '');
  if (cleaned === '') return { ok: false, error: 'Enter an amount.' };
  if (cleaned.startsWith('-')) return { ok: false, error: 'Amount cannot be negative.' };
  const match = /^(\d*)(?:\.(\d*))?$/.exec(cleaned);
  if (!match || (match[1] === '' && (match[2] ?? '') === '')) return { ok: false, error: 'Enter a valid number.' };
  const whole = match[1] || '0';
  const fraction = match[2] ?? '';
  if (fraction.length > exponent) {
    return { ok: false, error: exponent === 0 ? `${currency} has no decimal places.` : `Use at most ${exponent} decimal places.` };
  }
  const digits = `${whole}${fraction.padEnd(exponent, '0')}`.replace(/^0+(?=\d)/, '');
  const minor = BigInt(digits);
  if (minor > BigInt(Number.MAX_SAFE_INTEGER)) return { ok: false, error: 'Amount is too large.' };
  if (minor === 0n && !options.allowZero) return { ok: false, error: 'Amount must be greater than zero.' };
  return { ok: true, amountMinor: Number(minor) };
}

/** 12345 INR → "123.45"; -5 INR → "-0.05"; 7 JPY → "7". Exact. */
export function toDecimalString(amountMinor: MinorUnits, currency: CurrencyCode): string {
  assertSafe(amountMinor);
  const { exponent } = currencyInfo(currency);
  const negative = amountMinor < 0;
  const digits = Math.abs(amountMinor).toString();
  if (exponent === 0) return `${negative ? '-' : ''}${digits}`;
  const padded = digits.padStart(exponent + 1, '0');
  return `${negative ? '-' : ''}${padded.slice(0, -exponent)}.${padded.slice(-exponent)}`;
}

/** Locale-aware display, e.g. 1234550 INR → "₹12,345.50" (en-IN). */
export function formatMoney(amountMinor: MinorUnits, currency: CurrencyCode, locale = 'en-IN'): string {
  const { exponent } = currencyInfo(currency);
  const formatter = numberFormat(locale, {
    style: 'currency',
    currency,
    minimumFractionDigits: exponent,
    maximumFractionDigits: exponent,
  });
  // Intl.NumberFormat accepts an exact decimal string (ECMA-402 "Intl.NumberFormat v3").
  return formatter.format(toDecimalString(amountMinor, currency) as unknown as number);
}

/** "₹", "$", "€"; the code itself where a currency has no sign. */
export function currencySymbol(currency: CurrencyCode): string {
  const parts = numberFormat('en', { style: 'currency', currency, currencyDisplay: 'narrowSymbol' }).formatToParts(0);
  return parts.find((part) => part.type === 'currency')?.value ?? currency;
}

export function addMinor(...amounts: MinorUnits[]): MinorUnits {
  return toSafeNumber(amounts.reduce((total, amount) => total + BigInt(assertSafe(amount)), 0n));
}

export function subtractMinor(a: MinorUnits, b: MinorUnits): MinorUnits {
  return toSafeNumber(BigInt(assertSafe(a)) - BigInt(assertSafe(b)));
}

/** Integer division of a/b rounded half away from zero (b > 0). */
function divideRoundHalfAwayFromZero(a: bigint, b: bigint): bigint {
  const quotient = a / b;
  const remainder = a % b;
  if (remainder === 0n) return quotient;
  const twice = (remainder < 0n ? -remainder : remainder) * 2n;
  if (twice >= b) return quotient + (a < 0n ? -1n : 1n);
  return quotient;
}

/** One percent = 100 basis points; 12.5 % = 1250. Percent budgets store basis points. */
export const BASIS_POINTS_PER_WHOLE = 10_000;

/** `basisPoints` of `amountMinor`, rounded half away from zero (₹1,00,000 × 10 % = ₹10,000). */
export function percentOfMinor(amountMinor: MinorUnits, basisPoints: number): MinorUnits {
  if (!Number.isSafeInteger(basisPoints) || basisPoints < 0) throw new MoneyError('Percentage must be a whole number of basis points.');
  return toSafeNumber(divideRoundHalfAwayFromZero(BigInt(assertSafe(amountMinor)) * BigInt(basisPoints), BigInt(BASIS_POINTS_PER_WHOLE)));
}

/** "10" → 1000 bp, "12.5" → 1250 bp, "0.01" → 1 bp. At most two decimals, 0–100 % unless allowed. */
export function parsePercentToBasisPoints(input: string, { max = 100 }: { max?: number } = {}): { ok: true; basisPoints: number } | { ok: false; error: string } {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(input.trim().replace(/%$/, '').trim());
  if (!match) return { ok: false, error: 'Enter a percentage like 10 or 12.5.' };
  const basisPoints = Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
  if (basisPoints <= 0) return { ok: false, error: 'Percentage must be greater than zero.' };
  if (basisPoints > max * 100) return { ok: false, error: `Percentage cannot exceed ${max}%.` };
  return { ok: true, basisPoints };
}

/** Decimal digits kept for exchange rates (matches numeric(20,10) in the database). */
export const RATE_SCALE = 10;

/** "83.1234" → 831234000000n (rate × 10^10). Rejects zero, negatives and non-numbers. */
export function parseRate(rate: string): bigint {
  const match = /^(\d+)(?:\.(\d+))?$/.exec(rate.trim());
  if (!match) throw new MoneyError(`Invalid exchange rate: ${rate}`);
  const fraction = (match[2] ?? '').slice(0, RATE_SCALE).padEnd(RATE_SCALE, '0');
  const scaled = BigInt(`${match[1]}${fraction}`);
  if (scaled === 0n) throw new MoneyError('Exchange rate cannot be zero.');
  return scaled;
}

/**
 * Converts `amountMinor` of `from` into `to` with `rate` = units of `to` per 1 unit of `from`
 * (a decimal string, never a float), rounding half away from zero to `to`'s minor unit.
 * There is deliberately no default rate: a missing rate must be handled by the caller.
 */
export function convertMinor(amountMinor: MinorUnits, from: CurrencyCode, to: CurrencyCode, rate: string): MinorUnits {
  const fromExp = currencyInfo(from).exponent;
  const toExp = currencyInfo(to).exponent;
  if (from === to) {
    if (parseRate(rate) !== 10n ** BigInt(RATE_SCALE)) throw new MoneyError('Same-currency conversion must use rate 1.');
    return assertSafe(amountMinor);
  }
  // amount_to_minor = amount_from_minor × rate × 10^toExp / 10^fromExp
  const numerator = BigInt(assertSafe(amountMinor)) * parseRate(rate) * 10n ** BigInt(toExp);
  const denominator = 10n ** BigInt(RATE_SCALE + fromExp);
  return toSafeNumber(divideRoundHalfAwayFromZero(numerator, denominator));
}
