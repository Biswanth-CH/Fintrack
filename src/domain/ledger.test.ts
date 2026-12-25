import { describe, expect, it } from 'vitest';
import type { Category } from '../types/finance';
import {
  canChangeCurrency,
  canRemoveAccount,
  defaultAccountFor,
  defaultPaymentMethod,
  inPaymentOrder,
  eligibleAccounts,
  entryEffect,
  impliedRate,
  monthRange,
  onlyHasCash,
  totalInBase,
  validateEntry,
  validateTransfer,
  type AccountWithBalance,
  type EntryDraft, PAYMENT_METHODS, paymentChoice, paymentLabel } from './ledger';
import { DEFAULT_FILTERS, PAGE_SIZE, planListQuery, sanitizeSearch } from './transactionQuery';

const base = { userId: 'u', version: 1, createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z', archivedAt: null, entryCount: 0 };
const cash: AccountWithBalance = { ...base, id: 'cash', name: 'Cash', kind: 'cash', currency: 'INR', isDefaultCash: true, balanceMinor: 0 };
const bank: AccountWithBalance = { ...base, id: 'bank', name: 'HDFC', kind: 'bank', currency: 'INR', isDefaultCash: false, balanceMinor: 5_000_000, entryCount: 1 };
const wallet: AccountWithBalance = { ...base, id: 'wallet', name: 'Paytm', kind: 'wallet', currency: 'INR', isDefaultCash: false, balanceMinor: 0 };
const usd: AccountWithBalance = { ...base, id: 'usd', name: 'US', kind: 'bank', currency: 'USD', isDefaultCash: false, balanceMinor: 10_000, entryCount: 1 };
const old: AccountWithBalance = { ...bank, id: 'old', name: 'Old', archivedAt: '2026-02-01T00:00:00Z' };
const accounts = [cash, bank, wallet, usd, old];

const cat = (id: string, kind: 'income' | 'expense', name: string): Category => ({ ...base, id, kind, name, description: '', icon: 'circle', isDefault: true });
const categories = [cat('food', 'expense', 'Food'), cat('salary', 'income', 'Salary')];

const draft = (patch: Partial<EntryDraft>): EntryDraft => ({
  kind: 'expense',
  amountText: '250',
  description: 'Lunch',
  occurredOn: '2026-12-10',
  paymentMethod: 'cash',
  accountId: 'cash',
  categoryId: 'food',
  notes: '',
  ...patch,
});

describe('payment methods choose eligible accounts', () => {
  it('Cash auto-selects the default Cash account', () => {
    expect(defaultAccountFor('cash', accounts, 'bank')?.id).toBe('cash');
  });
  it('Bank and UPI are one choice, and older entries of either kind read the same', () => {
    expect(PAYMENT_METHODS.map((each) => each.value)).toEqual(['upi', 'credit_card', 'cash']);
    expect(paymentLabel('bank')).toBe(paymentLabel('upi'));
    expect(paymentChoice('bank')).toBe('upi');
    expect(paymentChoice(null)).toBeNull();
  });

  it('UPI offers bank and wallet accounts, never cash or archived ones', () => {
    expect(eligibleAccounts('upi', accounts).map((a) => a.id)).toEqual(['bank', 'usd', 'wallet']);
    expect(defaultAccountFor('upi', accounts, 'wallet')?.id).toBe('wallet');
    expect(defaultAccountFor('upi', accounts, 'cash')?.id).toBe('bank');
  });
  it('follows the order someone gave their cards, and starts with its first one', () => {
    const order = ['wallet', 'gone', 'bank'];
    expect(eligibleAccounts('upi', accounts, order).map((a) => a.id)).toEqual(['wallet', 'bank', 'usd']);
    expect(defaultAccountFor('upi', accounts, null, order)?.id).toBe('wallet');
    expect(defaultAccountFor('cash', [...accounts, { ...cash, id: 'cash2', isDefaultCash: false }], null, ['cash2'])?.id).toBe('cash2');
    expect(inPaymentOrder([cash, bank, wallet], ['cash', 'wallet', 'bank']).map((a) => a.id)).toEqual(['wallet', 'bank', 'cash']);
  });
  it('Bank offers bank accounts only', () => {
    expect(eligibleAccounts('bank', accounts).map((a) => a.id)).toEqual(['bank', 'usd']);
  });
});

describe('income / expense validation (spec 1–3)', () => {
  it('1. a cash expense is valid and lowers Cash', () => {
    const result = validateEntry(draft({}), accounts, categories);
    expect(result).toMatchObject({ ok: true, value: { amountMinor: 25_000, currency: 'INR', accountId: 'cash' } });
    expect(entryEffect('expense', 25_000)).toBe(-25_000);
  });
  it('2. a UPI expense uses the chosen bank account', () => {
    expect(validateEntry(draft({ paymentMethod: 'upi', accountId: 'bank' }), accounts, categories).ok).toBe(true);
  });
  it('3. income raises the selected account', () => {
    const result = validateEntry(draft({ kind: 'income', paymentMethod: null, accountId: 'bank', categoryId: 'salary', amountText: '100000' }), accounts, categories);
    expect(result).toMatchObject({ ok: true, value: { amountMinor: 10_000_000 } });
    expect(entryEffect('income', 10_000_000)).toBe(10_000_000);
  });
  it('rejects zero, negatives, extra decimals and missing fields', () => {
    expect(validateEntry(draft({ amountText: '0' }), accounts, categories)).toMatchObject({ ok: false, errors: { amountText: expect.any(String) } });
    expect(validateEntry(draft({ amountText: '-5' }), accounts, categories).ok).toBe(false);
    expect(validateEntry(draft({ amountText: '1.234' }), accounts, categories)).toMatchObject({ ok: false, errors: { amountText: 'Use at most 2 decimal places.' } });
    expect(validateEntry(draft({ description: '  ' }), accounts, categories)).toMatchObject({ ok: false, errors: { description: 'Add a description.' } });
    expect(validateEntry(draft({ description: 'x'.repeat(141) }), accounts, categories)).toMatchObject({ ok: false, errors: { description: expect.any(String) } });
    expect(validateEntry(draft({ categoryId: null }), accounts, categories)).toMatchObject({ ok: false, errors: { categoryId: expect.any(String) } });
    expect(validateEntry(draft({ paymentMethod: null }), accounts, categories)).toMatchObject({ ok: false, errors: { paymentMethod: expect.any(String) } });
    expect(validateEntry(draft({ occurredOn: '2026-02-30' }), accounts, categories)).toMatchObject({ ok: false, errors: { occurredOn: expect.any(String) } });
  });
  it('rejects invalid account / category combinations', () => {
    expect(validateEntry(draft({ paymentMethod: 'cash', accountId: 'bank' }), accounts, categories)).toMatchObject({ ok: false, errors: { accountId: expect.any(String) } });
    expect(validateEntry(draft({ paymentMethod: 'upi', accountId: 'old' }), accounts, categories)).toMatchObject({ ok: false, errors: { accountId: expect.stringContaining('removed') } });
    expect(validateEntry(draft({ categoryId: 'salary' }), accounts, categories)).toMatchObject({ ok: false, errors: { categoryId: expect.any(String) } });
    expect(validateEntry(draft({ paymentMethod: 'credit_card' }), accounts, categories)).toMatchObject({ ok: false, errors: { accountId: 'Choose one of your credit cards.' } });
    expect(validateEntry(draft({ kind: 'income', paymentMethod: 'credit_card' }), accounts, categories)).toMatchObject({ ok: false, errors: { paymentMethod: expect.stringMatching(/for income/) } });
  });
  it('uses the account currency precision', () => {
    const yen: AccountWithBalance = { ...bank, id: 'jpy', currency: 'JPY' };
    expect(validateEntry(draft({ paymentMethod: 'bank', accountId: 'jpy', amountText: '1.5' }), [yen], categories).ok).toBe(false);
    expect(validateEntry(draft({ paymentMethod: 'bank', accountId: 'jpy', amountText: '1500' }), [yen], categories)).toMatchObject({ ok: true, value: { amountMinor: 1500 } });
  });
});

describe('transfers (spec 9–10)', () => {
  const transfer = { fromAccountId: 'bank', toAccountId: 'wallet', amountText: '5000', receivedText: '', description: 'To savings', occurredOn: '2026-12-12', notes: '' };
  it('9. same currency moves the same amount out and in', () => {
    expect(validateTransfer(transfer, accounts)).toMatchObject({ ok: true, value: { fromAmountMinor: 500_000, toAmountMinor: 500_000, rate: null } });
  });
  it('needs a description', () => {
    expect(validateTransfer({ ...transfer, description: ' ' }, accounts)).toMatchObject({ ok: false, errors: { description: 'Add a description.' } });
  });
  it('needs two different, active accounts', () => {
    expect(validateTransfer({ ...transfer, toAccountId: 'bank' }, accounts).ok).toBe(false);
    expect(validateTransfer({ ...transfer, toAccountId: 'old' }, accounts).ok).toBe(false);
  });
  it('cross-currency records what arrived and the implied rate', () => {
    expect(validateTransfer({ ...transfer, fromAccountId: 'usd', toAccountId: 'bank', amountText: '100', receivedText: '' }, accounts)).toMatchObject({ ok: false, errors: { receivedText: 'Enter how much INR arrived.' } });
    expect(validateTransfer({ ...transfer, fromAccountId: 'usd', toAccountId: 'bank', amountText: '100', receivedText: '8312.34' }, accounts)).toMatchObject({
      ok: true,
      value: { fromAmountMinor: 10_000, toAmountMinor: 831_234, rate: '83.1234000000' },
    });
  });
  it('implied rates respect each currency exponent', () => {
    expect(impliedRate(100, 'USD', 150, 'JPY')).toBe('150.0000000000');
    expect(impliedRate(3, 'INR', 1, 'INR')).toBe('0.3333333333');
  });
});

describe('accounts (spec 18)', () => {
  it('18. Cash can never be removed', () => {
    expect(canRemoveAccount(cash)).toMatchObject({ allowed: false });
  });
  it('accounts holding money must be emptied first', () => {
    expect(canRemoveAccount(bank)).toMatchObject({ allowed: false });
  });
  it('accounts with history are archived; unused ones deleted', () => {
    expect(canRemoveAccount({ ...bank, balanceMinor: 0 })).toEqual({ allowed: true, outcome: 'archive' });
    expect(canRemoveAccount(wallet)).toEqual({ allowed: true, outcome: 'delete' });
  });
  it('currency can change only before any activity', () => {
    expect(canChangeCurrency(wallet)).toBe(true);
    expect(canChangeCurrency(bank)).toBe(false);
  });
});

describe('totals in the base currency (spec 19)', () => {
  const rates = [{ base: 'USD', quote: 'INR', rate: '83.25', rateDate: '2026-12-19' }];
  it('converts with stored rates and reports the rate date', () => {
    const total = totalInBase([{ amountMinor: 100_000, currency: 'INR' }, { amountMinor: 10_000, currency: 'USD' }], 'INR', rates);
    expect(total).toEqual({ totalMinor: 932_500, currency: 'INR', missingCurrencies: [], oldestRateDate: '2026-12-19', hasValue: true });
  });
  it('uses the reverse quote exactly', () => {
    expect(totalInBase([{ amountMinor: 832_500, currency: 'INR' }], 'USD', rates).totalMinor).toBe(10_000);
  });
  it('19. never assumes a rate: currencies without one are excluded and named', () => {
    const total = totalInBase([{ amountMinor: 100_000, currency: 'INR' }, { amountMinor: 500, currency: 'EUR' }], 'INR', rates);
    expect(total).toMatchObject({ totalMinor: 100_000, missingCurrencies: ['EUR'], hasValue: true });
    expect(totalInBase([{ amountMinor: 500, currency: 'EUR' }], 'INR', rates)).toMatchObject({ totalMinor: 0, hasValue: false });
    expect(totalInBase([], 'INR', rates)).toMatchObject({ totalMinor: 0, hasValue: true });
  });
  it('changing the base currency only changes the view, not stored amounts', () => {
    const amounts = [{ amountMinor: 10_000, currency: 'USD' }];
    totalInBase(amounts, 'INR', rates);
    expect(amounts).toEqual([{ amountMinor: 10_000, currency: 'USD' }]);
  });
});

describe('history queries', () => {
  it('sanitises search text for the database filter', () => {
    expect(sanitizeSearch('  Food%_*,(x) ')).toBe('food x');
  });
  it('maps filters, sorting and pages', () => {
    const plan = planListQuery({ ...DEFAULT_FILTERS, type: 'expense', sort: 'amount_desc', from: '2026-12-31', to: '2026-12-01' }, 2);
    expect(plan.kinds).toEqual(['expense']);
    expect(plan.from).toBe('2026-12-01');
    expect(plan.to).toBe('2026-12-31');
    expect(plan.order[0]).toEqual({ column: 'abs_amount_minor', ascending: false });
    expect(plan.range).toEqual([2 * PAGE_SIZE, 3 * PAGE_SIZE - 1]);
    expect(planListQuery(DEFAULT_FILTERS, 0)).toMatchObject({ kinds: null, search: null, order: [{ column: 'occurred_on', ascending: false }, { column: 'created_at', ascending: false }, { column: 'id', ascending: true }] });
  });
  it('month ranges handle month lengths', () => {
    expect(monthRange('2028-02-10')).toEqual({ from: '2028-02-01', to: '2028-02-29' });
    expect(monthRange('2026-12-20')).toEqual({ from: '2026-12-01', to: '2026-12-31' });
  });
});

describe('what a new transaction starts with', () => {
  const card: AccountWithBalance = { ...bank, id: 'card', name: 'Card', kind: 'credit_card' };
  it('is Bank, else the next one the person has', () => {
    expect(defaultPaymentMethod('expense', [cash, card, bank])).toBe('upi');
    expect(defaultPaymentMethod('expense', [cash, card])).toBe('credit_card');
    expect(defaultPaymentMethod('income', [cash, card])).toBe('cash');
    expect(defaultPaymentMethod('expense', [cash, { ...bank, archivedAt: 'x' }])).toBe('cash');
    expect(defaultPaymentMethod('expense', [])).toBe('cash');
    expect(inPaymentOrder([cash, card, wallet, bank]).map((each) => each.id)).toEqual(['bank', 'wallet', 'card', 'cash']);
  });
});

describe('someone who just started', () => {
  it('has nothing but cash', () => {
    expect(onlyHasCash([cash])).toBe(true);
    expect(onlyHasCash([])).toBe(false); // not loaded yet
    expect(onlyHasCash([cash, bank])).toBe(false);
    expect(onlyHasCash([cash, { ...bank, archivedAt: 'x' }])).toBe(false);
    expect(onlyHasCash([cash, { ...bank, kind: 'credit_card' }])).toBe(false);
  });
});
