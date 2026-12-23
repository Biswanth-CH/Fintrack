/**
 * Number and date formatters, made once and reused. Creating one costs far more than using it, and a
 * page of amounts and dates used to create hundreds.
 */
const numbers = new Map<string, Intl.NumberFormat>();
const dates = new Map<string, Intl.DateTimeFormat>();

function once<T>(made: Map<string, T>, key: string, make: () => T): T {
  let formatter = made.get(key);
  if (!formatter) {
    formatter = make();
    made.set(key, formatter);
  }
  return formatter;
}

export function numberFormat(locale: string, options: Intl.NumberFormatOptions): Intl.NumberFormat {
  return once(numbers, `${locale}|${JSON.stringify(options)}`, () => new Intl.NumberFormat(locale, options));
}

/** A date in the device's own language, e.g. `formatDate(date, { month: 'short' })`. */
export function formatDate(date: Date, options: Intl.DateTimeFormatOptions): string {
  // The time zone is part of the key: a phone can change it while the app is open.
  return once(dates, `${date.getTimezoneOffset()}|${JSON.stringify(options)}`, () => new Intl.DateTimeFormat(undefined, options)).format(date);
}
