import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { History } from 'lucide-react';
import { suggestDescriptions } from '../../domain/uiPreferences';
import { prefersReducedMotion } from '../../utils/motion';
import type { TransactionListItem } from '../../types/finance';

interface DescriptionInputProps {
  id: string;
  value: string;
  placeholder: string;
  invalid: boolean;
  history: readonly TransactionListItem[];
  onChange: (value: string) => void;
}

const LEAVE_MS = 250;

/** Description with suggestions from earlier transactions, shown under the field while typing. */
export function DescriptionInput({ id, value, placeholder, invalid, history, onChange }: DescriptionInputProps) {
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const suggestions = useMemo(() => (open ? suggestDescriptions(value, history) : []), [open, value, history]);
  const shown = suggestions.length > 0;
  const list = useRef<HTMLUListElement>(null);
  // The list opens under the field, which may be right above the footer or the keyboard.
  useEffect(() => {
    if (shown) list.current?.scrollIntoView({ block: 'nearest', behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  }, [shown, suggestions.length]);

  const leaving = useRef(0);
  useEffect(() => () => window.clearTimeout(leaving.current), []);
  const choose = (text: string) => {
    onChange(text);
    setOpen(false);
    setActive(-1);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (!shown) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setActive((current) => (current + step + suggestions.length + (current < 0 && step < 0 ? 1 : 0)) % suggestions.length);
    } else if (event.key === 'Enter' && active >= 0) {
      event.preventDefault();
      const text = suggestions[active];
      if (text) choose(text);
    } else if (event.key === 'Escape') setOpen(false);
  };

  return (
    <div className="suggest">
      <input
        id={id}
        className="field__input"
        maxLength={140}
        placeholder={placeholder}
        autoComplete="off"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={shown}
        aria-controls={listId}
        aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
        aria-invalid={invalid}
        value={value}
        onChange={(event) => {
          onChange(event.target.value);
          setOpen(true);
          setActive(-1);
        }}
        // A tap on a suggestion may take the focus first: the list waits for it.
        onBlur={() => (leaving.current = window.setTimeout(() => setOpen(false), LEAVE_MS))}
        onFocus={() => window.clearTimeout(leaving.current)}
        onKeyDown={onKeyDown}
        data-testid="tx-description"
      />
      <ul ref={list} id={listId} className="suggest__list" role="listbox" aria-label="Earlier descriptions" hidden={!shown}>
        {suggestions.map((text, index) => (
          <li
            key={text}
            id={`${listId}-${index}`}
            role="option"
            aria-selected={index === active}
            className={`suggest__item${index === active ? ' is-active' : ''}`}
            // Keeps the field focused, so the list is still there when the tap ends. Only this event does it on iPhone.
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => choose(text)}
            data-testid="description-suggestion"
          >
            <History size={16} aria-hidden="true" /> {text}
          </li>
        ))}
      </ul>
    </div>
  );
}
