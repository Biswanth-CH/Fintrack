import { describe, expect, it } from 'vitest';
import { addMinor, convertMinor, formatMoney, parseAmount, parsePercentToBasisPoints, percentOfMinor, subtractMinor, toDecimalString } from './money';
import { currencyInfo, isSupportedCurrency } from './currencies';

describe('parseAmount (integer minor units, no floats)', () => {
  it('parses rupees and paise exactly', () => {
    expect(parseAmount('1,234.56', 'INR')).toEqual({ ok: true, amountMinor: 123456 });
    expect(parseAmount('₹ 99', 'INR')).toEqual({ ok: true, amountMinor: 9900 });
    expect(parseAmount('0.07', 'INR')).toEqual({ ok: true, amountMinor: 7 });
    expect(parseAmount('.5', 'USD')).toEqual({ ok: true, amountMinor: 50 });
    expect(parseAmount('10.', 'USD')).toEqual({ ok: true, amountMinor: 1000 });
  });

  it('avoids classic float errors (0.1 + 0.2, 1.005, 19.99)', () => {
    const a = parseAmount('0.1', 'INR');
    const b = parseAmount('0.2', 'INR');
    if (!a.ok || !b.ok) throw new Error('parse failed');
    expect(addMinor(a.amountMinor, b.amountMinor)).toBe(30);
    expect(parseAmount('1.005', 'KWD')).toEqual({ ok: true, amountMinor: 1005 });
    expect(parseAmount('19.99', 'USD')).toEqual({ ok: true, amountMinor: 1999 });
  });

  it('respects each currency’s minor unit', () => {
    expect(currencyInfo('JPY').exponent).toBe(0);
    expect(parseAmount('500', 'JPY')).toEqual({ ok: true, amountMinor: 500 });
    expect(parseAmount('500.5', 'JPY').ok).toBe(false);
    expect(parseAmount('1.234', 'INR').ok).toBe(false);
    expect(parseAmount('1.234', 'KWD')).toEqual({ ok: true, amountMinor: 1234 });
  });

  it('rejects empty, negative, zero, junk and oversized input', () => {
    expect(parseAmount('', 'INR').ok).toBe(false);
    expect(parseAmount('-5', 'INR').ok).toBe(false);
    expect(parseAmount('0', 'INR').ok).toBe(false);
    expect(parseAmount('0.00', 'INR').ok).toBe(false);
    expect(parseAmount('12abc', 'INR').ok).toBe(false);
    expect(parseAmount('1.2.3', 'INR').ok).toBe(false);
    expect(parseAmount('.', 'INR').ok).toBe(false);
    expect(parseAmount('99999999999999999', 'INR').ok).toBe(false);
  });

  it('allows zero only when asked (opening balances)', () => {
    expect(parseAmount('0', 'INR', { allowZero: true })).toEqual({ ok: true, amountMinor: 0 });
  });

  it('throws for unsupported currencies instead of guessing a precision', () => {
    expect(isSupportedCurrency('XYZ')).toBe(false);
    expect(() => parseAmount('1', 'XYZ')).toThrow(/Unsupported currency/);
  });
});

describe('formatting', () => {
  it('builds exact decimal strings', () => {
    expect(toDecimalString(123456, 'INR')).toBe('1234.56');
    expect(toDecimalString(5, 'INR')).toBe('0.05');
    expect(toDecimalString(-5, 'INR')).toBe('-0.05');
    expect(toDecimalString(7, 'JPY')).toBe('7');
    expect(toDecimalString(1005, 'KWD')).toBe('1.005');
  });

  it('formats with the currency symbol and grouping', () => {
    expect(formatMoney(1234550, 'INR', 'en-IN')).toBe('₹12,345.50');
    expect(formatMoney(10_000_000, 'INR', 'en-IN')).toBe('₹1,00,000.00');
    expect(formatMoney(50000, 'USD', 'en-US')).toBe('$500.00');
    expect(formatMoney(1500, 'JPY', 'en-US')).toBe('¥1,500');
  });

  it('formats very large amounts without float rounding', () => {
    expect(formatMoney(9_007_199_254_740_991, 'INR', 'en-US')).toBe('₹90,071,992,547,409.91');
  });
});

describe('arithmetic', () => {
  it('adds and subtracts minor units safely', () => {
    expect(addMinor(100, 250, -50)).toBe(300);
    expect(subtractMinor(500000, 125050)).toBe(374950);
    expect(() => addMinor(Number.MAX_SAFE_INTEGER, 1)).toThrow(/too large/);
    expect(() => addMinor(1.5)).toThrow(/whole number/);
  });
});

describe('percentage budgets (basis points)', () => {
  it('₹1,00,000 income × 10 % = ₹10,000', () => {
    expect(percentOfMinor(10_000_000, 1000)).toBe(1_000_000);
  });

  it('a percentage budget follows income; a fixed amount does not', () => {
    const percent = 1000; // 10 %
    const fixed = 1_000_000; // ₹10,000
    expect(percentOfMinor(10_000_000, percent)).toBe(1_000_000);
    expect(percentOfMinor(12_000_000, percent)).toBe(1_200_000); // income rose to ₹1,20,000
    expect(fixed).toBe(1_000_000); // unchanged by design
  });

  it('rounds half away from zero at the paisa', () => {
    expect(percentOfMinor(5, 1000)).toBe(1); // 0.5 paisa → 1
    expect(percentOfMinor(4, 1000)).toBe(0); // 0.4 paisa → 0
    expect(percentOfMinor(333, 3333)).toBe(111); // 110.9889 → 111
  });

  it('parses percentages into basis points', () => {
    expect(parsePercentToBasisPoints('10')).toEqual({ ok: true, basisPoints: 1000 });
    expect(parsePercentToBasisPoints('12.5%')).toEqual({ ok: true, basisPoints: 1250 });
    expect(parsePercentToBasisPoints('0.01')).toEqual({ ok: true, basisPoints: 1 });
    expect(parsePercentToBasisPoints('0').ok).toBe(false);
    expect(parsePercentToBasisPoints('101').ok).toBe(false);
    expect(parsePercentToBasisPoints('1.234').ok).toBe(false);
  });
});

describe('currency conversion (explicit rates only)', () => {
  it('converts USD → INR with a decimal-string rate', () => {
    expect(convertMinor(50000, 'USD', 'INR', '83.1234')).toBe(4156170); // $500 → ₹41,561.70
  });

  it('handles different minor units', () => {
    expect(convertMinor(100000, 'INR', 'JPY', '1.7')).toBe(1700); // ₹1,000 → ¥1,700
    expect(convertMinor(1500, 'JPY', 'USD', '0.0067')).toBe(1005); // ¥1,500 → $10.05
    expect(convertMinor(1000, 'KWD', 'INR', '270.5')).toBe(27050); // KWD 1.000 → ₹270.50
  });

  it('never assumes a rate: zero/invalid rates throw, same currency must be 1', () => {
    expect(() => convertMinor(100, 'USD', 'INR', '0')).toThrow();
    expect(() => convertMinor(100, 'USD', 'INR', 'abc')).toThrow();
    expect(() => convertMinor(100, 'INR', 'INR', '1.2')).toThrow();
    expect(convertMinor(100, 'INR', 'INR', '1')).toBe(100);
  });

  it('converting for display never changes the stored original amount', () => {
    const original = { amountMinor: 50000, currency: 'USD' };
    convertMinor(original.amountMinor, original.currency, 'INR', '83.1234');
    expect(original).toEqual({ amountMinor: 50000, currency: 'USD' });
  });
});
