import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Check, ChevronDown, Search } from 'lucide-react';
import { Popover } from './Popover';

export interface SelectOption<T extends string = string> {
  value: T;
  label: string;
  /** Shown quietly at the end of the option, e.g. a currency's name. */
  hint?: string;
}

interface SelectProps<T extends string> extends FieldProps<T> {
  value: T;
  onChange: (value: T) => void;
}

interface MultiSelectProps<T extends string> extends FieldProps<T> {
  values: readonly T[];
  onChange: (values: T[]) => void;
}

interface FieldProps<T extends string> {
  id?: string;
  options: readonly SelectOption<T>[];
  placeholder?: string;
  disabled?: boolean;
  invalid?: boolean;
  /** A small capsule instead of a full-width field. */
  compact?: boolean;
  icon?: ReactNode;
  ariaLabel?: string;
  testId?: string;
}

/** FinTrack's dropdown: tap to open, tap to choose. Arrows, Home, End, Enter and typing a name work too. */
export function Select<T extends string>({ value, onChange, ...field }: SelectProps<T>) {
  return <Dropdown {...field} chosen={[value]} multiple={false} onPick={(next) => next !== value && onChange(next)} />;
}

/** A shorter list is read faster than it is searched. */
const SEARCH_FROM = 6;
/** More than this are found by searching. */
const MOST_SHOWN = 80;

/**
 * The same for any number of choices: each tap ticks or clears one, and the menu stays until tapped outside.
 * A longer list has a search box, which only hides options: what is ticked stays ticked.
 */
export function MultiSelect<T extends string>({ values, onChange, ...field }: MultiSelectProps<T>) {
  return <Dropdown {...field} chosen={values} multiple onPick={(next) => onChange(values.includes(next) ? values.filter((each) => each !== next) : [...values, next])} />;
}

function Dropdown<T extends string>({ id, chosen: values, multiple, options: all, onPick, placeholder = 'Choose', disabled = false, invalid = false, compact = false, icon, ariaLabel, testId }: FieldProps<T> & { chosen: readonly T[]; multiple: boolean; onPick: (value: T) => void }) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [search, setSearch] = useState('');
  const searchable = multiple && all.length >= SEARCH_FROM;
  const wanted = search.trim().toLocaleLowerCase();
  const matching = wanted ? all.filter((option) => option.label.toLocaleLowerCase().includes(wanted)) : all;
  const options = searchable ? matching.slice(0, MOST_SHOWN) : matching;
  const button = useRef<HTMLButtonElement>(null);
  const searchBox = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const typed = useRef({ text: '', at: 0 });
  const listId = useId();
  const chosen = all.filter((option) => values.includes(option.value));
  const text = chosen.length > 0 ? chosen.map((option) => option.label).join(', ') : null;

  const show = () => {
    setActive(Math.max(0, all.findIndex((option) => values.includes(option.value))));
    setSearch('');
    setOpen(true);
  };
  const hide = (refocus = true) => {
    setOpen(false);
    if (refocus) button.current?.focus({ preventScroll: true });
  };
  const choose = (option: SelectOption<T> | undefined) => {
    if (!multiple) hide();
    if (option) onPick(option.value);
  };

  useEffect(() => {
    if (open) list.current?.focus({ preventScroll: true });
  }, [open]);
  useEffect(() => {
    if (open) list.current?.querySelector('.is-active')?.scrollIntoView({ block: 'nearest' });
  }, [open, active]);

  const onListKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const inSearch = event.target === searchBox.current;
    const last = Math.max(0, options.length - 1);
    const steps: Record<string, number> = { ArrowDown: Math.min(last, active + 1), ArrowUp: Math.max(0, active - 1), Home: 0, End: last };
    const next = inSearch && (event.key === 'Home' || event.key === 'End') ? undefined : steps[event.key];
    if (next !== undefined) {
      event.preventDefault();
      setActive(next);
    } else if (event.key === 'Enter' || (event.key === ' ' && !inSearch)) {
      event.preventDefault();
      choose(options[active]);
    } else if (event.key === 'Tab') {
      hide();
    } else if (searchable) {
      // Typing goes to the search box from anywhere in the menu.
      if (event.key.length === 1 && !event.ctrlKey && !event.metaKey) searchBox.current?.focus({ preventScroll: true });
    } else if (event.key.length === 1) {
      const now = Date.now();
      typed.current = { text: (now - typed.current.at > 700 ? '' : typed.current.text) + event.key.toLocaleLowerCase(), at: now };
      const found = options.findIndex((option) => option.label.toLocaleLowerCase().startsWith(typed.current.text));
      if (found >= 0) setActive(found);
    }
  };

  return (
    <>
      <button
        ref={button}
        id={id}
        type="button"
        className={`picker${compact ? ' picker--compact' : ''}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-label={ariaLabel ? `${ariaLabel}: ${text ?? placeholder}` : undefined}
        aria-invalid={invalid || undefined}
        disabled={disabled}
        onClick={() => (open ? hide() : show())}
        onKeyDown={(event) => {
          if (open || (event.key !== 'ArrowDown' && event.key !== 'ArrowUp')) return;
          event.preventDefault();
          show();
        }}
        data-value={values.join(',')}
        data-testid={testId}
      >
        {icon}
        <span className={`picker__text${text === null ? ' picker__text--empty' : ''}`}>{text ?? placeholder}</span>
        <ChevronDown size={16} aria-hidden="true" className={`chevron${open ? ' is-open' : ''}`} />
      </button>
      {open && (
        <Popover anchor={button} onClose={(reason) => hide(reason === 'escape')} matchWidth={!compact} align={compact ? 'end' : 'start'} steady={searchable} onKeyDown={onListKey}>
          {searchable && (
            <div className="menu__search">
              <Search size={16} aria-hidden="true" />
              <input
                ref={searchBox}
                type="search"
                enterKeyHint="done"
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                placeholder="Search"
                aria-label={`Search ${ariaLabel ?? 'options'}`}
                aria-controls={listId}
                aria-activedescendant={options.length > 0 ? `${listId}-${active}` : undefined}
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                  setActive(0);
                }}
                data-testid="menu-search"
              />
            </div>
          )}
          {options.length === 0 && (
            <p className="menu__none" role="status">
              No matches
            </p>
          )}
          <div ref={list} id={listId} className="menu__list" onMouseDown={(event) => event.preventDefault() /* keeps the search box, and the keyboard, while ticking */} role="listbox" aria-multiselectable={multiple || undefined} tabIndex={-1} aria-label={ariaLabel} aria-activedescendant={`${listId}-${active}`} style={{ outline: 'none' }}>
            {options.map((option, index) => (
              <div
                key={option.value}
                id={`${listId}-${index}`}
                role="option"
                aria-selected={values.includes(option.value)}
                className={`menu__option${index === active ? ' is-active' : ''}`}
                onPointerEnter={(event) => event.pointerType === 'mouse' && setActive(index)}
                onClick={() => {
                  setActive(index);
                  choose(option);
                }}
                data-option={option.value}
              >
                {multiple && (
                  <span className="menu__box" aria-hidden="true">
                    <Check size={14} strokeWidth={3} />
                  </span>
                )}
                <span className="menu__label">{option.label}</span>
                {option.hint && <span className="menu__hint">{option.hint}</span>}
                {!multiple && values.includes(option.value) && <Check size={16} aria-hidden="true" />}
              </div>
            ))}
            {options.length < matching.length && <p className="menu__none">Search to find the others</p>}
          </div>
        </Popover>
      )}
    </>
  );
}
