import { AlertCircle, CheckCircle2, Info } from 'lucide-react';
import { ProfileAvatar } from './ProfileAvatar';
import type { ToastMessage } from '../hooks/useToast';
import { dismissToast } from '../store/toastStore';

const ICONS = { success: CheckCircle2, error: AlertCircle, info: Info } as const;

/** Always rendered so screen readers announce new messages in the live region. */
export function Toast({ toast }: { toast: ToastMessage | null }) {
  const Icon = toast ? ICONS[toast.tone] : null;
  return (
    <div className="toast-region" role="status" aria-live="polite">
      {toast && Icon && (
        <div key={toast.id} className={`toast toast--${toast.tone}`}>
          {toast.person ? <ProfileAvatar name={toast.person.name || toast.person.email} photoUrl={toast.person.photo} size={24} /> : <Icon size={18} aria-hidden="true" />}
          <span>{toast.message}</span>
          {toast.action && (
            <button
              type="button"
              className="link-button toast__action"
              onClick={() => {
                toast.action?.onPress();
                dismissToast(toast.action?.label ?? '');
              }}
              data-testid="toast-action"
            >
              {toast.action.label}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
