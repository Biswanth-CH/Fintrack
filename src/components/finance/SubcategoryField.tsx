import { useId, useState } from 'react';
import { ChevronDown, Plus } from 'lucide-react';
import { useSubcategories, useSubcategoriesOn } from '../../hooks/useSubcategories';
import { useFinance } from '../../store/financeStore';
import { Req } from '../ui/Req';
import { Modal } from '../Modal';
import { SubcategoryModal } from './SubcategoryModal';

/**
 * The chosen category's subcategories, in a field like the category's own. One must be chosen when it has some.
 * When it has none, the field offers to create the first. Always in its place, and waits until a category is chosen.
 */
export function SubcategoryField({ categoryId, value, onChange, error }: { categoryId: string | null; value: string | null; onChange: (id: string) => void; error?: string }) {
  const on = useSubcategoriesOn();
  const choices = useSubcategories(categoryId);
  const category = useFinance((s) => s.categories.find((each) => each.id === categoryId));
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const id = useId();
  if (!on) return null;
  const none = category !== undefined && choices.length === 0;
  const chosen = choices.find((each) => each.id === value);
  return (
    <div className="field subcategory-field">
      <label htmlFor={id} className="field__label">
        Subcategory
        {choices.length > 0 ? <Req /> : <span className="field__optional">optional</span>}
      </label>
      <button id={id} type="button" className="picker" disabled={!category} aria-haspopup="dialog" aria-expanded={open || adding} aria-invalid={Boolean(error) || undefined} onClick={() => (none ? setAdding(true) : setOpen(true))} data-value={chosen?.id ?? ''} data-testid="tx-subcategory">
        <span className={`picker__text${chosen ? '' : ' picker__text--empty'}`}>{chosen?.name ?? (none ? 'Create' : 'Choose')}</span>
        {none ? <Plus size={18} aria-hidden="true" /> : <ChevronDown size={16} aria-hidden="true" />}
      </button>
      {error && <span className="field__error">{error}</span>}
      {category && (
        <>
      <Modal isOpen={open} onClose={() => setOpen(false)} title={category.name}>
        <div className="category-grid category-grid--text" role="radiogroup" aria-label={`Subcategory of ${category.name}`} data-testid="subcategories">
          {choices.map((each) => (
            <button
              key={each.id}
              type="button"
              role="radio"
              aria-checked={value === each.id}
              className={`category-tile${value === each.id ? ' is-selected' : ''}`}
              onClick={() => {
                onChange(each.id);
                setOpen(false);
              }}
              data-testid="subcategory-tile"
            >
              <span>{each.name}</span>
            </button>
          ))}
          <button
            type="button"
            className="category-tile category-tile--new"
            onClick={() => {
              setOpen(false);
              setAdding(true);
            }}
            aria-label={`New subcategory of ${category.name}`}
            data-testid="new-subcategory"
          >
            <Plus size={18} aria-hidden="true" />
            <span>New</span>
          </button>
        </div>
      </Modal>
      <SubcategoryModal isOpen={adding} category={category} onClose={() => setAdding(false)} onSaved={onChange} />
        </>
      )}
    </div>
  );
}
