import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';

/**
 * Cancel / Continue / Skip / Save for a form page, always on screen: docked above the tab bar, or on
 * top of the keyboard while typing. The page scrolls behind it and a spacer of the same height keeps
 * the last field clear. A submit button outside its form uses `form="<id>"`.
 */
export function FormFooter({ children, label = 'Form actions' }: { children: ReactNode; label?: string }) {
  return (
    <>
      <div className="form-footer-spacer" aria-hidden="true" />
      {createPortal(
        <div className="form-footer" role="group" aria-label={label} data-testid="form-footer">
          <div className="form-footer__inner">{children}</div>
        </div>,
        document.body,
      )}
    </>
  );
}
