/**
 * Money is always an INTEGER count of the currency's minor unit (paise, cents, yen…) together
 * with its ISO 4217 code. Never a JavaScript float. See src/utils/money.ts.
 */

/** ISO 4217 alphabetic code, e.g. "INR". */
export type CurrencyCode = string & { readonly __brand?: 'CurrencyCode' };

/** Integer number of minor units (₹1.50 in INR → 150). Always a safe integer. */
export type MinorUnits = number;

export interface Money {
  readonly amountMinor: MinorUnits;
  readonly currency: CurrencyCode;
}

export interface CurrencyInfo {
  readonly code: CurrencyCode;
  readonly name: string;
  /** Digits after the decimal point (ISO 4217 minor unit): INR 2, JPY 0, KWD 3. */
  readonly exponent: 0 | 2 | 3;
}
