import { useId, useState } from 'react';
import { Plus } from 'lucide-react';
import { useSubcategories } from '../../hooks/useSubcategories';
import { useFinance } from '../../store/financeStore';
import { SubcategoryModal } from './SubcategoryModal';

/** The chosen category's subcategories as chips. Tapping the chosen one takes it off again. Nothing for a category without any. */
export function SubcategoryField({ categoryId, value, onChange }: { categoryId: string | null; value: string | null; onChange: (id: string | null) => void }) {
  const choices = useSubcategories(categoryId);
  const category = useFinance((s) => s.categories.find((each) => each.id === categoryId));
  const [adding, setAdding] = useState(false);
  const labelId = useId();
  if (!category || choices.length === 0) return null;
  return (
    <div className="field">
      <span className="field__label" id={labelId}>
        Subcategory (optional)
      </span>
      <div className="chips" role="group" aria-labelledby={labelId} data-testid="subcategories">
        {choices.map((each) => (
          <button key={each.id} type="button" aria-pressed={value === each.id} className={`chip${value === each.id ? ' is-selected' : ''}`} onClick={() => onChange(value === each.id ? null : each.id)} data-testid="subcategory-chip">
            {each.name}
          </button>
        ))}
        <button type="button" className="chip" onClick={() => setAdding(true)} aria-label={`New subcategory of ${category.name}`} data-testid="new-subcategory">
          <Plus size={16} aria-hidden="true" />
        </button>
      </div>
      <SubcategoryModal isOpen={adding} category={category} onClose={() => setAdding(false)} onSaved={onChange} />
    </div>
  );
}
