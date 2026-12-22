import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Search, X } from 'lucide-react';

interface SearchExpandProps {
  value: string;
  onChange: (value: string) => void;
  /** What stands beside the icon while the search is closed. */
  title: ReactNode;
}

/** A search icon that grows into the search field; what stood beside it makes room, and comes back on close. */
export function SearchExpand({ value, onChange, title }: SearchExpandProps) {
  const [open, setOpen] = useState(value !== '');
  const input = useRef<HTMLInputElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const moveFocus = useRef(false);
  useEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    (open ? input.current : trigger.current)?.focus({ preventScroll: true });
  }, [open]);
  const toggle = (next: boolean) => {
    moveFocus.current = true;
    if (!next) onChange('');
    setOpen(next);
  };
  return (
    <div className={`search-expand${open ? ' is-open' : ''}`}>
      <div className="search-expand__title" aria-hidden={open}>
        {title}
      </div>
      <div className="search-expand__field">
        <button ref={trigger} type="button" className="search-expand__icon" aria-label="Search transactions" aria-expanded={open} onClick={() => (open ? input.current?.focus() : toggle(true))} tabIndex={open ? -1 : 0} data-testid="tx-search-open">
          <Search size={18} aria-hidden="true" />
        </button>
        <input
          ref={input}
          type="search"
          className="search-expand__input"
          placeholder="Search transactions"
          aria-label="Search description, category or account"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={(event) => event.key === 'Escape' && toggle(false)}
          onBlur={() => value === '' && setOpen(false)}
          disabled={!open}
          data-testid="tx-search"
        />
        {open && (
          <button type="button" className="search-expand__icon" aria-label="Close search" onPointerDown={(event) => event.preventDefault()} onClick={() => toggle(false)} data-testid="tx-search-close">
            <X size={18} aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );
}
