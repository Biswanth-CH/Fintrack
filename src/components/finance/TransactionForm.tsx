import { useEffect, useId, useRef, useState } from 'react';
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight } from 'lucide-react';
import {
  defaultAccountFor,
  eligibleAccounts,
  impliedRate,
  isPaymentMethodAvailable,
  PAYMENT_METHODS,
  todayKey,
  validateEntry,
  validateTransfer,
  type EntryDraft,
  type FieldErrors,
  type TransferDraft,
} from '../../domain/ledger';
import { useHistorySample } from '../../hooks/useHistorySample';
import { useOrderedCategories } from '../../hooks/useOrderedCategories';
import { newId } from '../../lib/ids';
import { errorMessage } from '../../services/cloud/cloudErrors';
import { saveEntry, saveTransfer, useFinance } from '../../store/financeStore';
import { useUiPreferences } from '../../store/uiPreferencesStore';
import type { PaymentMethod, TransactionListItem } from '../../types/finance';
import { formatMoney, parseAmount, toDecimalString } from '../../utils/money';
import { prefersReducedMotion } from '../../utils/motion';
import { Segmented } from '../motion/PillBar';
import { FormFooter } from '../FormFooter';
import { DateField } from '../ui/DateField';
import { AccountCarousel } from './AccountPicker';
import { CategoryField } from './CategoryField';
import { DescriptionInput } from './DescriptionInput';

type Mode = 'expense' | 'income' | 'transfer';

const MODES: { value: Mode; label: string; icon: typeof ArrowUpRight }[] = [
  { value: 'expense', label: 'Expense', icon: ArrowUpRight },
  { value: 'income', label: 'Income', icon: ArrowDownLeft },
  { value: 'transfer', label: 'Transfer', icon: ArrowLeftRight },
];

function initialMode(item: TransactionListItem | null): Mode {
  if (!item) return 'expense';
  return item.kind === 'income' ? 'income' : item.kind === 'expense' ? 'expense' : 'transfer';
}

/** A new entry left half-way to edit categories, so coming back finds it as it was. */
interface Draft {
  mode: Mode;
  amountText: string;
  description: string;
  occurredOn: string;
  paymentMethod: PaymentMethod | null;
  accountId: string | null;
  categoryId: string | null;
}
let parkedDraft: (Draft & { userId: string | null }) | null = null;

/** The next new transaction starts as this kind (Home's "Add" on Income and Spent). */
export function startNewAs(userId: string | null, mode: 'income' | 'expense'): void {
  parkedDraft = { userId, mode, amountText: '', description: '', occurredOn: todayKey(), paymentMethod: null, accountId: null, categoryId: null };
}

type AllErrors = FieldErrors<keyof EntryDraft | keyof TransferDraft> & { form?: string };

/**
 * Add / edit form for income, expenses and transfers. The same ids are reused when an identical
 * save is retried (double tap, timeout), so the server applies it exactly once.
 */
