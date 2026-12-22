import { useEffect, useId, useRef, useState } from 'react';
import { DEFAULT_FILTERS } from '../../domain/transactionQuery';
import { categoryUsage } from '../../services/cloud/categoryService';
import { errorMessage } from '../../services/cloud/cloudErrors';
import { listTransactions } from '../../services/cloud/transactionService';
import { archiveCategory, deleteCategory, useFinance } from '../../store/financeStore';
import { showToast } from '../../store/toastStore';
import type { Category } from '../../types/finance';
import { Modal } from '../Modal';
import { SkeletonBlock } from '../ui/Skeleton';

type Choice = 'keep' | 'move' | 'purge';

interface Usage {
  transactions: number;
  /** The count stopped at one page (only without the database function). */
  more: boolean;
  schedules: number;
  /** The database can move and permanently delete (Phase 10 migration applied). */
  canChange: boolean;
}

async function loadUsage(categoryId: string): Promise<Usage> {
  const usage = await categoryUsage(categoryId);
  if (usage) return { ...usage, more: false, canChange: true };
  const page = await listTransactions({ ...DEFAULT_FILTERS, categoryId }, 0);
  return { transactions: page.items.length, more: page.hasMore, schedules: 0, canChange: false };
}

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;

/**
 * Deleting a category asks what should happen to its transactions: keep them, move them to another
 * category, or delete them for good (with a separate confirmation). Always counted fresh from the
 * server, which refuses a permanent delete if the number changed in the meantime.
 */
