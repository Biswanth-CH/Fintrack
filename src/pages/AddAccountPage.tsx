import { useId, useRef, useState } from 'react';
import { Check, Plus, Trash2 } from 'lucide-react';
import { describeRule, parseBudgetDraft } from '../components/finance/BudgetModal';
import { Segmented } from '../components/motion/PillBar';
import { CategoryBadge } from '../components/finance/icons';
import { isValidDateKey, onlyHasCash, todayKey } from '../domain/ledger';
import { useBudgets } from '../hooks/useBudgets';
import type { PlanBudget, PlanGoal } from '../services/cloud/accountService';
import { saveAccountStyle } from '../components/finance/AccountModals';
import { CardLook } from '../components/finance/CardLook';
import { AccountIcon } from '../components/finance/icons';
import { DateField } from '../components/ui/DateField';
import { FormFooter } from '../components/FormFooter';
import { PageHeader } from '../components/finance/PageHeader';
import { NO_ACCOUNT_STYLE } from '../domain/uiPreferences';
import { newId } from '../lib/ids';
import { errorMessage } from '../services/cloud/cloudErrors';
import { createAccountWithPlan, useFinance } from '../store/financeStore';
import { showToast } from '../store/toastStore';
import { CURRENCIES, DEFAULT_CURRENCY } from '../utils/currencies';
import { formatMoney, parseAmount, toDecimalString } from '../utils/money';
import type { PageProps } from './pageProps';
import { refuse } from '../utils/shake';
import { AmountInput } from '../components/ui/AmountInput';
import { Req } from '../components/ui/Req';
import { useClearOnChange } from '../hooks/useClearOnChange';

type NewKind = 'bank' | 'wallet' | 'cash';
const KINDS: { value: NewKind; label: string }[] = [
  { value: 'bank', label: 'Bank' },
  { value: 'wallet', label: 'Wallet' },
  { value: 'cash', label: 'Cash' },
];

type Step = 1 | 2 | 3 | 4;
const STEP_NAMES = ['Currency', 'Details', 'Budgets', 'Goals'] as const;

interface BudgetRow {
  mode: 'fixed' | 'percent';
  text: string;
}

interface GoalRow {
  key: string;
  name: string;
  target: string;
  dueOn: string;
  saved: string;
}

const emptyGoal = (): GoalRow => ({ key: newId(), name: '', target: '', dueOn: '', saved: '' });

/**
 * Add Account wizard: 1 currency → 2 details → 3 monthly budgets (optional) → 4 savings goals
 * (optional). Everything is validated first, then saved in ONE server call, so a failure never
 * leaves a half-created account.
 */
