import { useId, useMemo, useRef, useState } from 'react';
import { CalendarClock, WalletCards } from 'lucide-react';
import { EmptyNote } from '../components/EmptyNote';
import { EmptyState } from '../components/EmptyState';
import { AccountCarousel } from '../components/finance/AccountPicker';
import { CategoryField } from '../components/finance/CategoryField';
import { SubcategoryField } from '../components/finance/SubcategoryField';
import { Segmented } from '../components/motion/PillBar';
import { FormFooter } from '../components/FormFooter';
import { DateField } from '../components/ui/DateField';
import { Select } from '../components/ui/Select';
import { PageHeader } from '../components/finance/PageHeader';
import { inPaymentOrder, isValidDateKey, todayKey } from '../domain/ledger';
import { deviceTimeZone, FREQUENCY_LABEL, upcomingRuns } from '../domain/plans';
import { useSubcategories, useSubcategoriesOn } from '../hooks/useSubcategories';
import { useGoals } from '../hooks/useGoals';
import { newId } from '../lib/ids';
import { errorMessage } from '../services/cloud/cloudErrors';
import { saveSchedule, useFinance } from '../store/financeStore';
import { useUiPreferences } from '../store/uiPreferencesStore';
import { showToast } from '../store/toastStore';
import type { AccountKind, Frequency, PaymentMethod, RecurringSchedule } from '../types/finance';
import { formatMoney, parseAmount, toDecimalString } from '../utils/money';
import { formatDay } from '../components/finance/format';
import type { PageProps } from './pageProps';
import { refuse } from '../utils/shake';
import { AmountInput } from '../components/ui/AmountInput';
import { Req } from '../components/ui/Req';
import { useClearOnChange } from '../hooks/useClearOnChange';

const METHOD_FOR: Record<AccountKind, PaymentMethod> = { cash: 'cash', bank: 'bank', wallet: 'upi', credit_card: 'credit_card' };
const FREQUENCIES: Frequency[] = ['daily', 'weekly', 'monthly', 'yearly'];

/** New or edit schedule: name, amount, category, account, start / end date, frequency. */
export function ScheduleFormPage({ kind: newKind, id, navigate, goBack }: PageProps & { kind?: 'income' | 'expense'; id?: string }) {
  const existing = useFinance((s) => (id ? s.schedules.find((x) => x.id === id) : undefined));
  if (id && !existing) {
    return (
      <div className="page">
        <PageHeader title="Edit schedule" onBack={goBack} />
        <EmptyState icon={<CalendarClock size={28} aria-hidden="true" />} title="Schedule not found" message="It may have been deleted." />
      </div>
    );
  }
  return <ScheduleForm key={existing?.id ?? 'new'} kind={existing?.kind ?? newKind ?? 'expense'} existing={existing ?? null} navigate={navigate} goBack={goBack} />;
}

