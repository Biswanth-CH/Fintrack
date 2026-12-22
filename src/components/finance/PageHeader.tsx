import type { ReactNode } from 'react';
import { LayoutGrid } from 'lucide-react';
import { BackButton } from '../BackButton';

/** Opens the edit mode of a screen's cards (move, hide, restore). */
export function RearrangeButton({ onClick, iconOnly = false }: { onClick: () => void; /** Where Edit already means the thing itself. */ iconOnly?: boolean }) {
  return (
    <button type="button" className="link-button" onClick={onClick} aria-label="Edit cards: move or hide them" data-testid="rearrange">
      <LayoutGrid size={16} aria-hidden="true" /> {!iconOnly && 'Edit'}
    </button>
  );
}

/** Header of a stacked page: Back, title, optional actions on the right. */
export function PageHeader({ title, onBack, action, onRearrange, detail = false, backLabel = 'Back' }: { title: string; onBack: () => void; action?: ReactNode; onRearrange?: () => void; /** A page about one thing, with an Edit of its own. */ detail?: boolean; backLabel?: string }) {
  return (
    <>
      <nav className="page-nav page-nav--split" aria-label="Page navigation">
        <BackButton label={backLabel} onClick={onBack} />
        {(action || onRearrange) && (
          <div className="page-nav__actions">
            {onRearrange && <RearrangeButton onClick={onRearrange} iconOnly={detail} />}
            {action}
          </div>
        )}
      </nav>
      <h1 className="page-title">{title}</h1>
    </>
  );
}