export function AddAccountPage({ navigate, goBack }: PageProps) {
  const isFirst = useFinance((s) => onlyHasCash(s.accounts));
  const [first] = useState(isFirst);
  const baseCurrency = useFinance((s) => s.profile?.baseCurrency ?? DEFAULT_CURRENCY);
  const accounts = useFinance((s) => s.accounts);
  const { lines, incomeIn } = useBudgets();
  const existingNames = accounts.filter((a) => a.archivedAt === null).map((a) => a.name.trim().toLowerCase());
  const [step, setStep] = useState<Step>(1);
  const [currency, setCurrency] = useState(baseCurrency);
  const [name, setName] = useState('');
  const [kind, setKind] = useState<NewKind>('bank');
  const [look, setLook] = useState(NO_ACCOUNT_STYLE);
  const [opening, setOpening] = useState('');
  const [budgetRows, setBudgetRows] = useState<Record<string, BudgetRow>>({});
  const [goals, setGoals] = useState<GoalRow[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  useClearOnChange({ name, opening, ...Object.fromEntries(Object.entries(budgetRows).map(([id, row]) => [`budget:${id}`, row.text])), ...Object.fromEntries(goals.flatMap((goal) => [[`goal:${goal.key}:name`, goal.name], [`goal:${goal.key}:target`, goal.target], [`goal:${goal.key}:saved`, goal.saved], [`goal:${goal.key}:due`, goal.dueOn]])) }, (field) => setErrors((all) => (all[field] ? Object.fromEntries(Object.entries(all).filter(([key]) => key !== field)) : all)));
  const [saving, setSaving] = useState(false);
  // Same ids across retries, so a repeated tap or a retry after a timeout creates one account.
  const ids = useRef({ account: newId(), operation: newId(), key: '' });
  const budgetIds = useRef(new Map<string, string>());
  const nameId = useId();
  const openingId = useId();
  const formId = useId();
  const budgetLinesActive = lines.filter((line) => line.category.archivedAt === null && !line.members);
  const monthIncome = incomeIn(baseCurrency);

  const rowFor = (categoryId: string): BudgetRow => {
    const current = budgetRows[categoryId];
    if (current) return current;
    const budget = lines.find((l) => l.category.id === categoryId)?.budget;
    if (!budget) return { mode: 'fixed', text: '' };
    return budget.rule.mode === 'fixed' ? { mode: 'fixed', text: toDecimalString(budget.rule.amountMinor, budget.currency) } : { mode: 'percent', text: String(budget.rule.basisPoints / 100) };
  };

  const checkDetails = (): { ok: true; trimmed: string; openingMinor: number } | { ok: false } => {
    const next: Record<string, string> = {};
    const trimmed = name.trim();
    if (!trimmed) next.name = 'Give the account a name.';
    else if (trimmed.length > 60) next.name = 'Keep the name under 60 characters.';
    else if (existingNames.includes(trimmed.toLowerCase())) next.name = 'You already have an account with this name.';
    const amount = opening.trim() === '' ? ({ ok: true, amountMinor: 0 } as const) : parseAmount(opening, currency, { allowZero: true });
    if (!amount.ok) next.opening = amount.error;
    setErrors(refuse(next));
    return Object.keys(next).length === 0 && amount.ok ? { ok: true, trimmed, openingMinor: amount.amountMinor } : { ok: false };
  };

  /** Only budgets the person typed or changed are sent (budgets cover all accounts, in the base currency). */
  const checkBudgets = (): PlanBudget[] | null => {
    const next: Record<string, string> = {};
    const result: PlanBudget[] = [];
    for (const [categoryId, row] of Object.entries(budgetRows)) {
      if (!row.text.trim()) continue;
      const line = lines.find((l) => l.category.id === categoryId);
      const budgetCurrency = line?.budget?.currency ?? baseCurrency;
      const parsed = parseBudgetDraft(row.mode, row.text, budgetCurrency);
      if (!parsed.ok) {
        next[`budget:${categoryId}`] = parsed.error;
        continue;
      }
      if (line?.budget && JSON.stringify(line.budget.rule) === JSON.stringify(parsed.rule)) continue;
      if (!budgetIds.current.has(categoryId)) budgetIds.current.set(categoryId, newId());
      result.push({ id: budgetIds.current.get(categoryId) ?? newId(), categoryId, currency: budgetCurrency, rule: parsed.rule });
    }
    setErrors(refuse(next));
    return Object.keys(next).length === 0 ? result : null;
  };

  const checkGoals = (): PlanGoal[] | null => {
    const next: Record<string, string> = {};
    const result: PlanGoal[] = [];
    for (const goal of goals) {
      if (!goal.name.trim() && !goal.target.trim()) continue;
      if (!goal.name.trim()) next[`goal:${goal.key}:name`] = 'Give the goal a name.';
      const target = parseAmount(goal.target, currency);
      if (!target.ok) next[`goal:${goal.key}:target`] = target.error;
      const saved = goal.saved.trim() ? parseAmount(goal.saved, currency, { allowZero: true }) : ({ ok: true, amountMinor: 0 } as const);
      if (!saved.ok) next[`goal:${goal.key}:saved`] = saved.error;
      if (goal.dueOn && !isValidDateKey(goal.dueOn)) next[`goal:${goal.key}:due`] = 'Choose a valid date.';
      if (target.ok && saved.ok && goal.name.trim()) result.push({ id: goal.key, name: goal.name.trim(), targetMinor: target.amountMinor, dueOn: goal.dueOn || null, startingMinor: saved.amountMinor });
    }
    setErrors(refuse(next));
    return Object.keys(next).length === 0 ? result : null;
  };

  const submit = async () => {
    if (saving) return;
    const details = checkDetails();
    if (!details.ok) return setStep(2);
    const budgets = checkBudgets();
    if (!budgets) return setStep(3);
    const planGoals = checkGoals();
    if (!planGoals) return setStep(4);
    const key = JSON.stringify([details.trimmed, kind, currency, details.openingMinor, budgets, planGoals]);
    if (ids.current.key && ids.current.key !== key) ids.current = { account: newId(), operation: newId(), key };
    ids.current.key = key;
    setSaving(true);
    try {
      await createAccountWithPlan({ id: ids.current.account, name: details.trimmed, kind, currency, openingBalanceMinor: details.openingMinor }, budgets, planGoals, ids.current.operation);
      saveAccountStyle(ids.current.account, look);
      showToast(`${details.trimmed} added`);
      // The first one: Home shows what changed. Later ones open.
      navigate(first ? { name: 'home' } : { name: 'account', id: ids.current.account }, { replace: true });
    } catch (error) {
      setErrors(refuse({ form: errorMessage(error) }));
    } finally {
      setSaving(false);
    }
  };

  const openingPreview = parseAmount(opening, currency, { allowZero: true });
  const next = () => {
    if (step === 2 && !checkDetails().ok) return;
    if (step === 3 && !checkBudgets()) return;
    setErrors({});
    setStep((s) => (s < 4 ? ((s + 1) as Step) : s));
  };

  return (
    <div className="page">
      <PageHeader title="Add account" onBack={step === 1 ? goBack : () => setStep((s) => (s - 1) as Step)} backLabel={step === 1 ? 'Back' : (STEP_NAMES[step - 2] ?? 'Back')} />
      <ol className="steps" aria-label="Steps">
        {STEP_NAMES.map((label, index) => (
          <li key={label} className={step === index + 1 ? 'is-current' : step > index + 1 ? 'is-done' : ''} aria-current={step === index + 1 ? 'step' : undefined}>
            {label}
            {index >= 2 && <span className="steps__optional"> (optional)</span>}
          </li>
        ))}
      </ol>

      {step === 1 && (
        <>
          <section className="card list" role="radiogroup" aria-label="Account currency">
            {CURRENCIES.map((info) => (
              <button
                key={info.code}
                type="button"
                role="radio"
                aria-checked={currency === info.code}
                className={`choice-row${currency === info.code ? ' is-selected' : ''}`}
                onClick={() => setCurrency(info.code)}
                data-testid={`currency-${info.code}`}
              >
                <span className="choice-row__code">{info.code}</span>
                <span className="choice-row__label">{info.name}</span>
                {currency === info.code && <Check size={18} aria-hidden="true" />}
              </button>
            ))}
          </section>
          <FormFooter>
            <button type="button" className="button button--ghost" onClick={goBack}>
              Cancel
            </button>
            <button type="button" className="button button--primary" onClick={() => setStep(2)} data-testid="account-next">
              Continue
            </button>
          </FormFooter>
        </>
      )}

      {step === 2 && (
        <form
          id={formId}
          className="card form"
          onSubmit={(event) => {
            event.preventDefault();
            next();
          }}
          noValidate
        >
          <CardLook account={{ id: ids.current.account, kind, name: name.trim() || 'New account', currency }} look={look} onChange={setLook} label="Balance" value={openingPreview.ok ? formatMoney(openingPreview.amountMinor, currency) : formatMoney(0, currency)} />
          <div className="field">
            <span className="field__label">Type</span>
            <Segmented
              label="Account type"
              testPrefix="kind-"
              value={kind}
              onChange={setKind}
              options={KINDS.map((option) => ({
                value: option.value,
                label: (
                  <>
                    <AccountIcon kind={option.value} size={16} /> {option.label}
                  </>
                ),
              }))}
            />
          </div>
          <div className="field">
            <label htmlFor={nameId} className="field__label">
              Account name<Req />
            </label>
            <input id={nameId} className="field__input" maxLength={60} placeholder={kind === 'bank' ? 'e.g. HDFC Savings' : kind === 'wallet' ? 'e.g. Paytm' : 'e.g. Travel cash'} value={name} onChange={(e) => setName(e.target.value)} aria-invalid={Boolean(errors.name)} data-testid="account-name" />
            {errors.name && <span className="field__error">{errors.name}</span>}
          </div>
          <div className="field">
            <label htmlFor={openingId} className="field__label">
              Opening balance ({currency})
            </label>
            <AmountInput id={openingId} className="field__input" placeholder={formatMoney(0, currency)} value={opening} onValue={(text) => setOpening(text)} aria-invalid={Boolean(errors.opening)} data-testid="account-opening" />
            {errors.opening && <span className="field__error">{errors.opening}</span>}
          </div>
          <FormFooter>
            <button type="button" className="button button--ghost" onClick={goBack}>
              Cancel
            </button>
            <button type="submit" form={formId} className="button button--primary" data-testid="account-continue">
              Continue
            </button>
          </FormFooter>
        </form>
      )}

      {step === 3 && (
        <>
          <section className="card">
            <h2 className="card__title">Monthly budgets</h2>
            <p className="card__text">
              Optional. Income this month: {formatMoney(monthIncome, baseCurrency)}
            </p>
            <div className="list">
              {budgetLinesActive.map((line) => {
                const row = rowFor(line.category.id);
                const preview = row.text.trim() ? parseBudgetDraft(row.mode, row.text, line.currency) : null;
                const error = errors[`budget:${line.category.id}`];
                return (
                  <div key={line.category.id} className="plan-row" data-testid="plan-budget">
                    <span className="plan-row__label">
                      <CategoryBadge icon={line.category.icon} size={16} /> {line.category.name}
                    </span>
                    <div className="plan-row__inputs">
                      <AmountInput
                        className="field__input"
                        aria-label={`${line.category.name} budget`}
                        placeholder={row.mode === 'fixed' ? 'Amount' : 'Percent'}
                        value={row.text}
                        onValue={(text) => setBudgetRows((all) => ({ ...all, [line.category.id]: { ...row, text } }))}
                      />
                      <Segmented
                        className="segmented--compact"
                        label={`${line.category.name} budget type`}
                        value={row.mode}
                        onChange={(mode) => setBudgetRows((all) => ({ ...all, [line.category.id]: { ...row, mode } }))}
                        options={[{ value: 'fixed', label: line.currency }, { value: 'percent', label: '%' }]}
                      />
                    </div>
                    {error ? <span className="field__error">{error}</span> : preview?.ok && <span className="field__hint">{describeRule(preview.rule, line.currency, incomeIn(line.currency))}</span>}
                  </div>
                );
              })}
            </div>
          </section>
          <FormFooter>
            <button type="button" className="button button--ghost" onClick={goBack}>
              Cancel
            </button>
            <button
              type="button"
              className="button button--ghost"
              onClick={() => {
                setBudgetRows({});
                setErrors({});
                setStep(4);
              }}
              data-testid="skip-budgets"
            >
              Skip
            </button>
            <button type="button" className="button button--primary" onClick={next} data-testid="budgets-continue">
              Continue
            </button>
          </FormFooter>
        </>
      )}

      {step === 4 && (
        <>
          <section className="card">
            <h2 className="card__title">Savings goals</h2>
            <p className="card__text">Optional. Saved in {name.trim() || 'this account'} ({currency})</p>
            {goals.map((goal, index) => {
              const err = (field: string) => errors[`goal:${goal.key}:${field}`];
              const update = (patch: Partial<GoalRow>) => setGoals((all) => all.map((g) => (g.key === goal.key ? { ...g, ...patch } : g)));
              return (
                <fieldset key={goal.key} className="plan-goal" data-testid="plan-goal">
                  <legend className="field__label">Goal {index + 1}</legend>
                  <input className="field__input" aria-label="Goal name" placeholder="Goal name" maxLength={60} value={goal.name} onChange={(e) => update({ name: e.target.value })} />
                  {err('name') && <span className="field__error">{err('name')}</span>}
                  <div className="field-pair">
                    <AmountInput className="field__input" aria-label="Target amount" placeholder={`Target (${currency})`} value={goal.target} onValue={(text) => update({ target: text })} />
                    <AmountInput className="field__input" aria-label="Already saved" placeholder="Already saved" value={goal.saved} onValue={(text) => update({ saved: text })} />
                  </div>
                  {(err('target') || err('saved')) && <span className="field__error">{err('target') ?? err('saved')}</span>}
                  <label className="field__label" htmlFor={`${goal.key}-due`}>
                    Due date
                  </label>
                  <DateField id={`${goal.key}-due`} optional min={todayKey()} value={goal.dueOn} onChange={(dueOn) => update({ dueOn })} />
                  <button type="button" className="link-button" onClick={() => setGoals((all) => all.filter((g) => g.key !== goal.key))}>
                    <Trash2 size={16} aria-hidden="true" /> Remove
                  </button>
                </fieldset>
              );
            })}
            <button type="button" className="link-button" onClick={() => setGoals((all) => [...all, emptyGoal()])} data-testid="add-plan-goal">
              <Plus size={16} aria-hidden="true" /> Add goal
            </button>
          </section>
          {errors.form && (
            <p className="inline-alert" role="alert">
              {errors.form}
            </p>
          )}
          <FormFooter>
            <button type="button" className="button button--ghost" onClick={goBack}>
              Cancel
            </button>
            <button type="button" className="button button--primary" onClick={() => void submit()} disabled={saving} data-testid="account-save">
              {saving ? 'Saving…' : 'Save account'}
            </button>
          </FormFooter>
        </>
      )}
    </div>
  );
}
