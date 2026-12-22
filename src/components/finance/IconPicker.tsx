import { useMemo, useState } from 'react';
import { iconFromName, letterIcon, letterOf } from '../../utils/categoryLetter';
import { Segmented } from '../motion/PillBar';
import { CategoryBadge, ICON_CHOICES } from './icons';

const LETTERS = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].map(letterIcon);
type Tab = 'letters' | 'icons';

/** Chooses a category's icon: a letter or a picture. Pictures scroll inside the picker, so the form stays short. */
export function IconPicker({ value, name, isNew, onChange }: { value: string; name: string; isNew: boolean; onChange: (icon: string) => void }) {
  const [tab, setTab] = useState<Tab>(isNew || letterOf(value) ? 'letters' : 'icons');
  const [search, setSearch] = useState('');
  // A name in another script, or starting with a digit, adds its own first letter to A–Z.
  const own = iconFromName(name);
  const letters = useMemo(() => [...new Set([...(letterOf(value) ? [value] : []), ...(own ? [own] : [])].filter((icon) => !LETTERS.includes(icon))), ...LETTERS], [own, value]);
  const words = search.trim().toLowerCase();
  const choices = tab === 'letters' ? letters : ICON_CHOICES.filter((icon) => icon.replace(/-/g, ' ').includes(words));

  return (
    <fieldset className="field icon-picker">
      <legend className="field__label">Icon</legend>
      <Segmented label="Kind of icon" testPrefix="icon-tab-" value={tab} onChange={setTab} options={[{ value: 'letters', label: 'Letters' }, { value: 'icons', label: 'Icons' }]} />
      {tab === 'icons' && <input className="field__input" type="search" placeholder="Search icons" aria-label="Search icons" value={search} onChange={(event) => setSearch(event.target.value)} data-testid="icon-search" />}
      <div key={tab} className="icon-picker__grid" role="radiogroup" aria-label={tab === 'letters' ? 'Letter' : 'Icon'} data-testid="icon-grid">
        {choices.map((icon) => (
          <button key={icon} type="button" role="radio" aria-checked={value === icon} aria-label={letterOf(icon) ?? icon.replace(/-/g, ' ')} className={`icon-picker__option${value === icon ? ' is-selected' : ''}`} onClick={() => onChange(icon)} data-icon={icon}>
            <CategoryBadge icon={icon} />
          </button>
        ))}
        {choices.length === 0 && <p className="icon-picker__none">No icon with that name</p>}
      </div>
    </fieldset>
  );
}
