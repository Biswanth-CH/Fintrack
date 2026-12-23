import { useEffect, useRef, useState } from 'react';
import { Delete } from 'lucide-react';
import { PIN_LENGTH } from '../domain/lock';
import { haptic } from '../utils/haptics';

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'] as const;

/** Four dots and a number pad; a keyboard works too. `onEnter` answers with what is wrong, or null when it is fine. */
export function PinPad({ title, onEnter }: { title: string; onEnter: (pin: string) => Promise<string | null> }) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const live = useRef(true);
  const current = useRef({ pin, checking });
  current.current = { pin, checking };

  const press = (key: string) => {
    if (current.current.checking) return;
    if (key === 'Backspace') return setPin(current.current.pin.slice(0, -1));
    if (!/^\d$/.test(key) || current.current.pin.length >= PIN_LENGTH) return;
    haptic('tap');
    setError(null);
    const next = current.current.pin + key;
    current.current.pin = next;
    setPin(next);
    if (next.length < PIN_LENGTH) return;
    setChecking(true);
    onEnter(next)
      .catch(() => 'This browser can’t check the PIN. Open FinTrack over https.')
      .then((problem) => {
        if (!live.current) return;
        setChecking(false);
        setPin('');
        setError(problem);
        if (problem) haptic('warning');
      });
  };
  const pressRef = useRef(press);
  pressRef.current = press;

  useEffect(() => {
    live.current = true;
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || !/^(\d|Backspace)$/.test(event.key)) return;
      event.preventDefault();
      event.stopPropagation();
      pressRef.current(event.key);
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      live.current = false;
      window.removeEventListener('keydown', onKey, true);
    };
  }, []);

  return (
    <div className="pin-pad" data-testid="pin-pad">
      <p className="pin-pad__title">{title}</p>
      <div key={error ?? ''} className={`pin-pad__dots${error ? ' is-wrong' : ''}`} role="status" aria-label={`${pin.length} of ${PIN_LENGTH} digits entered`}>
        {Array.from({ length: PIN_LENGTH }, (_, index) => (
          <span key={index} className={index < pin.length ? 'is-filled' : undefined} />
        ))}
      </div>
      <p className="pin-pad__error" role="alert">
        {error}
      </p>
      <div className="pin-pad__keys">
        {KEYS.map((key) => (
          <button key={key} type="button" onClick={() => press(key)} data-testid={`pin-${key}`}>
            {key}
          </button>
        ))}
        <span />
        <button type="button" onClick={() => press('0')} data-testid="pin-0">
          0
        </button>
        <button type="button" className="pin-pad__delete" onClick={() => press('Backspace')} aria-label="Delete last digit">
          <Delete size={24} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
