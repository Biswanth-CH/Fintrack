import { useEffect, useId, useRef, useState } from 'react';
import { withoutCategory } from '../../domain/uiPreferences';
import { useSubcategories } from '../../hooks/useSubcategories';
import { newId } from '../../lib/ids';
import { errorMessage } from '../../services/cloud/cloudErrors';
import { categoryToSubcategory, useFinance } from '../../store/financeStore';
import { showToast } from '../../store/toastStore';
import { updateUiPreferences } from '../../store/uiPreferencesStore';
import type { Category } from '../../types/finance';
import { refuse } from '../../utils/shake';
import { Modal } from '../Modal';
import { Select } from '../ui/Select';
import { Req } from '../ui/Req';
import { useClearOnChange } from '../../hooks/useClearOnChange';

/** Puts a category, with all its transactions, under another one of the same kind. */
export function ToSubcategoryDialog({ category, isOpen, onClose }: { category: Category; isOpen: boolean; onClose: () => void }) {
  const categories = useFinance((s) => s.categories);
  const limited = useFinance((s) => s.budgets.some((b) => b.categoryId === category.id));
  const own = useSubcategories(category.id).length > 0;
  const [parentId, setParentId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useClearOnChange({ parentId }, () => setError(null));
  /** The same ids for the same request, so trying again after a lost connection can't run it twice. */
  const request = useRef({ key: '', id: '', operation: '' });
  const fid = useId();
  useEffect(() => {
    if (!isOpen) return;
    setParentId('');
    setError(null);
  }, [isOpen, category.id]);

  const parents = categories.filter((c) => c.kind === category.kind && c.archivedAt === null && c.id !== category.id);
  const parent = parents.find((c) => c.id === parentId);
  const effects = [
    `All its transactions${parent ? ` will count under ${parent.name}` : ' go along, past ones too'}.`,
    own && 'Its own subcategories move too.',
    limited && 'Its monthly limit ends.',
  ].filter(Boolean);

  const confirm = async () => {
    if (busy) return;
    if (!parent) return setError(refuse('Choose a category.'));
    setBusy(true);
    setError(null);
    try {
      const key = `${category.id}:${parent.id}`;
      if (request.current.key !== key) request.current = { key, id: newId(), operation: newId() };
      await categoryToSubcategory(category.id, parent.id, request.current.id, request.current.operation);
      updateUiPreferences((p) => withoutCategory(p, category.id));
      showToast(`${category.name} is now under ${parent.name}`);
      onClose();
    } catch (cause) {
      setError(refuse(errorMessage(cause)));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={() => !busy && onClose()} title={`Move ${category.name} under`}>
      <div className="form">
        <div className="field">
          <label className="field__label" htmlFor={`${fid}-parent`}>
            Category<Req />
          </label>
          <Select id={`${fid}-parent`} value={parentId} options={parents.map((c) => ({ value: c.id, label: c.name }))} onChange={setParentId} placeholder="Choose a category" disabled={busy} testId="parent-category" />
        </div>
        <p className="modal__description">{effects.join(' ')}</p>
        {error && (
          <p className="inline-alert" role="alert">
            {error}
          </p>
        )}
        <div className="modal__actions">
          <button type="button" className="button button--ghost" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="button" className="button button--primary" onClick={() => void confirm()} disabled={busy} data-testid="confirm-to-subcategory">
            {busy ? 'Moving…' : 'Move'}
          </button>
        </div>
      </div>
    </Modal>
  );
}