export function DeleteCategoryDialog({ category, isOpen, onClose }: { category: Category; isOpen: boolean; onClose: () => void }) {
  const categories = useFinance((s) => s.categories);
  const [usage, setUsage] = useState<Usage | null>(null);
  const [usageFailed, setUsageFailed] = useState(false);
  const [choice, setChoice] = useState<Choice>('keep');
  const [targetId, setTargetId] = useState('');
  const [understood, setUnderstood] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const operation = useRef({ key: '', id: '' });
  const fid = useId();

  useEffect(() => {
    if (!isOpen) return undefined;
    let live = true;
    setUsage(null);
    setUsageFailed(false);
    setUnderstood(false);
    loadUsage(category.id).then(
      (next) => live && setUsage(next),
      () => live && setUsageFailed(true),
    );
    return () => {
      live = false;
    };
  }, [isOpen, category.id, attempt]);
  useEffect(() => {
    if (!isOpen) return;
    setChoice('keep');
    setTargetId('');
    setError(null);
  }, [isOpen, category.id]);

  const targets = categories.filter((c) => c.kind === category.kind && c.archivedAt === null && c.id !== category.id);
  const target = targets.find((c) => c.id === targetId) ?? null;
  const empty = usage !== null && usage.transactions === 0 && usage.schedules === 0;
  const countText = usage ? `${usage.transactions}${usage.more ? '+' : ''} transaction${usage.transactions === 1 ? '' : 's'}` : '';
  const holds = usage ? [usage.transactions > 0 || usage.schedules === 0 ? countText : '', usage.schedules > 0 ? plural(usage.schedules, 'recurring schedule') : ''].filter(Boolean).join(' and ') : '';
  const ready = choice === 'keep' ? usage !== null || usageFailed : choice === 'move' ? target !== null : understood;

  const confirm = async () => {
    setBusy(true);
    setError(null);
    try {
      if (choice === 'keep' || !usage) {
        await archiveCategory(category.id);
        showToast(empty ? `${category.name} deleted` : `${category.name} deleted. Past transactions keep its name.`);
      } else {
        // One id per distinct request, so tapping again after a lost connection can't run it twice.
        const key = `${choice}:${targetId}:${usage.transactions}`;
        if (operation.current.key !== key) operation.current = { key, id: crypto.randomUUID() };
        if (choice === 'move' && target) {
          await deleteCategory(category.id, { mode: 'move', targetId: target.id }, operation.current.id);
          showToast(`${category.name} deleted. ${countText} moved to ${target.name}.`);
        } else {
          await deleteCategory(category.id, { mode: 'purge', confirmedCount: usage.transactions }, operation.current.id);
          showToast(`${category.name} and ${countText} deleted`);
        }
      }
      onClose();
    } catch (cause) {
      setError(errorMessage(cause));
      setAttempt((n) => n + 1);
    } finally {
      setBusy(false);
    }
  };

  const canChange = usage?.canChange === true;
  const later = 'Not available yet. It needs a database update.';
  const options: { value: Choice; title: string; text: string; available: boolean }[] = [
    {
      value: 'keep',
      title: 'Keep them in the history',
      text: `History and reports still show them under “${category.name}”. The category leaves your forms and budgets.${usage && usage.schedules > 0 ? ' Its recurring schedules stop working until you give them another category.' : ''}`,
      available: true,
    },
    { value: 'move', title: 'Move them to another category', text: canChange ? 'History, budgets and reports count them there. Balances stay the same.' : later, available: canChange && targets.length > 0 },
    { value: 'purge', title: 'Delete them permanently', text: canChange ? 'They leave your history, reports and account balances for good.' : later, available: canChange },
  ];

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={`Delete ${category.name}?`}>
      <div className="form">
        {usageFailed ? (
          <p className="inline-note">Couldn’t check its transactions right now. If you delete it, whatever it holds is kept.</p>
        ) : !usage ? (
          <SkeletonBlock height={72} radius={14} />
        ) : empty ? (
          <p className="modal__description">It has no transactions. It disappears from your forms and budgets.</p>
        ) : (
          <fieldset className="choices" disabled={busy}>
            <legend className="modal__description">
              This category has {holds}. What should happen to {usage.transactions + usage.schedules === 1 ? 'it' : 'them'}?
            </legend>
            {options.map((option) => (
              <label key={option.value} className={`choice${choice === option.value ? ' is-selected' : ''}${option.available ? '' : ' is-disabled'}`}>
                <input type="radio" name={`${fid}-choice`} checked={choice === option.value} disabled={!option.available} onChange={() => setChoice(option.value)} data-testid={`delete-${option.value}`} />
                <span className="choice__text">
                  <span className="choice__title">{option.title}</span>
                  <span className="choice__hint">{option.text}</span>
                </span>
              </label>
            ))}
          </fieldset>
        )}
        {choice === 'move' && usage && !empty && (
          <div className="field">
            <label className="field__label" htmlFor={`${fid}-target`}>
              Move to
            </label>
            <select id={`${fid}-target`} className="field__input field__select" value={targetId} onChange={(event) => setTargetId(event.target.value)} disabled={busy} data-testid="delete-target">
              <option value="">Choose a category</option>
              {targets.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        )}
        {choice === 'purge' && usage && !empty && (
          <label className="choice choice--danger">
            <input type="checkbox" checked={understood} onChange={(event) => setUnderstood(event.target.checked)} disabled={busy} data-testid="delete-understood" />
            <span className="choice__text">
              <span className="choice__title">I want to permanently delete {countText}</span>
              <span className="choice__hint">
                This can’t be undone. Account balances{category.kind === 'income' ? ', savings goals' : ''} and past reports change as if {usage.transactions === 1 ? 'it' : 'they'} never happened.
                {usage.schedules > 0 ? ` ${plural(usage.schedules, 'recurring schedule')} will be paused.` : ''}
              </span>
            </span>
          </label>
        )}
        {error && (
          <p className="inline-alert" role="alert">
            {error}
          </p>
        )}
        <div className="modal__actions">
          <button type="button" className="button button--ghost" onClick={onClose} data-autofocus>
            Cancel
          </button>
          <button type="button" className="button button--danger" onClick={() => void confirm()} disabled={busy || !ready} data-testid="confirm-delete-category">
            {busy ? 'Deleting…' : choice === 'move' ? 'Move and delete' : choice === 'purge' ? 'Delete for good' : 'Delete category'}
          </button>
        </div>
      </div>
    </Modal>
  );
}
