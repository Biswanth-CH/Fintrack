import { useId, useState } from 'react';
import type { Category, CategoryKind } from '../../types/finance';
import { errorMessage } from '../../services/cloud/cloudErrors';
import { createCategory } from '../../store/financeStore';
import { Modal } from '../Modal';
import { CategoryIcon, ICON_CHOICES } from './icons';

/** Custom category: name, description and an icon. */
export function CategoryModal({ isOpen, kind, existing, onClose, onCreated }: { isOpen: boolean; kind: CategoryKind; existing: readonly Category[]; onClose: () => void; onCreated: (category: Category) => void }) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [icon, setIcon] = useState('circle-ellipsis');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const nameId = useId();
  const descriptionId = useId();

  const submit = async () => {
    const trimmed = name.trim();
    if (!trimmed) return setError('Give the category a name.');
    if (trimmed.length > 40) return setError('Keep the name under 40 characters.');
    if (existing.some((c) => c.kind === kind && c.archivedAt === null && c.name.toLowerCase() === trimmed.toLowerCase())) return setError('You already have a category with this name.');
    if (saving) return;
    setSaving(true);
    try {
      const created = await createCategory({ kind, name: trimmed, description, icon });
      setName('');
      setDescription('');
      setError(null);
      onCreated(created);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={`New ${kind} category`} placement="top">
      <form
        className="form"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <div className="field">
          <label htmlFor={nameId} className="field__label">
            Name
          </label>
          <input id={nameId} className="field__input" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} data-autofocus data-testid="category-name" />
        </div>
        <div className="field">
          <label htmlFor={descriptionId} className="field__label">
            Description (optional)
          </label>
          <input id={descriptionId} className="field__input" maxLength={200} value={description} onChange={(e) => setDescription(e.target.value)} />
        </div>
        <fieldset className="field icon-picker">
          <legend className="field__label">Icon</legend>
          <div className="icon-picker__grid" role="radiogroup" aria-label="Icon">
            {ICON_CHOICES.map((choice) => (
              <button key={choice} type="button" role="radio" aria-checked={icon === choice} aria-label={choice.replace(/-/g, ' ')} className={`icon-picker__option${icon === choice ? ' is-selected' : ''}`} onClick={() => setIcon(choice)}>
                <CategoryIcon name={choice} size={20} />
              </button>
            ))}
          </div>
        </fieldset>
        {error && (
          <p className="inline-alert" role="alert">
            {error}
          </p>
        )}
        <div className="modal__actions">
          <button type="button" className="button button--ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="button button--primary" disabled={saving} data-testid="save-category">
            {saving ? 'Adding…' : 'Add category'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
