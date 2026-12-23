import { useRef, type RefObject } from 'react';
import { Check } from 'lucide-react';

export type SaveState = 'idle' | 'saving' | 'saved';

type Verb = 'Save' | 'Send';
const SAYS: Record<Verb, Record<SaveState, string>> = { Save: { idle: 'Save', saving: 'Saving…', saved: 'Saved' }, Send: { idle: 'Send', saving: 'Sending…', saved: 'Sent' } };

/** Save, then a circle with a spinner while it saves, then a check once it is really saved. */
export function SaveButton({ state, form, label = 'Save', className = '', testId, buttonRef }: { state: SaveState; /** Id of the form it submits. */ form: string; label?: Verb; className?: string; testId?: string; buttonRef?: RefObject<HTMLButtonElement> }) {
  const own = useRef<HTMLButtonElement>(null);
  return (
    <span className="save-slot">
      <button ref={buttonRef ?? own} type="submit" form={form} className={`button button--primary save-button ${className}`} data-state={state} aria-label={SAYS[label][state]} aria-disabled={state !== 'idle'} aria-busy={state === 'saving'} data-testid={testId}>
        <span className="save-button__label" aria-hidden="true">
          {label}
        </span>
        {state === 'saving' && <span className="save-button__ring" aria-hidden="true" />}
        {state === 'saved' && <Check className="save-button__check" size={24} strokeWidth={3} aria-hidden="true" />}
      </button>
    </span>
  );
}
