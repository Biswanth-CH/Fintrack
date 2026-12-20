import { useId, useState } from 'react';
import { CreditCard, HandCoins, Pencil, Trash2 } from 'lucide-react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { EmptyState } from '../components/EmptyState';
import { CardPaymentModal } from '../components/finance/CardPaymentModal';
import { cardStatusText } from '../components/finance/CardTile';
import { PageHeader } from '../components/finance/PageHeader';
import { ProgressBar } from '../components/finance/ProgressBar';
import { TransactionRow } from '../components/finance/TransactionRow';
import { Modal } from '../components/Modal';
import { AnimatedNumber } from '../components/ui/AnimatedNumber';
import { SkeletonBlock } from '../components/ui/Skeleton';
import { canRemoveAccount } from '../domain/ledger';
import { formatPercent } from '../domain/plans';
import { useCards } from '../hooks/useCards';
import { useRecentForAccount } from '../hooks/useRecentForAccount';
import { newId } from '../lib/ids';
import { errorMessage } from '../services/cloud/cloudErrors';
import { removeAccount, updateCard, useFinance } from '../store/financeStore';
import { showToast } from '../store/toastStore';
import { formatMoney, parseAmount, toDecimalString } from '../utils/money';
import { parseDay } from './AddCardPage';
import type { PageProps } from './pageProps';

