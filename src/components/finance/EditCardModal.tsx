import { useEffect, useId, useRef, useState } from 'react';
import type { CardView } from '../../hooks/useCards';
import { newId } from '../../lib/ids';
import { errorMessage } from '../../services/cloud/cloudErrors';
import { updateCard } from '../../store/financeStore';
import { showToast } from '../../store/toastStore';
import { useBalanceText } from '../../hooks/useBalanceText';
import { parseAmount, toDecimalString } from '../../utils/money';
import { Modal } from '../Modal';
import { saveAccountStyle } from './AccountModals';
import { useAccountStyle } from './BankCard';
import { CardLook } from './CardLook';
import { refuse } from '../../utils/shake';
import { AmountInput } from '../ui/AmountInput';
import { Req } from '../ui/Req';
import { useClearOnChange } from '../../hooks/useClearOnChange';

/** Reads a day-of-month field: empty means "not set". */
export function parseDay(text: string): { ok: true; day: number | null } | { ok: false; error: string } {
  if (!text.trim()) return { ok: true, day: null };
  const day = Number(text);
  return Number.isInteger(day) && day >= 1 && day <= 31 ? { ok: true, day } : { ok: false, error: 'Enter a day from 1 to 31.' };
}

/** Edit a credit card: how it looks, name, limit, statement and due day, notes. */
export function EditCardModal({ card, isOpen, onClose }: { card: CardView; isOpen: boolean; onClose: () => void }) {
  const { account } = card;
  const c = account.currency;
  const [draft, setDraft] = useState({ name: '', limit: '', statement: '', due: '', notes: '' });
  const [formError, setFormError] = useState<string | null>(null);
  useClearOnChange({ draft }, () => setFormError(null));
  const [busy, setBusy] = useState(false);
  const fid = useId();
  const fieldId = (n: string) => `${fid}-${n}`;
  const savedLook = useAccountStyle(account.id);
  const { balance } = useBalanceText();
  const [look, setLook] = useState(savedLook);
  const latest = useRef({ ...card, savedLook });
  latest.current = { ...card, savedLook };
  useEffect(() => {
    if (!isOpen) return;
    const { account: current, details, summary } = latest.current;
    setLook(latest.current.savedLook);
    setDraft({
      name: current.name,
      limit: toDecimalString(summary.limitMinor, current.currency),
      statement: details?.statementDay ? String(details.statementDay) : '',
      due: details?.dueDay ? String(details.dueDay) : '',
      notes: details?.notes ?? '',
    });
    setFormError(null);
  }, [isOpen]);

  const save = async () => {
    const limit = parseAmount(draft.limit, c);
    const statement = parseDay(draft.statement);
    const due = parseDay(draft.due);
    if (!draft.name.trim()) return setFormError(refuse('Enter a card name.'));
    if (!limit.ok) return setFormError(refuse(limit.error));
    if (!statement.ok) return setFormError(refuse(statement.error));
    if (!due.ok) return setFormError(refuse(due.error));
    setBusy(true);
    try {
      const { details, summary } = card;
      const same = draft.name.trim() === account.name && limit.amountMinor === summary.limitMinor && statement.day === (details?.statementDay ?? null) && due.day === (details?.dueDay ?? null) && draft.notes === (details?.notes ?? '');
      if (!same) await updateCard({ id: account.id, name: draft.name, creditLimitMinor: limit.amountMinor, statementDay: statement.day, dueDay: due.day, notes: draft.notes, expectedVersion: account.version }, newId());
      saveAccountStyle(account.id, look);
      onClose();
      showToast('Card updated');
    } catch (cause) {
      setFormError(refuse(errorMessage(cause)));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Edit card" placement="top">
      <form
        className="form"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
        noValidate
      >
        <CardLook account={{ ...account, name: draft.name.trim() || account.name }} look={look} onChange={setLook} label="Available credit" value={balance(card.summary.availableMinor, c)} />
        <div className="field">
          <label htmlFor={fieldId('name')} className="field__label">
            Card name<Req />
          </label>
          <input id={fieldId('name')} className="field__input" maxLength={60} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} data-testid="edit-card-name" />
        </div>
        <div className="field">
          <label htmlFor={fieldId('limit')} className="field__label">
            Credit limit ({c})<Req />
          </label>
          <AmountInput id={fieldId('limit')} className="field__input" value={draft.limit} onValue={(text) => setDraft({ ...draft, limit: text })} data-testid="edit-card-limit" />
        </div>
        <div className="field-pair">
          <div className="field">
            <label htmlFor={fieldId('statement')} className="field__label">
              Statement day
            </label>
            <input id={fieldId('statement')} className="field__input" inputMode="numeric" value={draft.statement} onChange={(e) => setDraft({ ...draft, statement: e.target.value.replace(/\D/g, '') })} />
          </div>
          <div className="field">
            <label htmlFor={fieldId('due')} className="field__label">
              Due day
            </label>
            <input id={fieldId('due')} className="field__input" inputMode="numeric" value={draft.due} onChange={(e) => setDraft({ ...draft, due: e.target.value.replace(/\D/g, '') })} />
          </div>
        </div>
        <div className="field">
          <label htmlFor={fieldId('notes')} className="field__label">
            Notes
          </label>
          <textarea id={fieldId('notes')} className="field__input field__textarea" rows={2} maxLength={500} value={draft.notes} onChange={(e) => setDraft({ ...draft, notes: e.target.value })} />
        </div>
        {formError && (
          <p className="inline-alert" role="alert">
            {formError}
          </p>
        )}
        <div className="modal__actions">
          <button type="button" className="button button--ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="button button--primary" disabled={busy} data-testid="save-card">
            {busy ? 'Saving…' : 'Save'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
