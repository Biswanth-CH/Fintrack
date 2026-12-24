import { useEffect, useId, useRef, useState } from 'react';
import { newId } from '../../lib/ids';
import { errorMessage } from '../../services/cloud/cloudErrors';
import { deleteSubcategory, saveSubcategory, subcategoryToCategory, useFinance } from '../../store/financeStore';
import { showToast } from '../../store/toastStore';
import type { Category, Subcategory } from '../../types/finance';
import { iconFromName } from '../../utils/categoryLetter';
import { refuse } from '../../utils/shake';
import { ConfirmDialog } from '../ConfirmDialog';
import { Modal } from '../Modal';
import { Req } from '../ui/Req';
import { useClearOnChange } from '../../hooks/useClearOnChange';

/** Add, rename or delete a subcategory of one category. */
export function SubcategoryModal({ isOpen, category, subcategory = null, onClose, onSaved }: { isOpen: boolean; category: Category; subcategory?: Subcategory | null; onClose: () => void; onSaved?: (id: string) => void }) {
  const all = useFinance((s) => s.subcategories);
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  useClearOnChange({ name }, () => setError(null));
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState<'delete' | 'category' | null>(null);
  const operation = useRef('');
  /** One id for as long as the form is open, so trying again can't add it twice. */
  const freshId = useRef('');
  const fid = useId();
  const current = useRef(subcategory);
  current.current = subcategory;

  useEffect(() => {
    if (!isOpen) return;
    freshId.current = newId();
    operation.current = newId();
    setName(current.current?.name ?? '');
    setError(null);
  }, [isOpen]);

  const run = async (change: () => Promise<void>, done: string) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await change();
      showToast(done);
      onClose();
    } catch (cause) {
      setError(refuse(errorMessage(cause)));
    } finally {
      setBusy(false);
    }
  };
  const submit = () => {
    const trimmed = name.trim();
    if (!trimmed) return setError(refuse('Give it a name.'));
    const id = subcategory?.id ?? freshId.current;
    if (all.some((each) => each.id !== id && each.categoryId === category.id && each.name.toLowerCase() === trimmed.toLowerCase())) return setError(refuse(`${category.name} already has this one.`));
    if (trimmed === subcategory?.name) return onClose();
    void run(async () => {
      await saveSubcategory({ id, categoryId: category.id, name: trimmed });
      onSaved?.(id);
    }, `${trimmed} ${subcategory ? 'saved' : 'added'}`);
  };

  return (
    <>
      <Modal isOpen={isOpen && !asking} onClose={() => !busy && onClose()} title={subcategory ? 'Edit subcategory' : `New in ${category.name}`} placement="top">
        <form
          className="form"
          onSubmit={(event) => {
            event.preventDefault();
            event.stopPropagation(); // may sit inside another form (Add transaction)
            submit();
          }}
          noValidate
        >
          <div className="field">
            <label htmlFor={`${fid}-name`} className="field__label">
              Name<Req />
            </label>
            <input id={`${fid}-name`} className="field__input" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} data-autofocus data-testid="subcategory-name" />
          </div>
          {subcategory && (
            <button type="button" className="link-button" onClick={() => setAsking('category')} disabled={busy} data-testid="to-category">
              Make it a category
            </button>
          )}
          {error && (
            <p className="inline-alert" role="alert">
              {error}
            </p>
          )}
          <div className="modal__actions">
            {subcategory ? (
              <button type="button" className="button button--danger" onClick={() => setAsking('delete')} disabled={busy} data-testid="delete-subcategory">
                Delete
              </button>
            ) : (
              <button type="button" className="button button--ghost" onClick={onClose} disabled={busy}>
                Cancel
              </button>
            )}
            <button type="submit" className="button button--primary" disabled={busy} data-testid="save-subcategory">
              {busy ? 'Saving…' : subcategory ? 'Save' : 'Add'}
            </button>
          </div>
        </form>
      </Modal>
      <ConfirmDialog
        isOpen={isOpen && asking === 'category'}
        title={`Make ${subcategory?.name ?? ''} a category?`}
        description={`All its transactions, past ones too, move out of ${category.name}.`}
        confirmLabel="Make a category"
        onCancel={() => setAsking(null)}
        onConfirm={() => {
          setAsking(null);
          if (subcategory) void run(() => subcategoryToCategory(subcategory.id, freshId.current, iconFromName(subcategory.name) ?? 'circle-ellipsis', operation.current), `${subcategory.name} is now a category`);
        }}
      />
      <ConfirmDialog
        isOpen={isOpen && asking === 'delete'}
        title={`Delete ${subcategory?.name ?? ''}?`}
        description={`Its transactions stay in ${category.name}.`}
        confirmLabel="Delete"
        destructive
        onCancel={() => setAsking(null)}
        onConfirm={() => {
          setAsking(null);
          if (subcategory) void run(() => deleteSubcategory(subcategory.id), `${subcategory.name} deleted`);
        }}
      />
    </>
  );
}
