import { useState } from 'react';
import { haptic } from '../../utils/haptics';

/** On/off switch. The knob squashes as it slides, only after it was pressed (not when a page opens). */
export function Switch({ checked, onChange, label, testId, disabled }: { checked: boolean; onChange: (on: boolean) => void; /** Read aloud; leave out inside a <label>. */ label?: string; testId?: string; disabled?: boolean }) {
  const [pressed, setPressed] = useState(false);
  return (
    <input
      type="checkbox"
      role="switch"
      className={`switch${pressed ? ' is-pressed' : ''}`}
      checked={checked}
      disabled={disabled}
      onChange={(event) => {
        setPressed(true);
        haptic('tap');
        onChange(event.target.checked);
      }}
      aria-label={label}
      data-testid={testId}
    />
  );
}
