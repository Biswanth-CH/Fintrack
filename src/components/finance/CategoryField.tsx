import { useState } from 'react';
import { ChevronDown, Plus, SlidersHorizontal } from 'lucide-react';
import type { Category, CategoryKind } from '../../types/finance';
import { Modal } from '../Modal';
import { CategoryModal } from './CategoryModal';
import { CategoryBadge } from './icons';

interface CategoryFieldProps {
  id: string;
  kind: CategoryKind;
  value: string | null;
  /** What is offered, in the person's own order. */
  categories: readonly Category[];
  /** Every category, for the name check when adding one. */
  existing: readonly Category[];
  onChange: (id: string) => void;
  onEdit?: () => void;
  invalid?: boolean;
  testId?: string;
}

/** The category as one short button. It opens all of them, and closes again on a choice. */
export function CategoryField({ id, kind, value, categories, existing, onChange, onEdit, invalid = false, testId = 'tx-category' }: CategoryFieldProps) {
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const chosen = existing.find((category) => category.id === value);
  return (
    <>
      <button id={id} type="button" className="picker" aria-haspopup="dialog" aria-expanded={open} aria-invalid={invalid || undefined} onClick={() => setOpen(true)} data-value={value ?? ''} data-testid={testId}>
        {chosen && <CategoryBadge icon={chosen.icon} size={15} />}
        <span className={`picker__text${chosen ? '' : ' picker__text--empty'}`}>{chosen?.name ?? 'Choose'}</span>
        <ChevronDown size={16} aria-hidden="true" />
      </button>
      <Modal isOpen={open} onClose={() => setOpen(false)} title="Category">
        <div className="category-grid" role="radiogroup" aria-label="Category">
          {categories.map((category) => (
            <button
              key={category.id}
              type="button"
              role="radio"
              aria-checked={value === category.id}
              className={`category-tile${value === category.id ? ' is-selected' : ''}`}
              onClick={() => {
                onChange(category.id);
                setOpen(false);
              }}
              title={category.description || undefined}
              data-testid="category-tile"
            >
              <CategoryBadge icon={category.icon} />
              <span>{category.name}</span>
            </button>
          ))}
          <button
            type="button"
            className="category-tile category-tile--new"
            onClick={() => {
              setOpen(false);
              setAdding(true);
            }}
            data-testid="new-category"
          >
            <Plus size={20} aria-hidden="true" />
            <span>New</span>
          </button>
        </div>
        {onEdit && (
          <button
            type="button"
            className="link-button"
            onClick={() => {
              setOpen(false);
              onEdit();
            }}
            aria-label="Edit categories"
            data-testid="edit-categories"
          >
            <SlidersHorizontal size={16} aria-hidden="true" /> Edit
          </button>
        )}
      </Modal>
      <CategoryModal
        isOpen={adding}
        kind={kind}
        existing={existing}
        onClose={() => setAdding(false)}
        onSaved={(created) => {
          onChange(created.id);
          setAdding(false);
        }}
      />
    </>
  );
}
