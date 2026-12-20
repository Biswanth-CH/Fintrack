import { useId, useRef, useState } from 'react';
import { CurrencySelect } from '../components/finance/CurrencySelect';
import { PageHeader } from '../components/finance/PageHeader';
import { newId } from '../lib/ids';
import { errorMessage } from '../services/cloud/cloudErrors';
import { createCard, useFinance } from '../store/financeStore';
import { showToast } from '../store/toastStore';
import { parseAmount } from '../utils/money';
import type { PageProps } from './pageProps';

export function parseDay(text: string): { ok: true; day: number | null } | { ok: false; error: string } {
  if (!text.trim()) return { ok: true, day: null };
  const day = Number(text);
  return Number.isInteger(day) && day >= 1 && day <= 31 ? { ok: true, day } : { ok: false, error: 'Enter a day from 1 to 31.' };
}

/** Add credit card: name, currency, limit, current outstanding, statement and due days, notes. */
export function AddCardPage({ navigate, goBack }: PageProps) {
  const base = useFinance((s) => s.profile?.baseCurrency ?? 'INR');
  const accounts = useFinance((s) => s.accounts);
  const [name, setName] = useState('');
  const [currency, setCurrency] = useState(base);
  const [limit, setLimit] = useState('');
  const [outstanding, setOutstanding] = useState('');
  const [statementDay, setStatementDay] = useState('');
  const [dueDay, setDueDay] = useState('');
  const [notes, setNotes] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const ids = useRef({ card: newId(), op: newId(), key: '' });
  const fid = useId();
  const id = (n: string) => `${fid}-${n}`;

  const submit = async () => {
    if (saving) return;
    const next: Record<string, string> = {};
    const trimmed = name.trim();
    if (!trimmed) next.name = 'Enter a card name.';
    else if (accounts.some((a) => a.archivedAt === null && a.name.trim().toLowerCase() === trimmed.toLowerCase())) next.name = 'You already have an account with this name.';
    const parsedLimit = parseAmount(limit, currency);
    if (!parsedLimit.ok) next.limit = parsedLimit.error;
    const parsedOwed = outstanding.trim() ? parseAmount(outstanding, currency, { allowZero: true }) : ({ ok: true, amountMinor: 0 } as const);
    if (!parsedOwed.ok) next.outstanding = parsedOwed.error;
    const statement = parseDay(statementDay);
    if (!statement.ok) next.statementDay = statement.error;
    const due = parseDay(dueDay);
    if (!due.ok) next.dueDay = due.error;
    setErrors(next);
    if (Object.keys(next).length > 0 || !parsedLimit.ok || !parsedOwed.ok || !statement.ok || !due.ok) return;
    const input = { id: ids.current.card, name: trimmed, currency, creditLimitMinor: parsedLimit.amountMinor, outstandingMinor: parsedOwed.amountMinor, statementDay: statement.day, dueDay: due.day, notes };
    const key = JSON.stringify(input);
    if (ids.current.key && ids.current.key !== key) ids.current = { card: newId(), op: newId(), key };
    ids.current.key = key;
    setSaving(true);
    try {
      await createCard({ ...input, id: ids.current.card }, ids.current.op);
      showToast(`${trimmed} added`);
      navigate({ name: 'card', id: ids.current.card }, { replace: true });
    } catch (cause) {
      setErrors({ form: errorMessage(cause) });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="page">
      <PageHeader title="Add credit card" onBack={goBack} />
      <form
        className="card form"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
        noValidate
      >
        <div className="field">
          <label htmlFor={id('name')} className="field__label">
            Card name
          </label>
          <input id={id('name')} className="field__input" maxLength={60} placeholder="e.g. HDFC Regalia" value={name} onChange={(e) => setName(e.target.value)} data-testid="card-name" />
          {errors.name && <span className="field__error">{errors.name}</span>}
        </div>
        <div className="field">
          <label htmlFor={id('currency')} className="field__label">
            Currency
          </label>
          <CurrencySelect id={id('currency')} value={currency} onChange={setCurrency} />
        </div>
        <div className="field-pair">
          <div className="field">
            <label htmlFor={id('limit')} className="field__label">
              Credit limit
            </label>
            <input id={id('limit')} className="field__input" inputMode="decimal" value={limit} onChange={(e) => setLimit(e.target.value)} data-testid="card-limit" />
            {errors.limit && <span className="field__error">{errors.limit}</span>}
          </div>
          <div className="field">
            <label htmlFor={id('owed')} className="field__label">
              Outstanding now
            </label>
            <input id={id('owed')} className="field__input" inputMode="decimal" placeholder="0" value={outstanding} onChange={(e) => setOutstanding(e.target.value)} data-testid="card-outstanding" />
            {errors.outstanding && <span className="field__error">{errors.outstanding}</span>}
          </div>
        </div>
        <div className="field-pair">
          <div className="field">
            <label htmlFor={id('statement')} className="field__label">
              Statement day (optional)
            </label>
            <input id={id('statement')} className="field__input" inputMode="numeric" placeholder="1–31" value={statementDay} onChange={(e) => setStatementDay(e.target.value)} />
            {errors.statementDay && <span className="field__error">{errors.statementDay}</span>}
          </div>
          <div className="field">
            <label htmlFor={id('due')} className="field__label">
              Payment due day (optional)
            </label>
            <input id={id('due')} className="field__input" inputMode="numeric" placeholder="1–31" value={dueDay} onChange={(e) => setDueDay(e.target.value)} data-testid="card-due" />
            {errors.dueDay && <span className="field__error">{errors.dueDay}</span>}
          </div>
        </div>
        <div className="field">
          <label htmlFor={id('notes')} className="field__label">
            Notes (optional)
          </label>
          <textarea id={id('notes')} className="field__input field__textarea" rows={2} maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </div>
        <span className="field__hint">The outstanding amount is recorded as an opening balance, not as spending.</span>
        {errors.form && (
          <p className="inline-alert" role="alert">
            {errors.form}
          </p>
        )}
        <button type="submit" className="button button--primary button--block" disabled={saving} data-testid="card-save">
          {saving ? 'Adding…' : 'Add credit card'}
        </button>
      </form>
    </div>
  );
}
