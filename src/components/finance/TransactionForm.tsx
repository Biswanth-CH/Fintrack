import { useId, useMemo, useRef, useState } from 'react';
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Plus } from 'lucide-react';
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
import { newId } from '../../lib/ids';
import { errorMessage } from '../../services/cloud/cloudErrors';
import { saveEntry, saveTransfer, useFinance } from '../../store/financeStore';
import type { PaymentMethod, TransactionListItem } from '../../types/finance';
import { formatMoney, parseAmount, toDecimalString } from '../../utils/money';
import { CategoryModal } from './CategoryModal';
import { CategoryIcon } from './icons';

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

type AllErrors = FieldErrors<keyof EntryDraft | keyof TransferDraft> & { form?: string };

/**
 * Add / edit form for income, expenses and transfers. The same ids are reused when an identical
 * save is retried (double tap, timeout), so the server applies it exactly once.
 */
export function TransactionForm({ item, onSaved }: { item: TransactionListItem | null; onSaved: (message: string) => void }) {
  const accounts = useFinance((s) => s.accounts);
  const categories = useFinance((s) => s.categories);
  const editing = item !== null;
  const [mode, setMode] = useState<Mode>(initialMode(item));
  const [amountText, setAmountText] = useState(item?.primary ? toDecimalString(Math.abs(item.primary.amountMinor), item.primary.currency) : '');
  const [receivedText, setReceivedText] = useState(item?.counter ? toDecimalString(item.counter.amountMinor, item.counter.currency) : '');
  const [description, setDescription] = useState(item?.description ?? '');
  const [occurredOn, setOccurredOn] = useState(item?.occurredOn ?? todayKey());
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod | null>(item ? item.paymentMethod : 'cash');
  const [accountId, setAccountId] = useState<string | null>(item?.primary?.accountId ?? defaultAccountFor('cash', accounts, null)?.id ?? null);
  const [toAccountId, setToAccountId] = useState<string | null>(item?.counter?.accountId ?? null);
  const [categoryId, setCategoryId] = useState<string | null>(item?.categoryId ?? null);
  const [notes, setNotes] = useState(item?.notes ?? '');
  const [errors, setErrors] = useState<AllErrors>({});
  const [saving, setSaving] = useState(false);
  const [categoryModal, setCategoryModal] = useState(false);
  const inFlight = useRef(false);
  const ids = useRef({ transaction: item?.id ?? newId(), operation: newId(), key: '' });
  const fieldId = useId();

  const activeAccounts = accounts.filter((a) => a.archivedAt === null || a.id === accountId || a.id === toAccountId);
  const transferAccounts = activeAccounts.filter((a) => a.kind !== 'credit_card');
  const accountOptions = mode === 'transfer' ? transferAccounts : paymentMethod ? eligibleAccounts(paymentMethod, activeAccounts) : activeAccounts.filter((a) => a.kind !== 'credit_card');
  const account = accounts.find((a) => a.id === accountId);
  const toAccount = accounts.find((a) => a.id === toAccountId);
  const crossCurrency = mode === 'transfer' && account && toAccount && account.currency !== toAccount.currency;
  const kindCategories = useMemo(
    () => (mode === 'transfer' ? [] : categories.filter((c) => c.kind === mode && (c.archivedAt === null || c.id === item?.categoryId))),
    [categories, mode, item?.categoryId],
  );

  const choosePayment = (method: PaymentMethod) => {
    setPaymentMethod(method);
    setAccountId(defaultAccountFor(method, accounts, accountId)?.id ?? null);
    setErrors((e) => ({ ...e, paymentMethod: undefined, accountId: undefined }));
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
  const preview = parseAmount(amountText, amountCurrency);
  const cardDetails = useFinance((st) => st.cardDetails.find((d) => d.accountId === account?.id));
  const cardWarning = (() => {
    if (mode !== 'expense' || account?.kind !== 'credit_card' || !cardDetails || !preview.ok) return null;
    const previousOnCard = item?.primary?.accountId === account.id ? Math.abs(item.primary.amountMinor) : 0;
    const available = cardDetails.creditLimitMinor + account.balanceMinor + previousOnCard;
    return preview.amountMinor > available ? `This takes ${account.name} over its limit (${formatMoney(Math.max(0, available), account.currency)} available). It will still be recorded.` : null;
  })();
  const received = crossCurrency && toAccount ? parseAmount(receivedText, toAccount.currency) : null;

  return (
    <form
      className="form tx-form"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
      noValidate
    >
      <div className="segmented segmented--kinds" role="radiogroup" aria-label="Transaction type">
        {MODES.filter((option) => !editing || (option.value === 'transfer') === (mode === 'transfer')).map((option) => {
          const Icon = option.icon;
          return (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={mode === option.value}
              className={`segmented__option segmented__option--${option.value}${mode === option.value ? ' is-active' : ''}`}
              onClick={() => chooseMode(option.value)}
              data-testid={`mode-${option.value}`}
            >
              <Icon size={16} aria-hidden="true" /> {option.label}
            </button>
          );
        })}
      </div>

      <div className="field amount-field">
        <label htmlFor={id('amount')} className="field__label">
          {mode === 'transfer' ? 'Amount sent' : 'Amount'} {account ? `(${account.currency})` : ''}
        </label>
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
        {errors.amountText ? <span className="field__error">{errors.amountText}</span> : preview.ok && <span className="field__hint">{formatMoney(preview.amountMinor, amountCurrency)}</span>}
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

      <div className={mode === 'transfer' ? 'field-pair' : ''}>
        <div className="field">
          <label htmlFor={id('account')} className="field__label">
            {mode === 'transfer' ? 'From' : 'Account'}
          </label>
          <select
            id={id('account')}
            className="field__input field__select"
            value={accountId ?? ''}
            onChange={(e) => {
              const next = e.target.value || null;
              setAccountId(next);
              if (mode === 'transfer' && next !== null && next === toAccountId) setToAccountId(transferAccounts.find((a) => a.id !== next && a.archivedAt === null)?.id ?? null);
            }}
            disabled={mode !== 'transfer' && paymentMethod === 'cash' && accountOptions.length <= 1}
            aria-invalid={Boolean(errors.accountId || errors.fromAccountId)}
            data-testid="tx-account"
          >
            {accountId === null && <option value="">{accountOptions.length === 0 ? 'No eligible account. Add one first' : 'Choose an account'}</option>}
            {accountOptions.map((option) => (
              <option key={option.id} value={option.id}>
                {option.name} · {option.kind === 'credit_card' ? `${formatMoney(-option.balanceMinor, option.currency)} owed` : formatMoney(option.balanceMinor, option.currency)}
              </option>
            ))}
          </select>
          {(errors.accountId || errors.fromAccountId) && <span className="field__error">{errors.accountId ?? errors.fromAccountId}</span>}
          {cardWarning && (
            <span className="field__hint field__hint--warning" role="status" data-testid="card-limit-warning">
              {cardWarning}
            </span>
          )}
        </div>
        {mode === 'transfer' && (
          <div className="field">
            <label htmlFor={id('to')} className="field__label">
              To
            </label>
            <select id={id('to')} className="field__input field__select" value={toAccountId ?? ''} onChange={(e) => setToAccountId(e.target.value || null)} aria-invalid={Boolean(errors.toAccountId)} data-testid="tx-to-account">
              {toAccountId === null && <option value="">Choose an account</option>}
              {transferAccounts
                .filter((option) => option.id !== accountId)
                .map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.name} · {option.currency}
                  </option>
                ))}
            </select>
            {errors.toAccountId && <span className="field__error">{errors.toAccountId}</span>}
          </div>
        )}
      </div>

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
              {preview.ok && received?.ok
                ? `Rate recorded: 1 ${account.currency} = ${impliedRate(preview.amountMinor, account.currency, received.amountMinor, toAccount.currency).replace(/\.?0+$/, '')} ${toAccount.currency}`
                : 'Enter what actually arrived; FinTrack records the rate from both amounts.'}
            </span>
          )}
        </div>
      )}

      {mode !== 'transfer' && (
        <div className="field">
          <span className="field__label" id={id('category-label')}>
            Category
          </span>
          <div className="category-grid" role="radiogroup" aria-labelledby={id('category-label')}>
            {kindCategories.map((category) => (
              <button
                key={category.id}
                type="button"
                role="radio"
                aria-checked={categoryId === category.id}
                className={`category-tile${categoryId === category.id ? ' is-selected' : ''}`}
                onClick={() => {
                  setCategoryId(category.id);
                  setErrors((e) => ({ ...e, categoryId: undefined }));
                }}
                title={category.description || undefined}
                data-testid="category-tile"
              >
                <CategoryIcon name={category.icon} size={20} />
                <span>{category.name}</span>
              </button>
            ))}
            <button type="button" className="category-tile category-tile--new" onClick={() => setCategoryModal(true)} data-testid="new-category">
              <Plus size={20} aria-hidden="true" />
              <span>New</span>
            </button>
          </div>
          {errors.categoryId && <span className="field__error">{errors.categoryId}</span>}
        </div>
      )}

      <div className="field">
        <label htmlFor={id('description')} className="field__label">
          Description{mode === 'transfer' ? ' (optional)' : ''}
        </label>
        <input id={id('description')} className="field__input" maxLength={140} placeholder={mode === 'income' ? 'e.g. December salary' : mode === 'expense' ? 'e.g. Groceries' : 'e.g. Move to savings'} value={description} onChange={(e) => setDescription(e.target.value)} aria-invalid={Boolean(errors.description)} data-testid="tx-description" />
        {errors.description && <span className="field__error">{errors.description}</span>}
      </div>

      <div className="field">
        <label htmlFor={id('date')} className="field__label">
          Date
        </label>
        <input id={id('date')} type="date" className="field__input" value={occurredOn} max="2100-12-31" onChange={(e) => setOccurredOn(e.target.value)} aria-invalid={Boolean(errors.occurredOn)} data-testid="tx-date" />
        {errors.occurredOn && <span className="field__error">{errors.occurredOn}</span>}
      </div>

      <div className="field">
        <label htmlFor={id('notes')} className="field__label">
          Notes (optional)
        </label>
        <textarea id={id('notes')} className="field__input field__textarea" rows={2} maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </div>

      {errors.form && (
        <p className="inline-alert" role="alert" data-testid="tx-error">
          {errors.form}
        </p>
      )}
      <button type="submit" className={`button button--primary button--block button--${mode}`} disabled={saving} aria-busy={saving} data-testid="tx-save">
        {saving ? 'Saving…' : editing ? 'Save changes' : `Save ${mode}`}
      </button>

      <CategoryModal
        isOpen={categoryModal}
        kind={mode === 'income' ? 'income' : 'expense'}
        existing={categories}
        onClose={() => setCategoryModal(false)}
        onCreated={(created) => {
          setCategoryId(created.id);
          setCategoryModal(false);
        }}
      />
    </form>
  );
}