function ScheduleForm({ kind, existing, navigate, goBack }: Pick<PageProps, 'navigate' | 'goBack'> & { kind: 'income' | 'expense'; existing: RecurringSchedule | null }) {
  const accounts = useFinance((s) => s.accounts);
  const categories = useFinance((s) => s.categories);
  const goals = useGoals();
  const cardOrder = useUiPreferences((p) => p.accountOrder);
  const eligible = inPaymentOrder(accounts.filter((a) => (a.archivedAt === null || a.id === existing?.accountId) && (kind === 'expense' || a.kind !== 'credit_card')), cardOrder);
  const kindCategories = categories.filter((c) => c.kind === kind && (c.archivedAt === null || c.id === existing?.categoryId));
  const [name, setName] = useState(existing?.name ?? '');
  const [accountId, setAccountId] = useState(existing?.accountId ?? eligible.find((a) => a.kind === 'bank')?.id ?? eligible[0]?.id ?? '');
  const account = accounts.find((a) => a.id === accountId);
  const [amount, setAmount] = useState(existing ? toDecimalString(existing.amountMinor, existing.currency) : '');
  const [categoryId, setCategoryId] = useState(existing?.categoryId ?? '');
  const [subcategoryId, setSubcategoryId] = useState(existing?.subcategoryId ?? null);
  const withSubcategories = useSubcategoriesOn();
  const subcategories = useSubcategories(categoryId || null);
  const [description, setDescription] = useState(existing?.description ?? '');
  const [frequency, setFrequency] = useState<Frequency>(existing?.frequency ?? 'monthly');
  const [startOn, setStartOn] = useState(existing?.startOn ?? todayKey());
  const [endOn, setEndOn] = useState(existing?.endOn ?? '');
  const [goalId, setGoalId] = useState(existing?.goalId ?? '');
  const [errors, setErrors] = useState<Record<string, string>>({});
  useClearOnChange({ name, accountId, amount, categoryId, subcategoryId, startOn, endOn }, (field) => setErrors((all) => (all[field] ? Object.fromEntries(Object.entries(all).filter(([key]) => key !== field)) : all)));
  const [saving, setSaving] = useState(false);
  const ids = useRef({ schedule: existing?.id ?? newId(), op: newId(), key: '' });
  const fid = useId();
  const f = (n: string) => `${fid}-${n}`;
  const goalChoices = goals.filter((g) => account && g.currency === account.currency && (!g.follows || g.id === existing?.goalId));

  const preview = useMemo(() => {
    if (!isValidDateKey(startOn)) return [];
    const day = Number(startOn.slice(8, 10));
    const today = todayKey();
    const from = startOn > today ? startOn : today;
    return upcomingRuns({ startOn, frequency, anchorDay: day, nextRunOn: from, endOn: endOn && isValidDateKey(endOn) ? endOn : null, status: 'active' }, 3);
  }, [startOn, frequency, endOn]);

  const submit = async () => {
    if (saving) return;
    const next: Record<string, string> = {};
    if (!name.trim()) next.name = 'Give the schedule a name.';
    if (!account) next.accountId = 'Choose an account.';
    const parsed = parseAmount(amount, account?.currency ?? 'INR');
    if (!parsed.ok) next.amount = parsed.error;
    if (!categoryId) next.categoryId = 'Choose a category.';
    if (subcategories.length > 0 && !subcategories.some((each) => each.id === subcategoryId)) next.subcategoryId = 'Choose a subcategory.';
    if (!isValidDateKey(startOn)) next.startOn = 'Choose a start date.';
    if (endOn && (!isValidDateKey(endOn) || endOn < startOn)) next.endOn = 'The end date must be on or after the start date.';
    setErrors(refuse(next));
    if (Object.keys(next).length > 0 || !parsed.ok || !account) return;
    const input = {
      id: ids.current.schedule,
      name: name.trim(),
      kind,
      amountMinor: parsed.amountMinor,
      accountId: account.id,
      categoryId,
      // Said only when it changes, so it keeps the one it has while they are switched off.
      ...(withSubcategories && subcategoryId !== (existing?.categoryId === categoryId ? existing.subcategoryId : null) ? { subcategoryId } : {}),
      description: description.trim(),
      paymentMethod: METHOD_FOR[account.kind],
      goalId: kind === 'income' && goalId ? goalId : null,
      frequency,
      startOn,
      endOn: endOn || null,
      timeZone: existing?.timeZone ?? deviceTimeZone(),
    };
    const key = JSON.stringify(input);
    if (ids.current.key !== key) ids.current = { ...ids.current, op: newId(), key };
    setSaving(true);
    try {
      await saveSchedule(input, ids.current.op);
      showToast(existing ? 'Schedule updated' : `${input.name} scheduled`);
      if (existing) goBack();
      else navigate({ name: 'schedule', id: input.id }, { replace: true });
    } catch (cause) {
      setErrors(refuse({ form: errorMessage(cause) }));
    } finally {
      setSaving(false);
    }
  };

  const title = existing ? 'Edit schedule' : kind === 'income' ? 'New recurring income' : 'New automatic payment';
  return (
    <div className="page">
      <PageHeader title={title} onBack={goBack} />
      <form
        id={f('form')}
        className="card form"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
        noValidate
      >
        <div className="field">
          <label htmlFor={f('name')} className="field__label">
            Name<Req />
          </label>
          <input id={f('name')} className="field__input" maxLength={80} placeholder={kind === 'income' ? 'e.g. Salary' : 'e.g. Rent'} value={name} onChange={(e) => setName(e.target.value)} data-testid="schedule-name" />
          {errors.name && <span className="field__error">{errors.name}</span>}
        </div>
        <div className="field">
          <span className="field__label" id={f('account')}>
            {kind === 'income' ? 'Paid into' : 'Paid from'}<Req />
          </span>
          {eligible.length === 0 ? (
            <EmptyNote row icon={WalletCards} text="No account for this yet. Add one first." />
          ) : (
            <AccountCarousel accounts={eligible} selectedId={accountId || null} onSelect={(next) => (setAccountId(next), setGoalId(''))} labelledBy={f('account')} testId="schedule-account" />
          )}
          {errors.accountId && <span className="field__error">{errors.accountId}</span>}
          {kind === 'expense' && <span className="field__hint">Skipped if the balance is too low.</span>}
        </div>
        <div className="field-pair">
          <div className="field">
            <label htmlFor={f('amount')} className="field__label">
              Amount{account ? ` (${account.currency})` : ''}<Req />
            </label>
            <AmountInput id={f('amount')} className="field__input" value={amount} onValue={(text) => setAmount(text)} data-testid="schedule-amount" />
            {errors.amount && <span className="field__error">{errors.amount}</span>}
          </div>
          <div className="field">
            <label htmlFor={f('category')} className="field__label">
              Category<Req />
            </label>
            <CategoryField id={f('category')} kind={kind} value={categoryId || null} categories={kindCategories} existing={categories} invalid={Boolean(errors.categoryId)} onChange={(next) => (next !== categoryId && setSubcategoryId(null), setCategoryId(next))} testId="schedule-category" />
            {errors.categoryId && <span className="field__error">{errors.categoryId}</span>}
          </div>
        </div>
        <SubcategoryField categoryId={categoryId || null} value={subcategoryId} error={errors.subcategoryId} onChange={setSubcategoryId} />
        <div className="field">
          <span className="field__label">Repeats</span>
          <Segmented label="Frequency" testPrefix="frequency-" value={frequency} onChange={setFrequency} options={FREQUENCIES.map((value) => ({ value, label: FREQUENCY_LABEL[value] }))} />
        </div>
        <div className="field-pair">
          <div className="field">
            <label htmlFor={f('start')} className="field__label">
              Starts<Req />
            </label>
            <DateField id={f('start')} value={startOn} onChange={setStartOn} testId="schedule-start" />
            {errors.startOn && <span className="field__error">{errors.startOn}</span>}
          </div>
          <div className="field">
            <label htmlFor={f('end')} className="field__label">
              Ends
            </label>
            <DateField id={f('end')} optional min={startOn} value={endOn} onChange={setEndOn} testId="schedule-end" />
            {errors.endOn && <span className="field__error">{errors.endOn}</span>}
          </div>
        </div>
        {preview.length > 0 && (
          <p className="field__hint" data-testid="schedule-preview">
            Next runs: {preview.map((d) => formatDay(d, todayKey())).join(', ')}
          </p>
        )}
        <div className="field">
          <label htmlFor={f('desc')} className="field__label">
            Description
          </label>
          <input id={f('desc')} className="field__input" maxLength={200} value={description} onChange={(e) => setDescription(e.target.value)} />
        </div>
        {kind === 'income' && goalChoices.length > 0 && (
          <div className="field">
            <label htmlFor={f('goal')} className="field__label">
              Also count toward a goal
            </label>
            <Select id={f('goal')} value={goalId} options={[{ value: '', label: 'No goal' }, ...goalChoices.map((g) => ({ value: g.id, label: g.name }))]} onChange={setGoalId} />
          </div>
        )}
        {account && amountPreview(amount, account.currency)}
        {errors.form && (
          <p className="inline-alert" role="alert">
            {errors.form}
          </p>
        )}
      </form>
      <FormFooter>
        <button type="button" className="button button--ghost" onClick={goBack}>
          Cancel
        </button>
        <button type="submit" form={f('form')} className="button button--primary" disabled={saving} data-testid="schedule-save">
          {saving ? 'Saving…' : 'Save'}
        </button>
      </FormFooter>
    </div>
  );
}

function amountPreview(text: string, currency: string) {
  const parsed = parseAmount(text, currency);
  return parsed.ok ? <p className="field__hint">{formatMoney(parsed.amountMinor, currency)} each time</p> : null;
}
