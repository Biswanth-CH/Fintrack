import type { ReactNode } from 'react';
import { BackButton } from '../BackButton';

/** Header of a stacked page: Back, title, optional action on the right. */
export function PageHeader({ title, onBack, action, backLabel = 'Back' }: { title: string; onBack: () => void; action?: ReactNode; backLabel?: string }) {
  return (
    <>
      <nav className="page-nav page-nav--split" aria-label="Page navigation">
        <BackButton label={backLabel} onClick={onBack} />
        {action}
      </nav>
      <h1 className="page-title">{title}</h1>
    </>
  );
}
