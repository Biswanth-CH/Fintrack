import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { Popover } from './Popover';

export interface SelectOption<T extends string = string> {
  value: T;
  label: string;
  /** Shown quietly at the end of the option, e.g. a currency's name. */
  hint?: string;
}

interface SelectProps<T extends string> {
  id?: string;
  value: T;
  options: readonly SelectOption<T>[];
  onChange: (value: T) => void;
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
export function Select<T extends string>({ id, value, options, onChange, placeholder = 'Choose', disabled = false, invalid = false, compact = false, icon, ariaLabel, testId }: SelectProps<T>) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const typed = useRef({ text: '', at: 0 });
  const listId = useId();
  const chosen = options.find((option) => option.value === value);

  const show = () => {
    setActive(Math.max(0, options.findIndex((option) => option.value === value)));
    setOpen(true);
  };
  const hide = (refocus = true) => {
    setOpen(false);
    if (refocus) button.current?.focus({ preventScroll: true });
  };
  const choose = (option: SelectOption<T> | undefined) => {
    hide();
    if (option && option.value !== value) onChange(option.value);
  };

  useEffect(() => {
    if (open) list.current?.focus({ preventScroll: true });
  }, [open]);
  useEffect(() => {
    if (open) list.current?.querySelector('.is-active')?.scrollIntoView({ block: 'nearest' });
  }, [open, active]);

  const onListKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const last = options.length - 1;
    const steps: Record<string, number> = { ArrowDown: Math.min(last, active + 1), ArrowUp: Math.max(0, active - 1), Home: 0, End: last };
    const next = steps[event.key];
    if (next !== undefined) {
      event.preventDefault();
      setActive(next);
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      choose(options[active]);
    } else if (event.key === 'Tab') {
      hide();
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
        aria-label={ariaLabel ? `${ariaLabel}: ${chosen?.label ?? placeholder}` : undefined}
        aria-invalid={invalid || undefined}
        disabled={disabled}
        onClick={() => (open ? hide() : show())}
        onKeyDown={(event) => {
          if (open || (event.key !== 'ArrowDown' && event.key !== 'ArrowUp')) return;
          event.preventDefault();
          show();
        }}
        data-value={value}
        data-testid={testId}
      >
        {icon}
        <span className={`picker__text${chosen ? '' : ' picker__text--empty'}`}>{chosen?.label ?? placeholder}</span>
        <ChevronDown size={16} aria-hidden="true" className={`chevron${open ? ' is-open' : ''}`} />
      </button>
      {open && (
        <Popover anchor={button} onClose={(reason) => hide(reason === 'escape')} matchWidth={!compact} align={compact ? 'end' : 'start'} onKeyDown={onListKey}>
          <div ref={list} id={listId} role="listbox" tabIndex={-1} aria-label={ariaLabel} aria-activedescendant={`${listId}-${active}`} style={{ outline: 'none' }}>
            {options.map((option, index) => (
              <div
                key={option.value}
                id={`${listId}-${index}`}
                role="option"
                aria-selected={option.value === value}
                className={`menu__option${index === active ? ' is-active' : ''}`}
                onPointerEnter={(event) => event.pointerType === 'mouse' && setActive(index)}
                onClick={() => choose(option)}
                data-option={option.value}
              >
                <span className="menu__label">{option.label}</span>
                {option.hint && <span className="menu__hint">{option.hint}</span>}
                {option.value === value && <Check size={16} aria-hidden="true" />}
              </div>
            ))}
          </div>
        </Popover>
      )}
    </>
  );
}
