import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { ArrowLeftRight, Banknote, CreditCard, Landmark, type LucideIcon, TrendingDown, TrendingUp, WalletCards } from 'lucide-react';
import { EmptyAction, EmptyNote } from '../EmptyNote';
import {
  defaultAccountFor,
  defaultPaymentMethod,
  eligibleAccounts,
  inPaymentOrder,
  impliedRate,
  isPaymentMethodAvailable,
  paymentChoice,
  PAYMENT_METHODS,
  todayKey,
  validateEntry,
  validateTransfer,
  type EntryDraft,
  type FieldErrors,
  type TransferDraft,
} from '../../domain/ledger';
import { useHistorySample } from '../../hooks/useHistorySample';
import { useSubcategories, useSubcategoriesOn } from '../../hooks/useSubcategories';
import { useOrderedCategories } from '../../hooks/useOrderedCategories';
import { newId } from '../../lib/ids';
import { errorMessage } from '../../services/cloud/cloudErrors';
import { saveEntry, saveTransfer, useFinance } from '../../store/financeStore';
import { useUiPreferences } from '../../store/uiPreferencesStore';
import type { PaymentMethod, TransactionListItem } from '../../types/finance';
import { formatMoney, parseAmount, toDecimalString } from '../../utils/money';
import { celebrate } from '../../utils/celebrate';
import { prefersReducedMotion } from '../../utils/motion';
import { showToast } from '../../store/toastStore';
import { useClearOnChange } from '../../hooks/useClearOnChange';
import { Req } from '../ui/Req';
import { Segmented } from '../motion/PillBar';
import { SlideSwap } from '../motion/SlideSwap';
import { SaveButton, type SaveState } from '../motion/SaveButton';
import { DateField } from '../ui/DateField';
import { AccountCarousel } from './AccountPicker';
import { ArrangeAccounts } from './ArrangeAccounts';
import { CategoryField } from './CategoryField';
import { SubcategoryField } from './SubcategoryField';
import { DescriptionInput } from './DescriptionInput';
import { refuse } from '../../utils/shake';
import { AmountInput } from '../ui/AmountInput';

/** Long enough to see the button close into its spinner, and then the check. */
const SPIN_MS = 480;
const CHECK_MS = 560;
const pause = (ms: number) => new Promise<void>((done) => window.setTimeout(done, prefersReducedMotion() ? 0 : ms));

const METHOD_ICON: Partial<Record<PaymentMethod, ReactNode>> = {
  upi: <Landmark size={16} aria-hidden="true" />,
  bank: <Landmark size={16} aria-hidden="true" />,
  credit_card: <CreditCard size={16} aria-hidden="true" />,
  cash: <Banknote size={16} aria-hidden="true" />,
};

type Mode = 'expense' | 'income' | 'transfer';

const MODES: { value: Mode; label: string; icon: LucideIcon }[] = [
  { value: 'expense', label: 'Expense', icon: TrendingDown },
  { value: 'income', label: 'Income', icon: TrendingUp },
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
  /** Only when chosen. Without it the day is today, also past midnight. */
  pickedOn: string | null;
  paymentMethod: PaymentMethod | null;
  accountId: string | null;
  categoryId: string | null;
  subcategoryId: string | null;
}
let parkedDraft: (Draft & { userId: string | null }) | null = null;

/** The next new transaction starts as this kind (Home's "Add" on Income and Spent). */
export function startNewAs(userId: string | null, mode: 'income' | 'expense'): void {
  parkedDraft = { userId, mode, amountText: '', description: '', pickedOn: null, paymentMethod: null, accountId: null, categoryId: null, subcategoryId: null };
}