export function TransactionForm({ item, onSaved, onCancel, onEditCategories }: { item: TransactionListItem | null; onSaved: (message: string) => void; onCancel: () => void; onEditCategories?: () => void }) {
  const accounts = useFinance((s) => s.accounts);
  const categories = useFinance((s) => s.categories);
  const userId = useFinance((s) => s.userId);
  const editing = item !== null;
  const [draft] = useState(() => {
    const parked = !item && parkedDraft?.userId === userId ? parkedDraft : null;
    return parked;
  });
  useEffect(() => {
    parkedDraft = null;
  }, []);
  const [mode, setMode] = useState<Mode>(draft?.mode ?? initialMode(item));
  const [amountText, setAmountText] = useState(item?.primary ? toDecimalString(Math.abs(item.primary.amountMinor), item.primary.currency) : (draft?.amountText ?? ''));
  const [receivedText, setReceivedText] = useState(item?.counter ? toDecimalString(item.counter.amountMinor, item.counter.currency) : '');
  const [description, setDescription] = useState(item ? item.description : (draft?.description ?? ''));
  const [occurredOn, setOccurredOn] = useState(item?.occurredOn ?? draft?.occurredOn ?? todayKey());
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod | null>(item ? item.paymentMethod : (draft?.paymentMethod ?? 'cash'));
  const [accountId, setAccountId] = useState<string | null>(item?.primary?.accountId ?? draft?.accountId ?? defaultAccountFor('cash', accounts, null)?.id ?? null);
  const [toAccountId, setToAccountId] = useState<string | null>(item?.counter?.accountId ?? null);
  const [categoryId, setCategoryId] = useState<string | null>(item?.categoryId ?? draft?.categoryId ?? null);
  // No longer asked for (the description says it). Notes saved earlier are kept as they are.
  const notes = item?.notes ?? '';
  const [errors, setErrors] = useState<AllErrors>({});
  const [saving, setSaving] = useState(false);
  const inFlight = useRef(false);
  const ids = useRef({ transaction: item?.id ?? newId(), operation: newId(), key: '' });
  const fieldId = useId();

  const activeAccounts = accounts.filter((a) => a.archivedAt === null || a.id === accountId || a.id === toAccountId);
  const transferAccounts = activeAccounts.filter((a) => a.kind !== 'credit_card');
  const accountOptions = mode === 'transfer' ? transferAccounts : paymentMethod ? eligibleAccounts(paymentMethod, activeAccounts) : activeAccounts.filter((a) => a.kind !== 'credit_card');
  const account = accounts.find((a) => a.id === accountId);
  const toAccount = accounts.find((a) => a.id === toAccountId);
  const crossCurrency = mode === 'transfer' && account && toAccount && account.currency !== toAccount.currency;
  const history = useHistorySample();
  const hiddenCategories = useUiPreferences((p) => p.hiddenCategoryIds);
  const ordered = useOrderedCategories(mode === 'income' ? 'income' : 'expense');
  // Hidden ones stay out unless this transaction already uses one (then it leads the list).
  const own = categories.find((c) => c.id === categoryId && c.kind === mode && (c.archivedAt !== null || hiddenCategories.includes(c.id)));
  const kindCategories = [...(own ? [own] : []), ...ordered.filter((c) => !hiddenCategories.includes(c.id) && c.id !== own?.id)];

  // The Save button is docked at the bottom, so what is missing may be out of sight.
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (Object.keys(errors).length > 0) form.current?.querySelector('.field__error')?.closest('.field')?.scrollIntoView({ block: 'center', behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  }, [errors]);

  const choosePayment = (method: PaymentMethod) => {
    setPaymentMethod(method);
    setAccountId(defaultAccountFor(method, accounts, accountId)?.id ?? null);
    setErrors((e) => ({ ...e, paymentMethod: undefined, accountId: undefined }));
  };

  const chooseAccount = (next: string) => {
    setAccountId(next);
    setErrors((e) => ({ ...e, accountId: undefined }));
  };

  const chooseFrom = (next: string) => {
    setAccountId(next);
    if (next === toAccountId) setToAccountId(transferAccounts.find((a) => a.id !== next && a.archivedAt === null)?.id ?? null);
    setErrors((e) => ({ ...e, fromAccountId: undefined, toAccountId: undefined }));
  };

  const chooseMode = (next: Mode) => {
    if (next === mode) return;
    setMode(next);
    setCategoryId(null);
    setErrors({});
    if (next === 'transfer') {
      const from = transferAccounts.find((a) => a.id === accountId) ?? transferAccounts[0];
      setAccountId(from?.id ?? null);
      setToAccountId(transferAccounts.find((a) => a.id !== from?.id)?.id ?? null);
    } else if (next === 'income' && (!paymentMethod || paymentMethod === 'credit_card')) {
      choosePayment('bank');
    } else if (paymentMethod) {
      setAccountId(defaultAccountFor(paymentMethod, accounts, accountId)?.id ?? null);
    }
  };

  const submit = async () => {
    if (inFlight.current) return;
    let key: string;
    let run: () => Promise<void>;
    let message: string;
    if (mode === 'transfer') {
      const draft: TransferDraft = { fromAccountId: accountId, toAccountId, amountText, receivedText, description, occurredOn, notes };
      const result = validateTransfer(draft, accounts);
      if (!result.ok) return setErrors(result.errors);
      key = JSON.stringify(result.value);
      run = () => saveTransfer(ids.current.transaction, result.value, item, ids.current.operation);
      message = editing ? 'Transfer updated' : 'Transfer saved';
    } else {
      const draft: EntryDraft = { kind: mode, amountText, description, occurredOn, paymentMethod, accountId, categoryId, notes };
      const result = validateEntry(draft, accounts, categories);
      if (!result.ok) return setErrors(result.errors);
      key = JSON.stringify(result.value);
      run = () => saveEntry(ids.current.transaction, result.value, item, ids.current.operation);
      message = editing ? 'Transaction updated' : mode === 'income' ? 'Income saved' : 'Expense saved';
    }
    // A changed draft is a new request; an identical retry reuses the operation id.
    if (ids.current.key !== key) ids.current = { ...ids.current, operation: newId(), key };
    inFlight.current = true;
    setSaving(true);
    setErrors({});
    try {
      await run();
      if (!editing) ids.current = { transaction: newId(), operation: newId(), key: '' };
      onSaved(message);
    } catch (error) {
      setErrors({ form: errorMessage(error) });
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  };

  const id = (name: string) => `${fieldId}-${name}`;
  const amountCurrency = account?.currency ?? 'INR';
  const amount = parseAmount(amountText, amountCurrency);
  const cardDetails = useFinance((st) => st.cardDetails.find((d) => d.accountId === account?.id));
  const cardWarning = (() => {
    if (mode !== 'expense' || account?.kind !== 'credit_card' || !cardDetails || !amount.ok) return null;
    const previousOnCard = item?.primary?.accountId === account.id ? Math.abs(item.primary.amountMinor) : 0;
    const available = cardDetails.creditLimitMinor + account.balanceMinor + previousOnCard;
    return amount.amountMinor > available ? `This takes ${account.name} over its limit (${formatMoney(Math.max(0, available), account.currency)} available). It will still be recorded.` : null;
  })();
  const received = crossCurrency && toAccount ? parseAmount(receivedText, toAccount.currency) : null;

  return (
    <form
      ref={form}
      id={id('form')}
      className="form tx-form"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
      noValidate
    >
      <Segmented
        className="segmented--kinds"
        label="Transaction type"
        testPrefix="mode-"
        value={mode}
        onChange={chooseMode}
        options={MODES.filter((option) => !editing || (option.value === 'transfer') === (mode === 'transfer')).map(({ value, label, icon: Icon }) => ({
          value,
          label: (
            <>
              <Icon size={16} aria-hidden="true" /> {label}
            </>
          ),
        }))}
      />

      <div className="field amount-field">
        <div className="field__head">
          <label htmlFor={id('amount')} className="field__label">
            {mode === 'transfer' ? 'Amount sent' : 'Amount'} {account ? `(${account.currency})` : ''}
          </label>
          {amount.ok && <span className="field__hint">{formatMoney(amount.amountMinor, amountCurrency)}</span>}
        </div>
        <input
          id={id('amount')}
          className={`field__input amount-field__input amount-field__input--${mode}`}
          inputMode="decimal"
          autoComplete="off"
          placeholder="0"
          value={amountText}
          onChange={(e) => setAmountText(e.target.value)}
          aria-invalid={Boolean(errors.amountText)}
          data-testid="tx-amount"
        />
        {errors.amountText && <span className="field__error">{errors.amountText}</span>}
      </div>

      {mode !== 'transfer' && (
        <div className="field">
          <span className="field__label" id={id('method-label')}>
            {mode === 'expense' ? 'Paid with' : 'Received via'}
          </span>
          <div className="chips" role="radiogroup" aria-labelledby={id('method-label')}>
            {PAYMENT_METHODS.map((method) => {
              const available = isPaymentMethodAvailable(method.value, mode === 'income' ? 'income' : 'expense');
              return (
                <button
                  key={method.value}
                  type="button"
                  role="radio"
                  aria-checked={paymentMethod === method.value}
                  className={`chip${paymentMethod === method.value ? ' is-selected' : ''}`}
                  onClick={() => available && choosePayment(method.value)}
                  disabled={!available}
                  data-testid={`method-${method.value}`}
                >
                  {method.label}
                </button>
              );
            })}
          </div>
          {errors.paymentMethod && <span className="field__error">{errors.paymentMethod}</span>}
        </div>
      )}

      {mode !== 'transfer' && (
        <div className="field" key={paymentMethod ?? 'none'}>
          <span className="field__label" id={id('account-label')}>
            {paymentMethod === 'credit_card' ? 'Credit card' : paymentMethod === 'upi' ? 'UPI account' : paymentMethod === 'bank' ? 'Bank account' : 'Account'}
          </span>
          {accountOptions.length === 0 ? (
            <p className="inline-note" data-testid="no-account">
              {paymentMethod === 'credit_card' ? 'No credit cards yet. Add one from Home, Credit cards.' : 'No account for this yet. Add one from Home, Total balance.'}
            </p>
          ) : (
            <AccountCarousel accounts={accountOptions} selectedId={accountId} onSelect={chooseAccount} labelledBy={id('account-label')} />
          )}
          {errors.accountId && <span className="field__error">{errors.accountId}</span>}
          {cardWarning && (
            <span className="field__hint field__hint--warning" role="status" data-testid="card-limit-warning">
              {cardWarning}
            </span>
          )}
        </div>
      )}

      {mode === 'transfer' && (
        <>
          <div className="field">
            <span className="field__label" id={id('from-label')}>
              From
            </span>
            <AccountCarousel accounts={accountOptions} selectedId={accountId} onSelect={chooseFrom} labelledBy={id('from-label')} testId="tx-from-account" />
            {errors.fromAccountId && <span className="field__error">{errors.fromAccountId}</span>}
          </div>
          <div className="field">
            <span className="field__label" id={id('to-label')}>
              To
            </span>
            <AccountCarousel accounts={transferAccounts.filter((option) => option.id !== accountId)} selectedId={toAccountId} onSelect={setToAccountId} labelledBy={id('to-label')} testId="tx-to-account" />
            {errors.toAccountId && <span className="field__error">{errors.toAccountId}</span>}
          </div>
        </>
      )}

      {crossCurrency && toAccount && account && (
        <div className="field">
          <label htmlFor={id('received')} className="field__label">
            Amount received ({toAccount.currency})
          </label>
          <input id={id('received')} className="field__input" inputMode="decimal" value={receivedText} onChange={(e) => setReceivedText(e.target.value)} aria-invalid={Boolean(errors.receivedText)} data-testid="tx-received" />
          {errors.receivedText ? (
            <span className="field__error">{errors.receivedText}</span>
          ) : (
            <span className="field__hint">
              {amount.ok && received?.ok
                ? `Rate recorded: 1 ${account.currency} = ${impliedRate(amount.amountMinor, account.currency, received.amountMinor, toAccount.currency).replace(/\.?0+$/, '')} ${toAccount.currency}`
                : 'Enter what actually arrived; FinTrack records the rate from both amounts.'}
            </span>
          )}
        </div>
      )}

      <div className={mode === 'transfer' ? '' : 'field-pair'}>
        {mode !== 'transfer' && (
          <div className="field">
            <label htmlFor={id('category')} className="field__label">
              Category
            </label>
            <CategoryField
              key={mode}
              id={id('category')}
              kind={mode}
              value={categoryId}
              categories={kindCategories}
              existing={categories}
              invalid={Boolean(errors.categoryId)}
              onChange={(next) => {
                setCategoryId(next);
                setErrors((e) => ({ ...e, categoryId: undefined }));
              }}
              onEdit={
                onEditCategories &&
                (() => {
                  parkedDraft = { userId, mode, amountText, description, occurredOn, paymentMethod, accountId, categoryId };
                  onEditCategories();
                })
              }
            />
            {errors.categoryId && <span className="field__error">{errors.categoryId}</span>}
          </div>
        )}
        <div className="field">
          <label htmlFor={id('date')} className="field__label">
            Date
          </label>
          <DateField id={id('date')} value={occurredOn} onChange={setOccurredOn} invalid={Boolean(errors.occurredOn)} testId="tx-date" />
          {errors.occurredOn && <span className="field__error">{errors.occurredOn}</span>}
        </div>
      </div>

      <div className="field">
        <label htmlFor={id('description')} className="field__label">
          Description
        </label>
        <DescriptionInput id={id('description')} value={description} onChange={setDescription} history={history} invalid={Boolean(errors.description)} placeholder={mode === 'income' ? 'e.g. December salary' : mode === 'expense' ? 'e.g. Groceries' : 'e.g. Move to savings'} />
        {errors.description && <span className="field__error">{errors.description}</span>}
      </div>

      {errors.form && (
        <p className="inline-alert" role="alert" data-testid="tx-error">
          {errors.form}
        </p>
      )}
      <FormFooter>
        <button type="button" className="button button--ghost" onClick={onCancel} data-testid="tx-cancel">
          Cancel
        </button>
        <button type="submit" form={id('form')} className={`button button--primary button--${mode}`} disabled={saving} aria-busy={saving} data-testid="tx-save">
          {saving ? 'Saving…' : 'Save'}
        </button>
      </FormFooter>
    </form>
  );
}
