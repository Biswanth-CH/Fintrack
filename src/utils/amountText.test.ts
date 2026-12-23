import { describe, expect, it } from 'vitest';
import { pastedAmount, typedAmount } from './amountText';

describe('typing an amount', () => {
  it('takes digits and one decimal point', () => {
    expect(typedAmount('12a3')).toBe('123');
    expect(typedAmount('abc')).toBe('');
    expect(typedAmount('1e5')).toBe('15');
    expect(typedAmount('12.5.7')).toBe('12.57');
    expect(typedAmount('.5')).toBe('.5');
    expect(typedAmount('1,250', false, '.')).toBe('1250');
  });

  it('reads the comma of a number pad that has no point', () => {
    expect(typedAmount('12,5', false, ',')).toBe('12.5');
    expect(typedAmount('12.5,', false, ',')).toBe('12.5');
  });

  it('keeps a minus only where a balance can be below zero', () => {
    expect(typedAmount('-50')).toBe('50');
    expect(typedAmount('-50', true)).toBe('-50');
    expect(typedAmount('−50', true)).toBe('-50');
    expect(typedAmount('5-0', true)).toBe('50');
  });
});

describe('pasting an amount', () => {
  it.each([
    ['₹1,250.50', '1250.50'],
    ['Rs. 1,25,000', '125000'],
    ['Rs.1250', '1250'],
    ['INR 500/-', '500'],
    ['1,250', '1250'],
    ['1.250,50 €', '1250.50'],
    ['1 250,50', '1250.50'],
    ['12,34,567.89', '1234567.89'],
    ['12,5', '12.5'],
    [' 99. ', '99'],
    ['.75', '.75'],
    ['no number', ''],
    ['-500', '500'],
  ])('%s', (text, amount) => {
    expect(pastedAmount(text)).toBe(amount);
  });

  it('keeps the sign where it can be negative', () => {
    expect(pastedAmount('-₹1,250.50', true)).toBe('-1250.50');
    expect(pastedAmount('HDFC-1250', true)).toBe('1250');
  });
});
