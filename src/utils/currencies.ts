import type { CurrencyCode, CurrencyInfo } from '../types/money';

/** Default currency for new users and new accounts. */
export const DEFAULT_CURRENCY: CurrencyCode = 'INR';

/**
 * Supported currencies with their ISO 4217 minor-unit exponent. Adding a currency here is the
 * only change needed for the app to accept it (the database only checks the 3-letter shape).
 */
export const CURRENCIES: readonly CurrencyInfo[] = [
  { code: 'INR', name: 'Indian Rupee', exponent: 2 },
  { code: 'USD', name: 'US Dollar', exponent: 2 },
  { code: 'EUR', name: 'Euro', exponent: 2 },
  { code: 'GBP', name: 'British Pound', exponent: 2 },
  { code: 'AED', name: 'UAE Dirham', exponent: 2 },
  { code: 'SGD', name: 'Singapore Dollar', exponent: 2 },
  { code: 'AUD', name: 'Australian Dollar', exponent: 2 },
  { code: 'CAD', name: 'Canadian Dollar', exponent: 2 },
  { code: 'CHF', name: 'Swiss Franc', exponent: 2 },
  { code: 'JPY', name: 'Japanese Yen', exponent: 0 },
  { code: 'KWD', name: 'Kuwaiti Dinar', exponent: 3 },
];

const BY_CODE = new Map(CURRENCIES.map((currency) => [currency.code, currency]));

export function isSupportedCurrency(code: string): code is CurrencyCode {
  return BY_CODE.has(code);
}

/** Throws for an unknown code: guessing an exponent would silently corrupt amounts. */
export function currencyInfo(code: CurrencyCode): CurrencyInfo {
  const info = BY_CODE.get(code);
  if (!info) throw new Error(`Unsupported currency: ${code}`);
  return info;
}
