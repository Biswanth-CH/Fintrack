import { useEffect, useId, useRef, useState } from 'react';
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Plus, SlidersHorizontal } from 'lucide-react';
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
import { useCards } from '../../hooks/useCards';
import { useHistorySample } from '../../hooks/useHistorySample';
import { useOrderedCategories } from '../../hooks/useOrderedCategories';
import { newId } from '../../lib/ids';
import { errorMessage } from '../../services/cloud/cloudErrors';
import { saveEntry, saveTransfer, useFinance } from '../../store/financeStore';
import { useUiPreferences } from '../../store/uiPreferencesStore';
import type { PaymentMethod, TransactionListItem } from '../../types/finance';
import { formatMoney, parseAmount, toDecimalString } from '../../utils/money';
import { FormFooter } from '../FormFooter';
import { AccountPicker, CardCarousel } from './AccountPicker';
import { CategoryModal } from './CategoryModal';
import { DescriptionInput } from './DescriptionInput';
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

/** Categories shown before "Show all". */
const CATEGORY_PREVIEW = 7;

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
  const [description, setDescription] = useState(item ? (item.description === item.categoryName ? '' : item.description) : (draft?.description ?? ''));
  const [occurredOn, setOccurredOn] = useState(item?.occurredOn ?? draft?.occurredOn ?? todayKey());
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod | null>(item ? item.paymentMethod : (draft?.paymentMethod ?? 'cash'));
  const [accountId, setAccountId] = useState<string | null>(item?.primary?.accountId ?? draft?.accountId ?? defaultAccountFor('cash', accounts, null)?.id ?? null);
  const [toAccountId, setToAccountId] = useState<string | null>(item?.counter?.accountId ?? null);
  const [categoryId, setCategoryId] = useState<string | null>(item?.categoryId ?? draft?.categoryId ?? null);
  // No longer asked for (the description says it). Notes saved earlier are kept as they are.
  const notes = item?.notes ?? '';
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
  const history = useHistorySample();
  const cards = useCards();
  const hiddenCategories = useUiPreferences((p) => p.hiddenCategoryIds);
  const [allCategories, setAllCategories] = useState(false);
  const ordered = useOrderedCategories(mode === 'income' ? 'income' : 'expense');
  // Hidden ones stay out unless this transaction already uses one (then it leads the list).
  const own = categories.find((c) => c.id === categoryId && c.kind === mode && (c.archivedAt !== null || hiddenCategories.includes(c.id)));
  const kindCategories = [...(own ? [own] : []), ...ordered.filter((c) => !hiddenCategories.includes(c.id) && c.id !== own?.id)];
  const preview = kindCategories.slice(0, CATEGORY_PREVIEW);
  const picked = kindCategories.find((c) => c.id === categoryId);
  const shownCategories = allCategories || kindCategories.length <= CATEGORY_PREVIEW + 1 ? kindCategories : picked && !preview.includes(picked) ? [...preview.slice(0, -1), picked] : preview;

  const choosePayment = (method: PaymentMethod) => {
    setPaymentMethod(method);
    setAccountId(defaultAccountFor(method, accounts, accountId)?.id ?? null);
    setErrors((e) => ({ ...e, paymentMethod: undefined, accountId: undefined }));
  };

  const chooseAccount = (next: string) => {
    setAccountId(next);
    setErrors((e) => ({ ...e, accountId: undefined }));
  };

  const chooseMode = (next: Mode) => {
    if (next === mode) return;
    setMode(next);
    setCategoryId(null);
    setAllCategories(false);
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
      id={id('form')}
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
        {errors.amountText ? <span className="field__error">{errors.amountText}</span> : amount.ok && <span className="field__hint">{formatMoney(amount.amountMinor, amountCurrency)}</span>}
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
          ) : paymentMethod === 'credit_card' ? (
            <CardCarousel cards={cards.filter((card) => accountOptions.some((option) => option.id === card.account.id))} selectedId={accountId} onSelect={chooseAccount} labelledBy={id('account-label')} />
          ) : (
            <AccountPicker accounts={accountOptions} selectedId={accountId} onSelect={chooseAccount} labelledBy={id('account-label')} />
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
      <div className="form">
        <div className="field">
          <label htmlFor={id('account')} className="field__label">
            From
          </label>
          <select
            id={id('account')}
            className="field__input field__select"
            value={accountId ?? ''}
            onChange={(e) => {
              const next = e.target.value || null;
              setAccountId(next);
              if (next !== null && next === toAccountId) setToAccountId(transferAccounts.find((a) => a.id !== next && a.archivedAt === null)?.id ?? null);
            }}
            aria-invalid={Boolean(errors.fromAccountId)}
            data-testid="tx-from-account"
          >
            {accountId === null && <option value="">Choose an account</option>}
            {accountOptions.map((option) => (
              <option key={option.id} value={option.id}>
                {option.name} · {formatMoney(option.balanceMinor, option.currency)}
              </option>
            ))}
          </select>
          {errors.fromAccountId && <span className="field__error">{errors.fromAccountId}</span>}
        </div>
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
      </div>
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

      {mode !== 'transfer' && (
        <div className="field">
          <div className="field__head">
            <span className="field__label" id={id('category-label')}>
              Category
            </span>
            {onEditCategories && (
              <button
                type="button"
                className="link-button"
                onClick={() => {
                  parkedDraft = { userId, mode, amountText, description, occurredOn, paymentMethod, accountId, categoryId };
                  onEditCategories();
                }}
                data-testid="edit-categories"
              >
                <SlidersHorizontal size={16} aria-hidden="true" /> Edit
              </button>
            )}
          </div>
          <div className="category-grid" role="radiogroup" aria-labelledby={id('category-label')}>
            {shownCategories.map((category) => (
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
          {shownCategories.length < kindCategories.length && (
            <button type="button" className="link-button" onClick={() => setAllCategories(true)} data-testid="all-categories">
              Show all {kindCategories.length} categories
            </button>
          )}
          {errors.categoryId && <span className="field__error">{errors.categoryId}</span>}
        </div>
      )}

      <div className="field">
        <label htmlFor={id('description')} className="field__label">
          Description (optional)
        </label>
        <DescriptionInput id={id('description')} value={description} onChange={setDescription} history={history} invalid={Boolean(errors.description)} placeholder={mode === 'income' ? 'e.g. December salary' : mode === 'expense' ? 'e.g. Groceries' : 'e.g. Move to savings'} />
        {errors.description && <span className="field__error">{errors.description}</span>}
      </div>

      <div className="field">
        <label htmlFor={id('date')} className="field__label">
          Date
        </label>
        <input id={id('date')} type="date" className="field__input" value={occurredOn} max="2100-12-31" onChange={(e) => setOccurredOn(e.target.value)} aria-invalid={Boolean(errors.occurredOn)} data-testid="tx-date" />
        {errors.occurredOn && <span className="field__error">{errors.occurredOn}</span>}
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
          {saving ? 'Saving…' : editing ? 'Save changes' : `Save ${mode}`}
        </button>
      </FormFooter>

      <CategoryModal
        isOpen={categoryModal}
        kind={mode === 'income' ? 'income' : 'expense'}
        existing={categories}
        onClose={() => setCategoryModal(false)}
        onSaved={(created) => {
          setCategoryId(created.id);
          setCategoryModal(false);
        }}
      />
    </form>
  );
}
