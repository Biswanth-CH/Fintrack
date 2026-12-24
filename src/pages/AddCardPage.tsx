import { useId, useRef, useState } from 'react';
import { FormFooter } from '../components/FormFooter';
import { saveAccountStyle } from '../components/finance/AccountModals';
import { CardLook } from '../components/finance/CardLook';
import { CurrencySelect } from '../components/finance/CurrencySelect';
import { parseDay } from '../components/finance/EditCardModal';
import { PageHeader } from '../components/finance/PageHeader';
import { NO_ACCOUNT_STYLE } from '../domain/uiPreferences';
import { newId } from '../lib/ids';
import { errorMessage } from '../services/cloud/cloudErrors';
import { createCard, useFinance } from '../store/financeStore';
import { showToast } from '../store/toastStore';
import { formatMoney, parseAmount, subtractMinor } from '../utils/money';
import type { PageProps } from './pageProps';
import { refuse } from '../utils/shake';
import { AmountInput } from '../components/ui/AmountInput';
import { Req } from '../components/ui/Req';
import { useClearOnChange } from '../hooks/useClearOnChange';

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
  const [look, setLook] = useState(NO_ACCOUNT_STYLE);
  const [errors, setErrors] = useState<Record<string, string>>({});
  useClearOnChange({ name, limit, outstanding, statementDay, dueDay }, (field) => setErrors((all) => (all[field] ? Object.fromEntries(Object.entries(all).filter(([key]) => key !== field)) : all)));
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
    setErrors(refuse(next));
    if (Object.keys(next).length > 0 || !parsedLimit.ok || !parsedOwed.ok || !statement.ok || !due.ok) return;
    const input = { id: ids.current.card, name: trimmed, currency, creditLimitMinor: parsedLimit.amountMinor, outstandingMinor: parsedOwed.amountMinor, statementDay: statement.day, dueDay: due.day, notes };
    const key = JSON.stringify(input);
    if (ids.current.key && ids.current.key !== key) ids.current = { card: newId(), op: newId(), key };
    ids.current.key = key;
    setSaving(true);
    try {
      await createCard({ ...input, id: ids.current.card }, ids.current.op);
      saveAccountStyle(ids.current.card, look);
      showToast(`${trimmed} added`);
      navigate({ name: 'card', id: ids.current.card }, { replace: true });
    } catch (cause) {
      setErrors(refuse({ form: errorMessage(cause) }));
    } finally {
      setSaving(false);
    }
  };

  const limitPreview = parseAmount(limit, currency);
  const owedPreview = parseAmount(outstanding, currency, { allowZero: true });
  const available = limitPreview.ok ? subtractMinor(limitPreview.amountMinor, owedPreview.ok ? owedPreview.amountMinor : 0) : 0;

  return (
    <div className="page">
      <PageHeader title="Add card" onBack={goBack} />
      <form
        id={id('form')}
        className="card form"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
        noValidate
      >
        <CardLook account={{ id: ids.current.card, kind: 'credit_card', name: name.trim() || 'New card', currency }} look={look} onChange={setLook} label="Available credit" value={formatMoney(available, currency)} />
        <div className="field">
          <label htmlFor={id('name')} className="field__label">
            Card name<Req />
          </label>
          <input id={id('name')} className="field__input" maxLength={60} placeholder="e.g. HDFC Regalia" value={name} onChange={(e) => setName(e.target.value)} data-testid="card-name" />
          {errors.name && <span className="field__error">{errors.name}</span>}
        </div>
        <div className="field">
          <label htmlFor={id('currency')} className="field__label">
            Currency<Req />
          </label>
          <CurrencySelect id={id('currency')} value={currency} onChange={setCurrency} />
        </div>
        <div className="field-pair">
          <div className="field">
            <label htmlFor={id('limit')} className="field__label">
              Credit limit<Req />
            </label>
            <AmountInput id={id('limit')} className="field__input" value={limit} onValue={(text) => setLimit(text)} data-testid="card-limit" />
            {errors.limit && <span className="field__error">{errors.limit}</span>}
          </div>
          <div className="field">
            <label htmlFor={id('owed')} className="field__label">
              Outstanding now
            </label>
            <AmountInput id={id('owed')} className="field__input" placeholder="0" value={outstanding} onValue={(text) => setOutstanding(text)} data-testid="card-outstanding" />
            {errors.outstanding && <span className="field__error">{errors.outstanding}</span>}
          </div>
        </div>
        <div className="field-pair">
          <div className="field">
            <label htmlFor={id('statement')} className="field__label">
              Statement day
            </label>
            <input id={id('statement')} className="field__input" inputMode="numeric" placeholder="1–31" value={statementDay} onChange={(e) => setStatementDay(e.target.value.replace(/\D/g, ''))} />
            {errors.statementDay && <span className="field__error">{errors.statementDay}</span>}
          </div>
          <div className="field">
            <label htmlFor={id('due')} className="field__label">
              Payment due day
            </label>
            <input id={id('due')} className="field__input" inputMode="numeric" placeholder="1–31" value={dueDay} onChange={(e) => setDueDay(e.target.value.replace(/\D/g, ''))} data-testid="card-due" />
            {errors.dueDay && <span className="field__error">{errors.dueDay}</span>}
          </div>
        </div>
        <div className="field">
          <label htmlFor={id('notes')} className="field__label">
            Notes
          </label>
          <textarea id={id('notes')} className="field__input field__textarea" rows={2} maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </div>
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
        <button type="submit" form={id('form')} className="button button--primary" disabled={saving} data-testid="card-save">
          {saving ? 'Adding…' : 'Save'}
        </button>
      </FormFooter>
    </div>
  );
}
