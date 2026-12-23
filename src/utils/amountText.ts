/** What an amount field lets through: digits and one decimal point, nothing else. */

/** "." or ",", as this device writes decimals (and as its number pad types them). */
const deviceDecimal = (): string => new Intl.NumberFormat().formatToParts(1.1).find((part) => part.type === 'decimal')?.value ?? '.';

/** After typing. Letters, signs and spaces are dropped, and so is a second decimal point. A minus stays only in a field that can go below zero. */
export function typedAmount(text: string, signed = false, decimal = deviceDecimal()): string {
  const minus = signed && /^\s*[-−]/.test(text) ? '-' : '';
  const plain = (decimal === ',' && !text.includes('.') ? text.replace(',', '.') : text).replace(/[^\d.]/g, '');
  const point = plain.indexOf('.');
  return minus + (point < 0 ? plain : plain.slice(0, point + 1) + plain.slice(point + 1).replace(/\./g, ''));
}

/** A pasted amount, however it was written: "₹1,250.50", "Rs. 1,25,000", "1.250,50 €", "INR 500/-". Empty when there is no number in it. */
export function pastedAmount(text: string, signed = false): string {
  const found = /^(.*?)([.,]?\d(?:[\d.,]|[\s'’](?=\d{3}(?!\d)))*)/su.exec(text);
  if (!found) return '';
  const before = found[1] ?? '';
  // The dot of "Rs." is not a decimal point.
  const number = (/\p{L}$/u.test(before) ? (found[2] ?? '').replace(/^[.,]/, '') : (found[2] ?? '')).replace(/[\s'’]/g, '').replace(/[.,]+$/, '');
  const last = Math.max(number.lastIndexOf('.'), number.lastIndexOf(','));
  const mark = number[last] ?? '';
  const both = number.includes('.') && number.includes(',');
  const single = last >= 0 && number.indexOf(mark) === last;
  // One mark is a decimal point, except a comma before three digits: "1,250".
  const isDecimal = single && (both || mark === '.' || number.length - last - 1 !== 3);
  const digits = (part: string) => part.replace(/\D/g, '');
  const plain = isDecimal ? `${digits(number.slice(0, last))}.${digits(number.slice(last + 1))}` : digits(number);
  return (signed && /(^|\s)[-−][^\p{L}\d]*$/u.test(before) ? '-' : '') + plain;
}
