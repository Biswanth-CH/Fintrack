import { useEffect, useId, useRef, useState } from 'react';
import { withoutCategory } from '../../domain/uiPreferences';
import { useSubcategories } from '../../hooks/useSubcategories';
import { canDeleteBuiltIn, categoryUsage, type CategoryUsage } from '../../services/cloud/categoryService';
import { errorMessage } from '../../services/cloud/cloudErrors';
import { deleteCategory, useFinance } from '../../store/financeStore';
import { showToast } from '../../store/toastStore';
import { updateUiPreferences } from '../../store/uiPreferencesStore';
import type { Category } from '../../types/finance';
import { refuse } from '../../utils/shake';
import { Modal } from '../Modal';
import { HoldButton } from '../ui/HoldButton';
import { Select } from '../ui/Select';
import { SkeletonBlock } from '../ui/Skeleton';
import { Req } from '../ui/Req';

const plural = (count: number, word: string, many = `${word}s`) => `${count} ${count === 1 ? word : many}`;

/**
 * Deleting a category deletes its transactions too, or moves them to another category first. Counted
 * fresh from the server, which does all of it or nothing, and refuses if the number changed meanwhile.
 */
export function DeleteCategoryDialog({ category, isOpen, onClose }: { category: Category; isOpen: boolean; onClose: () => void }) {
  const categories = useFinance((s) => s.categories);
  const subcategories = useSubcategories(category.id).length;
  /** 'old': the database can't do this yet. */
  const [usage, setUsage] = useState<CategoryUsage | 'loading' | 'failed' | 'old'>('loading');
  const [move, setMove] = useState(false);
  const [targetId, setTargetId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const operation = useRef({ key: '', id: '' });
  const fid = useId();

  useEffect(() => {
    if (!isOpen) return undefined;
    let live = true;
    setUsage('loading');
    Promise.all([categoryUsage(category.id), !category.isDefault || canDeleteBuiltIn()]).then(
      ([next, allowed]) => live && setUsage(next && allowed ? next : 'old'),
      () => live && setUsage('failed'),
    );
    return () => {
      live = false;
    };
  }, [isOpen, category.id, category.isDefault, attempt]);
  useEffect(() => {
    if (!isOpen) return;
    setMove(false);
    setTargetId('');
    setError(null);
  }, [isOpen, category.id]);

  const known = typeof usage === 'object' ? usage : null;
  const targets = categories.filter((c) => c.kind === category.kind && c.archivedAt === null && c.id !== category.id);
  const target = move ? (targets.find((c) => c.id === targetId) ?? null) : null;
  const transactions = known?.transactions ?? 0;
  const schedules = known?.schedules ?? 0;
  const empty = transactions === 0 && schedules === 0;
  const held = [transactions > 0 && plural(transactions, 'transaction'), schedules > 0 && plural(schedules, 'recurring item')].filter(Boolean).join(' and ');
  const deleted = [transactions > 0 && plural(transactions, 'transaction'), subcategories > 0 && plural(subcategories, 'subcategory', 'subcategories')].filter(Boolean).join(' and ');
  const lost = [deleted && `${deleted} will be deleted too.`, schedules > 0 && `${plural(schedules, 'recurring item')} will pause.`].filter(Boolean).join(' ');

  const confirm = async () => {
    if (!known || busy || (move && !target)) return;
    setBusy(true);
    setError(null);
    try {
      // One id per distinct request, so trying again after a lost connection can't run it twice.
      const key = `${category.id}:${target?.id ?? ''}:${transactions}`;
      if (operation.current.key !== key) operation.current = { key, id: crypto.randomUUID() };
      await deleteCategory(category.id, target ? { mode: 'move', targetId: target.id } : { mode: 'purge', confirmedCount: transactions }, operation.current.id);
      updateUiPreferences((p) => withoutCategory(p, category.id));
      showToast(target ? `${category.name} deleted, ${held} moved to ${target.name}` : transactions > 0 ? `${category.name} and ${plural(transactions, 'transaction')} deleted` : `${category.name} deleted`);
      onClose();
    } catch (cause) {
      setError(refuse(errorMessage(cause)));
      if (navigator.onLine) setAttempt((n) => n + 1); // the numbers may have changed
    } finally {
      setBusy(false);
    }
  };

  const options = [
    { value: false, title: 'Delete everything', text: `${lost} This can’t be undone.`, testId: 'delete-purge' },
    { value: true, title: 'Move to another category', text: `${held} ${transactions + schedules === 1 ? 'stays' : 'stay'}. ${subcategories > 0 ? 'Subcategories move too. ' : ''}Balances don’t change.`, testId: 'delete-move' },
  ];

  return (
    <Modal isOpen={isOpen} onClose={() => !busy && onClose()} title={`Delete ${category.name}?`}>
      <div className="form">
        {usage === 'loading' && <SkeletonBlock height={72} radius={8} />}
        {usage === 'old' && <p className="modal__description">This needs the latest database update. You can hide the category instead.</p>}
        {usage === 'failed' && (
          <p className="modal__description">
            Deleting needs a connection.{' '}
            <button type="button" className="link-button" onClick={() => setAttempt((n) => n + 1)}>
              Try again
            </button>
          </p>
        )}
        {known && empty && <p className="modal__description">It has no transactions.{lost && ` ${lost}`}</p>}
        {known && !empty && (
          <fieldset className="choices" disabled={busy}>
            <legend className="visually-hidden">What happens to {held}</legend>
            {options.slice(0, targets.length > 0 ? 2 : 1).map((option) => (
              <label key={option.testId} className={`choice${move === option.value ? ' is-selected' : ''}`}>
                <input type="radio" name={`${fid}-choice`} checked={move === option.value} onChange={() => setMove(option.value)} data-testid={option.testId} />
                <span className="choice__text">
                  <span className="choice__title">{option.title}</span>
                  <span className="choice__hint">{option.text}</span>
                </span>
              </label>
            ))}
          </fieldset>
        )}
        {move && known && !empty && (
          <div className="field">
            <label className="field__label" htmlFor={`${fid}-target`}>
              Move to<Req />
            </label>
            <Select id={`${fid}-target`} value={targetId} options={targets.map((c) => ({ value: c.id, label: c.name }))} onChange={setTargetId} placeholder="Choose a category" disabled={busy} testId="delete-target" />
          </div>
        )}
        {error && (
          <p className="inline-alert" role="alert">
            {error}
          </p>
        )}
        <div className="modal__actions">
          <button type="button" className="button button--ghost" onClick={onClose} disabled={busy} data-autofocus>
            Cancel
          </button>
          <HoldButton label={move ? 'Hold to move' : 'Hold to delete'} busyLabel="Deleting…" busy={busy} disabled={!known || (move && !target)} onConfirm={() => void confirm()} testId="confirm-delete-category" />
        </div>
      </div>
    </Modal>
  );
}
