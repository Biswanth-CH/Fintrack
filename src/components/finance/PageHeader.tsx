import type { ReactNode } from 'react';
import { LayoutGrid } from 'lucide-react';
import { BackButton } from '../BackButton';

/** Opens the edit mode of a screen's cards (move, hide, restore). */
export function RearrangeButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" className="link-button" onClick={onClick} aria-label="Rearrange or hide cards" data-testid="rearrange">
      <LayoutGrid size={16} aria-hidden="true" /> Rearrange
    </button>
  );
}

/** Header of a stacked page: Back, title, optional actions on the right. */
export function PageHeader({ title, onBack, action, onRearrange, backLabel = 'Back' }: { title: string; onBack: () => void; action?: ReactNode; onRearrange?: () => void; backLabel?: string }) {
  return (
    <>
      <nav className="page-nav page-nav--split" aria-label="Page navigation">
        <BackButton label={backLabel} onClick={onBack} />
        {(action || onRearrange) && (
          <div className="page-nav__actions">
            {onRearrange && <RearrangeButton onClick={onRearrange} />}
            {action}
          </div>
        )}
      </nav>
      <h1 className="page-title">{title}</h1>
    </>
  );
}
