import { useLayoutEffect, useRef, type ClipboardEvent, type InputHTMLAttributes } from 'react';
import { Diff } from 'lucide-react';
import { pastedAmount, typedAmount } from '../../utils/amountText';

interface AmountInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'inputMode' | 'type'> {
  value: string;
  onValue: (text: string) => void;
  /** Can go below zero. Phone number pads have no minus key, so a button beside the field turns it round. */
  signed?: boolean;
}

/** Every amount in the app: the phone's number pad with a decimal key, and only a number gets in, typed or pasted. */
export function AmountInput({ value, onValue, signed = false, ...rest }: AmountInputProps) {
  const field = useRef<HTMLInputElement>(null);
  /** Where the cursor belongs after something was dropped or pasted; React would put it at the end. */
  const cursor = useRef<number | null>(null);
  useLayoutEffect(() => {
    if (cursor.current === null) return;
    field.current?.setSelectionRange(cursor.current, cursor.current);
    cursor.current = null;
  });
  const change = (text: string, at: number) => {
    const next = typedAmount(text, signed);
    if (next !== text) {
      cursor.current = Math.min(next.length, typedAmount(text.slice(0, at), signed).length);
      // Nothing changes for React when only the refused letter goes: put the field and its cursor right here.
      if (next === value && field.current) {
        field.current.value = next;
        field.current.setSelectionRange(cursor.current, cursor.current);
        cursor.current = null;
      }
    }
    if (next !== value) onValue(next);
  };
  const paste = (event: ClipboardEvent<HTMLInputElement>) => {
    event.preventDefault();
    const { selectionStart, selectionEnd } = event.currentTarget;
    const [start, end] = [selectionStart ?? value.length, selectionEnd ?? value.length];
    const amount = pastedAmount(event.clipboardData.getData('text'), signed && start === 0);
    if (!amount) return;
    const before = value.slice(0, start) + amount;
    const next = typedAmount(before + value.slice(end), signed, '.');
    cursor.current = Math.min(next.length, before.length);
    onValue(next);
  };
  const input = <input {...rest} ref={field} type="text" inputMode="decimal" autoComplete="off" value={value} onChange={(event) => change(event.target.value, event.target.selectionStart ?? event.target.value.length)} onPaste={paste} />;
  if (!signed) return input;
  return (
    <div className="field__password">
      {input}
      <button type="button" className="field__password-toggle" onClick={() => onValue(value.startsWith('-') ? value.slice(1) : `-${value}`)} aria-label="Below zero" aria-pressed={value.startsWith('-')} data-testid="amount-sign">
        <Diff size={18} aria-hidden="true" />
      </button>
    </div>
  );
}