export function CardDetailPage({ id, navigate, goBack }: PageProps & { id: string }) {
  const card = useCards(true).find((c) => c.account.id === id);
  const status = useFinance((s) => s.status);
  const { items, error } = useRecentForAccount(id, 30);
  const [payOpen, setPayOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [removeOpen, setRemoveOpen] = useState(false);
  const [draft, setDraft] = useState({ name: '', limit: '', statement: '', due: '', notes: '' });
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fid = useId();

  if (!card) {
    return (
      <div className="page">
        <PageHeader title="Credit card" onBack={goBack} />
        {status === 'loading' ? <SkeletonBlock height={120} /> : <EmptyState icon={<CreditCard size={28} aria-hidden="true" />} title="Card not found" message="It may have been removed on another device." />}
      </div>
    );
  }
  const { account, details, summary } = card;
  const c = account.currency;
  const archived = account.archivedAt !== null;
  const removal = canRemoveAccount(account);
  const purchases = items?.filter((t) => t.kind === 'expense') ?? null;
  const payments = items?.filter((t) => t.kind === 'card_payment') ?? null;
  const others = items?.filter((t) => t.kind !== 'expense' && t.kind !== 'card_payment') ?? null;

  const saveEdit = async () => {
    const limit = parseAmount(draft.limit, c);
    const statement = parseDay(draft.statement);
    const due = parseDay(draft.due);
    if (!draft.name.trim()) return setFormError('Enter a card name.');
    if (!limit.ok) return setFormError(limit.error);
    if (!statement.ok) return setFormError(statement.error);
    if (!due.ok) return setFormError(due.error);
    setBusy(true);
    try {
      await updateCard({ id, name: draft.name, creditLimitMinor: limit.amountMinor, statementDay: statement.day, dueDay: due.day, notes: draft.notes, expectedVersion: account.version }, newId());
      setEditOpen(false);
      showToast('Card updated');
    } catch (cause) {
      setFormError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  };

  const fieldId = (n: string) => `${fid}-${n}`;
  const section = (title: string, list: typeof items, empty: string) => (
    <section className="card">
      <h2 className="card__title">{title}</h2>
      {error && <p className="inline-alert">{error}</p>}
      {!list && !error && <SkeletonBlock height={56} />}
      {list && list.length === 0 && <p className="card__text">{empty}</p>}
      <div className="list">
        {list?.map((item) => (
          <TransactionRow key={item.id} item={item} onOpen={() => navigate({ name: 'transaction', id: item.id })} />
        ))}
      </div>
    </section>
  );

  return (
    <div className="page">
      <PageHeader title={account.name} onBack={goBack} />
      <section className="card account-hero">
        <span className="account-row__icon account-row__icon--credit_card">
          <CreditCard size={22} aria-hidden="true" />
        </span>
        <p className="account-hero__meta">
          Credit card · {c} · <span className={`status-pill status-pill--${summary.status}`}>{cardStatusText(summary.status, summary.nextDueOn)}</span>
          {archived && ' · Removed'}
        </p>
        <span className="metric__label">Outstanding</span>
        <AnimatedNumber className="account-hero__balance" value={formatMoney(summary.outstandingMinor, c)} data-testid="card-outstanding-value" />
        <p className="account-hero__meta">
          Available {formatMoney(summary.availableMinor, c)} of {formatMoney(summary.limitMinor, c)} · {formatPercent(summary.utilizationBasisPoints)} used
        </p>
        <ProgressBar basisPoints={summary.utilizationBasisPoints} tone={summary.status === 'over_limit' ? 'over' : summary.utilizationBasisPoints >= 8000 ? 'near' : 'ok'} label="Limit used" />
        <p className="account-hero__meta">
          {details?.statementDay ? `Statement on day ${details.statementDay}` : 'No statement day'} · {details?.dueDay ? `payment due on day ${details.dueDay}` : 'no due day'}
        </p>
        {details?.notes && <p className="card__text">{details.notes}</p>}
        {!archived && (
          <div className="action-row">
            <button type="button" className="button button--primary button--small" onClick={() => setPayOpen(true)} disabled={summary.outstandingMinor <= 0} data-testid="pay-card">
              <HandCoins size={16} aria-hidden="true" /> Record payment
            </button>
            <button
              type="button"
              className="button button--ghost button--small"
              onClick={() => {
                setDraft({ name: account.name, limit: toDecimalString(summary.limitMinor, c), statement: details?.statementDay ? String(details.statementDay) : '', due: details?.dueDay ? String(details.dueDay) : '', notes: details?.notes ?? '' });
                setFormError(null);
                setEditOpen(true);
              }}
              data-testid="edit-card"
            >
              <Pencil size={16} aria-hidden="true" /> Edit
            </button>
          </div>
        )}
      </section>

      {section('Purchases', purchases, 'No purchases yet.')}
      {section('Payments', payments, 'No payments yet.')}
      {others && others.length > 0 && section('Other activity', others, '')}

      {!archived && (
        <section className="card settings-list">
          <button type="button" className="settings-row settings-row--danger" onClick={() => (removal.allowed ? setRemoveOpen(true) : showToast(summary.outstandingMinor > 0 ? 'Pay off the card before removing it.' : removal.reason, 'info'))} aria-disabled={!removal.allowed} data-testid="remove-card">
            <Trash2 size={18} aria-hidden="true" />
            <span className="settings-row__label">
              Remove card
              {!removal.allowed && <span className="settings-row__hint">{summary.outstandingMinor > 0 ? 'Pay off the card before removing it.' : removal.reason}</span>}
            </span>
          </button>
        </section>
      )}

      <CardPaymentModal isOpen={payOpen} card={card} onClose={() => setPayOpen(false)} />
      <Modal isOpen={editOpen} onClose={() => setEditOpen(false)} title="Edit card" placement="top">
        <form
          className="form"
          onSubmit={(event) => {
            event.preventDefault();
            void saveEdit();
          }}
          noValidate
        >
          <div className="field">
            <label htmlFor={fieldId('name')} className="field__label">
              Card name
            </label>
            <input id={fieldId('name')} className="field__input" maxLength={60} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} data-autofocus />
          </div>
          <div className="field">
            <label htmlFor={fieldId('limit')} className="field__label">
              Credit limit ({c})
            </label>
            <input id={fieldId('limit')} className="field__input" inputMode="decimal" value={draft.limit} onChange={(e) => setDraft({ ...draft, limit: e.target.value })} data-testid="edit-card-limit" />
          </div>
          <div className="field-pair">
            <div className="field">
              <label htmlFor={fieldId('statement')} className="field__label">
                Statement day
              </label>
              <input id={fieldId('statement')} className="field__input" inputMode="numeric" value={draft.statement} onChange={(e) => setDraft({ ...draft, statement: e.target.value })} />
            </div>
            <div className="field">
              <label htmlFor={fieldId('due')} className="field__label">
                Due day
              </label>
              <input id={fieldId('due')} className="field__input" inputMode="numeric" value={draft.due} onChange={(e) => setDraft({ ...draft, due: e.target.value })} />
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
            <button type="button" className="button button--ghost" onClick={() => setEditOpen(false)}>
              Cancel
            </button>
            <button type="submit" className="button button--primary" disabled={busy} data-testid="save-card">
              {busy ? 'Saving…' : 'Save'}
            </button>
          </div>
        </form>
      </Modal>
      <ConfirmDialog
        isOpen={removeOpen}
        title={`Remove ${account.name}?`}
        description={removal.allowed && removal.outcome === 'archive' ? 'It disappears from forms. Its purchases and payments stay in your history and reports.' : 'This card has no activity, so it will be deleted.'}
        confirmLabel="Remove"
        destructive
        onCancel={() => setRemoveOpen(false)}
        onConfirm={() => {
          setRemoveOpen(false);
          removeAccount(id, newId()).then(
            () => {
              showToast(`${account.name} removed`);
              goBack();
            },
            (cause: unknown) => showToast(errorMessage(cause), 'error'),
          );
        }}
      />
    </div>
  );
}