type AllErrors = FieldErrors<keyof EntryDraft | keyof TransferDraft> & { form?: string; subcategoryId?: string };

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
  const [pickedOn, setPickedOn] = useState(item?.occurredOn ?? draft?.pickedOn ?? null);
  const occurredOn = pickedOn ?? todayKey();
  const [firstMethod] = useState(() => defaultPaymentMethod(mode === 'income' ? 'income' : 'expense', accounts));
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod | null>(item ? paymentChoice(item.paymentMethod) : (draft?.paymentMethod ?? firstMethod));
  const cardOrder = useUiPreferences((p) => p.accountOrder);
  const [accountId, setAccountId] = useState<string | null>(item?.primary?.accountId ?? draft?.accountId ?? defaultAccountFor(firstMethod, accounts, null, cardOrder)?.id ?? null);
  const [toAccountId, setToAccountId] = useState<string | null>(item?.counter?.accountId ?? null);
  const [categoryId, setCategoryId] = useState<string | null>(item?.categoryId ?? draft?.categoryId ?? null);
  const [subcategoryId, setSubcategoryId] = useState<string | null>(item?.subcategoryId ?? draft?.subcategoryId ?? null);
  const withSubcategories = useSubcategoriesOn();
  const subcategories = useSubcategories(categoryId);
  const chooseCategory = (next: string | null) => {
    if (next !== categoryId) setSubcategoryId(null);
    setCategoryId(next);
    setErrors((e) => ({ ...e, categoryId: undefined, subcategoryId: undefined }));
  };
  // No longer asked for (the description says it). Notes saved earlier are kept as they are.
  const notes = item?.notes ?? '';
  const [errors, setErrors] = useState<AllErrors>({});
  useClearOnChange({ amountText, receivedText, description, occurredOn: pickedOn }, (field) => setErrors((all) => ({ ...all, [field]: undefined })));
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const saveButton = useRef<HTMLButtonElement>(null);
  const inFlight = useRef(false);
  const open = useRef(true);
  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
    };
  }, []);
  const ids = useRef({ transaction: item?.id ?? newId(), operation: newId(), key: '' });
  const fieldId = useId();

  const activeAccounts = accounts.filter((a) => a.archivedAt === null || a.id === accountId || a.id === toAccountId);
  const transferAccounts = inPaymentOrder(activeAccounts.filter((a) => a.kind !== 'credit_card'), cardOrder);
  const accountOptions = mode === 'transfer' ? transferAccounts : paymentMethod ? eligibleAccounts(paymentMethod, activeAccounts, cardOrder) : activeAccounts.filter((a) => a.kind !== 'credit_card');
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
    setAccountId(defaultAccountFor(method, accounts, accountId, cardOrder)?.id ?? null);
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
    chooseCategory(null);
    setErrors({});
    if (next === 'transfer') {
      const from = transferAccounts.find((a) => a.id === accountId) ?? transferAccounts[0];
      setAccountId(from?.id ?? null);
      setToAccountId(transferAccounts.find((a) => a.id !== from?.id)?.id ?? null);
    } else if (next === 'income' && (!paymentMethod || paymentMethod === 'credit_card')) {
      choosePayment(defaultPaymentMethod('income', accounts));
    } else if (paymentMethod) {
      setAccountId(defaultAccountFor(paymentMethod, accounts, accountId, cardOrder)?.id ?? null);
    }
  };

  const submit = async () => {
    if (inFlight.current) return;
    // Asked again here: the form may have been open since yesterday.
    const occurredOn = pickedOn ?? todayKey();
    let key: string;
    let run: () => Promise<void>;
    let message: string;
    if (mode === 'transfer') {
      const draft: TransferDraft = { fromAccountId: accountId, toAccountId, amountText, receivedText, description, occurredOn, notes };
      const result = validateTransfer(draft, accounts);
      if (!result.ok) return setErrors(refuse(result.errors));
      key = JSON.stringify(result.value);
      run = () => saveTransfer(ids.current.transaction, result.value, item, ids.current.operation);
      message = editing ? 'Transfer updated' : 'Transfer saved';
    } else {
      const draft: EntryDraft = { kind: mode, amountText, description, occurredOn, paymentMethod, accountId, categoryId, notes };
      const result = validateEntry(draft, accounts, categories);
      const unanswered = subcategories.length > 0 && !subcategories.some((each) => each.id === subcategoryId) ? { subcategoryId: 'Choose a subcategory.' } : null;
      if (!result.ok || unanswered) return setErrors(refuse({ ...(result.ok ? null : result.errors), ...unanswered }));
      // Said only when it changes, so the transaction keeps the one it has while they are switched off.
      const before = item?.categoryId === categoryId ? (item.subcategoryId ?? null) : null;
      const entry = withSubcategories && subcategoryId !== before ? { ...result.value, subcategoryId } : result.value;
      key = JSON.stringify(entry);
      run = () => saveEntry(ids.current.transaction, entry, item, ids.current.operation);
      message = editing ? 'Transaction updated' : mode === 'income' ? 'Income saved' : 'Expense saved';
    }
    // A changed draft is a new request; an identical retry reuses the operation id.
    if (ids.current.key !== key) ids.current = { ...ids.current, operation: newId(), key };
    inFlight.current = true;
    setSaveState('saving');
    setErrors({});
    try {
      await Promise.all([run(), pause(SPIN_MS)]);
      if (!editing) ids.current = { transaction: newId(), operation: newId(), key: '' };
      // Left for another screen meanwhile: say it is saved, and stay there.
      if (!open.current) return showToast(message);
      setSaveState('saved');
      if (!editing) celebrate(saveButton.current);
      await pause(CHECK_MS);
      if (open.current) onSaved(message);
      else showToast(message);
    } catch (error) {
      setErrors(refuse({ form: errorMessage(error) }));
    } finally {
      inFlight.current = false;
      setSaveState('idle');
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
    return amount.amountMinor > available ? `Over the limit. ${formatMoney(Math.max(0, available), account.currency)} available on ${account.name}.` : null;
  })();
  const received = crossCurrency && toAccount ? parseAmount(receivedText, toAccount.currency) : null;

  const date = (
    <div className="field bill-date">
      <label htmlFor={id('date')} className="field__label">
        Date<Req />
      </label>
      <DateField id={id('date')} value={occurredOn} onChange={setPickedOn} invalid={Boolean(errors.occurredOn)} testId="tx-date" />
      {errors.occurredOn && <span className="field__error">{errors.occurredOn}</span>}
    </div>
  );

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
            {mode === 'transfer' ? 'Amount sent' : 'Amount'} {account ? `(${account.currency})` : ''}<Req />
          </label>
          {amount.ok && <span className="field__hint">{formatMoney(amount.amountMinor, amountCurrency)}</span>}
        </div>
        <AmountInput
          id={id('amount')}
          className={`field__input amount-field__input amount-field__input--${mode}`}
          placeholder="0"
          value={amountText}
          onValue={(text) => setAmountText(text)}
          aria-invalid={Boolean(errors.amountText)}
          data-testid="tx-amount"
        />
        {errors.amountText && <span className="field__error">{errors.amountText}</span>}
      </div>

      {mode !== 'transfer' && (
        <div className="field">
          <span className="field__label" id={id('method-label')}>
            {mode === 'expense' ? 'Paid with' : 'Received via'}<Req />
          </span>
          <div className="chips chips--methods" role="radiogroup" aria-labelledby={id('method-label')}>
            {PAYMENT_METHODS.filter((method) => method.value === paymentMethod || isPaymentMethodAvailable(method.value, mode)).map((method) => (
                <button
                  key={method.value}
                  type="button"
                  role="radio"
                  aria-checked={paymentMethod === method.value}
                  className={`chip${paymentMethod === method.value ? ' is-selected' : ''}`}
                  onClick={() => choosePayment(method.value)}
                  data-testid={`method-${method.value}`}
                >
                  {METHOD_ICON[method.value]} {method.label}
                </button>
            ))}
          </div>
          {errors.paymentMethod && <span className="field__error">{errors.paymentMethod}</span>}
        </div>
      )}

      {mode !== 'transfer' && (
        <div className="field">
          <div className="arrange-label">
            <span className="field__label" id={id('account-label')}>
              {paymentMethod === 'credit_card' ? 'Credit card' : 'Account'}<Req />
            </span>
            {/* A new transaction moves to the new first card, an old one keeps the account it has. */}
            <ArrangeAccounts accounts={accountOptions} title={paymentMethod === 'credit_card' ? 'Credit cards' : paymentMethod === 'cash' ? 'Cash' : 'Accounts'} onFirst={(first) => !item && chooseAccount(first)} />
          </div>
          <SlideSwap index={PAYMENT_METHODS.findIndex((each) => each.value === paymentMethod)}>
            {accountOptions.length === 0 ? (
              <EmptyNote
                key={paymentMethod}
                row
                testId="no-account"
                icon={paymentMethod === 'credit_card' ? CreditCard : WalletCards}
                text={paymentMethod === 'credit_card' ? 'No credit cards yet' : 'No account for this yet'}
                // What is typed so far is kept as a draft, but only for a new transaction.
                action={!item && <EmptyAction label="Add" name={paymentMethod === 'credit_card' ? 'Add a credit card' : 'Add an account'} onPress={() => (window.location.hash = paymentMethod === 'credit_card' ? '#/cards/new' : '#/accounts/new')} />}
              />
            ) : (
              <AccountCarousel key={paymentMethod} accounts={accountOptions} selectedId={accountId} onSelect={chooseAccount} labelledBy={id('account-label')} />
            )}
          </SlideSwap>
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
              From<Req />
            </span>
            <AccountCarousel accounts={accountOptions} selectedId={accountId} onSelect={chooseFrom} labelledBy={id('from-label')} testId="tx-from-account" />
            {errors.fromAccountId && <span className="field__error">{errors.fromAccountId}</span>}
          </div>
          <div className="field">
            <span className="field__label" id={id('to-label')}>
              To<Req />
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
          <AmountInput id={id('received')} className="field__input" value={receivedText} onValue={(text) => setReceivedText(text)} aria-invalid={Boolean(errors.receivedText)} data-testid="tx-received" />
          {errors.receivedText ? (
            <span className="field__error">{errors.receivedText}</span>
          ) : (
            <span className="field__hint">
              {amount.ok && received?.ok
                ? `1 ${account.currency} = ${impliedRate(amount.amountMinor, account.currency, received.amountMinor, toAccount.currency).replace(/\.?0+$/, '')} ${toAccount.currency}`
                : 'What actually arrived'}
            </span>
          )}
        </div>
      )}

      <div className="bill-rows">
        {mode !== 'transfer' && (
          <div className="bill-line">
          <div className="field">
            <label htmlFor={id('category')} className="field__label">
              Category<Req />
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
                chooseCategory(next);
              }}
              onEdit={
                onEditCategories &&
                (() => {
                  parkedDraft = { userId, mode, amountText, description, pickedOn, paymentMethod, accountId, categoryId, subcategoryId };
                  onEditCategories();
                })
              }
            />
            {errors.categoryId && <span className="field__error">{errors.categoryId}</span>}
          </div>
          {date}
          </div>
        )}
        {mode !== 'transfer' && (
          <SubcategoryField categoryId={categoryId} value={subcategoryId} error={errors.subcategoryId} onChange={(next) => (setSubcategoryId(next), setErrors((e) => ({ ...e, subcategoryId: undefined })))} />
        )}
        <div className="bill-line">
        <div className="field">
        <label htmlFor={id('description')} className="field__label">
          Description<Req />
        </label>
        <DescriptionInput id={id('description')} value={description} onChange={setDescription} history={history} invalid={Boolean(errors.description)} placeholder={mode === 'income' ? 'e.g. December salary' : mode === 'expense' ? 'e.g. Groceries' : 'e.g. Move to savings'} />
        {errors.description && <span className="field__error">{errors.description}</span>}
        </div>
        {mode === 'transfer' && date}
        </div>
      </div>

      {errors.form && (
        <p className="inline-alert" role="alert" data-testid="tx-error">
          {errors.form}
        </p>
      )}
      {/* The last part of the bill. It stays in sight above the tab bar, or the keyboard, while the rest scrolls. */}
      <div className="bill-footer" role="group" aria-label="Form actions" data-testid="form-footer">
        <button type="button" className="button button--ghost" onClick={onCancel} data-testid="tx-cancel">
          Cancel
        </button>
        <SaveButton state={saveState} form={id('form')} className={`button--${mode}`} testId="tx-save" buttonRef={saveButton} />
      </div>
    </form>
  );
}
