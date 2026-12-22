import { useId, useMemo, useRef, useState } from 'react';
import { CalendarClock } from 'lucide-react';
import { EmptyState } from '../components/EmptyState';
import { FormFooter } from '../components/FormFooter';
import { PageHeader } from '../components/finance/PageHeader';
import { isValidDateKey, todayKey } from '../domain/ledger';
import { deviceTimeZone, FREQUENCY_LABEL, upcomingRuns } from '../domain/plans';
import { newId } from '../lib/ids';
import { errorMessage } from '../services/cloud/cloudErrors';
import { saveSchedule, useFinance } from '../store/financeStore';
import { showToast } from '../store/toastStore';
import type { AccountKind, Frequency, PaymentMethod, RecurringSchedule } from '../types/finance';
import { formatMoney, parseAmount, toDecimalString } from '../utils/money';
import { formatDay } from '../components/finance/format';
import type { PageProps } from './pageProps';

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
  const goals = useFinance((s) => s.goals);
  const eligible = accounts.filter((a) => (a.archivedAt === null || a.id === existing?.accountId) && (kind === 'expense' || a.kind !== 'credit_card'));
  const kindCategories = categories.filter((c) => c.kind === kind && (c.archivedAt === null || c.id === existing?.categoryId));
  const [name, setName] = useState(existing?.name ?? '');
  const [accountId, setAccountId] = useState(existing?.accountId ?? eligible.find((a) => a.kind === 'bank')?.id ?? eligible[0]?.id ?? '');
  const account = accounts.find((a) => a.id === accountId);
  const [amount, setAmount] = useState(existing ? toDecimalString(existing.amountMinor, existing.currency) : '');
  const [categoryId, setCategoryId] = useState(existing?.categoryId ?? '');
  const [description, setDescription] = useState(existing?.description ?? '');
  const [frequency, setFrequency] = useState<Frequency>(existing?.frequency ?? 'monthly');
  const [startOn, setStartOn] = useState(existing?.startOn ?? todayKey());
  const [endOn, setEndOn] = useState(existing?.endOn ?? '');
  const [goalId, setGoalId] = useState(existing?.goalId ?? '');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const ids = useRef({ schedule: existing?.id ?? newId(), op: newId(), key: '' });
  const fid = useId();
  const f = (n: string) => `${fid}-${n}`;
  const goalChoices = goals.filter((g) => account && g.currency === account.currency);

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
    if (!isValidDateKey(startOn)) next.startOn = 'Choose a start date.';
    if (endOn && (!isValidDateKey(endOn) || endOn < startOn)) next.endOn = 'The end date must be on or after the start date.';
    setErrors(next);
    if (Object.keys(next).length > 0 || !parsed.ok || !account) return;
    const input = {
      id: ids.current.schedule,
      name: name.trim(),
      kind,
      amountMinor: parsed.amountMinor,
      accountId: account.id,
      categoryId,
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
      setErrors({ form: errorMessage(cause) });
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
            Name
          </label>
          <input id={f('name')} className="field__input" maxLength={80} placeholder={kind === 'income' ? 'e.g. Salary' : 'e.g. Rent'} value={name} onChange={(e) => setName(e.target.value)} data-testid="schedule-name" />
          {errors.name && <span className="field__error">{errors.name}</span>}
        </div>
        <div className="field">
          <label htmlFor={f('account')} className="field__label">
            {kind === 'income' ? 'Paid into' : 'Paid from'}
          </label>
          <select id={f('account')} className="field__input field__select" value={accountId} onChange={(e) => (setAccountId(e.target.value), setGoalId(''))} data-testid="schedule-account">
            {eligible.length === 0 && <option value="">No eligible account</option>}
            {eligible.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} · {a.currency}
              </option>
            ))}
          </select>
          {errors.accountId && <span className="field__error">{errors.accountId}</span>}
          {kind === 'expense' && <span className="field__hint">Each run checks the balance (or the card’s available credit). If it cannot cover the amount, the run is recorded as failed and you get a notification.</span>}
        </div>
        <div className="field">
          <label htmlFor={f('amount')} className="field__label">
            Amount{account ? ` (${account.currency})` : ''}
          </label>
          <input id={f('amount')} className="field__input" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} data-testid="schedule-amount" />
          {errors.amount && <span className="field__error">{errors.amount}</span>}
        </div>
        <div className="field">
          <label htmlFor={f('category')} className="field__label">
            Category
          </label>
          <select id={f('category')} className="field__input field__select" value={categoryId} onChange={(e) => setCategoryId(e.target.value)} data-testid="schedule-category">
            <option value="">Choose a category</option>
            {kindCategories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          {errors.categoryId && <span className="field__error">{errors.categoryId}</span>}
        </div>
        <div className="field">
          <span className="field__label">Repeats</span>
          <div className="segmented" role="radiogroup" aria-label="Frequency">
            {FREQUENCIES.map((value) => (
              <button key={value} type="button" role="radio" aria-checked={frequency === value} className={`segmented__option${frequency === value ? ' is-active' : ''}`} onClick={() => setFrequency(value)} data-testid={`frequency-${value}`}>
                {FREQUENCY_LABEL[value]}
              </button>
            ))}
          </div>
        </div>
        <div className="field-pair">
          <div className="field">
            <label htmlFor={f('start')} className="field__label">
              Starts
            </label>
            <input id={f('start')} type="date" className="field__input" value={startOn} onChange={(e) => setStartOn(e.target.value)} data-testid="schedule-start" />
            {errors.startOn && <span className="field__error">{errors.startOn}</span>}
          </div>
          <div className="field">
            <label htmlFor={f('end')} className="field__label">
              Ends (optional)
            </label>
            <input id={f('end')} type="date" className="field__input" min={startOn} value={endOn} onChange={(e) => setEndOn(e.target.value)} />
            {errors.endOn && <span className="field__error">{errors.endOn}</span>}
          </div>
        </div>
        {preview.length > 0 && (
          <p className="field__hint" data-testid="schedule-preview">
            Next runs: {preview.map((d) => formatDay(d, todayKey())).join(', ')}. Monthly dates past the month’s end use its last day. Past dates are not back-filled.
          </p>
        )}
        <div className="field">
          <label htmlFor={f('desc')} className="field__label">
            Description (optional)
          </label>
          <input id={f('desc')} className="field__input" maxLength={200} value={description} onChange={(e) => setDescription(e.target.value)} />
        </div>
        {kind === 'income' && goalChoices.length > 0 && (
          <div className="field">
            <label htmlFor={f('goal')} className="field__label">
              Also count toward a goal (optional)
            </label>
            <select id={f('goal')} className="field__input field__select" value={goalId} onChange={(e) => setGoalId(e.target.value)}>
              <option value="">No goal</option>
              {goalChoices.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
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
          {saving ? 'Saving…' : existing ? 'Save changes' : 'Create schedule'}
        </button>
      </FormFooter>
    </div>
  );
}

function amountPreview(text: string, currency: string) {
  const parsed = parseAmount(text, currency);
  return parsed.ok ? <p className="field__hint">Each run records {formatMoney(parsed.amountMinor, currency)}. FinTrack records it; it does not move money at your bank.</p> : null;
}
