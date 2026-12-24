import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';

/**
 * Nothing here yet, inside a card or a form: a tinted icon, a few words, and a button where it helps.
 * No icon on the cards of Home, which are drawn themselves. `row` puts them on one line. A whole screen uses EmptyState.
 */
export function EmptyNote({ icon: Icon, text, action, row = false, testId = 'empty-note' }: { icon?: LucideIcon; text: string; action?: ReactNode; row?: boolean; testId?: string }) {
  return (
    <div className={`empty-note${row ? ' empty-note--row' : ''}`} data-testid={testId}>
      {Icon && <Icon size={row ? 22 : 26} aria-hidden="true" />}
      <p className="empty-note__text">{text}</p>
      {action}
    </div>
  );
}

/** Its button. Drawn above a card that opens as a whole. */
export function EmptyAction({ label, name, onPress }: { label: string; /** In full, for screen readers. */ name: string; onPress: () => void }) {
  return (
    <button type="button" className="button button--ghost button--small empty-note__action" onClick={onPress} aria-label={name}>
      {label}
    </button>
  );
}
