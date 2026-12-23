import { useEffect, useId, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import { setAccentColor, useAccentColor } from '../services/accent';
import { currentColorScheme } from '../services/theme';
import { ACCENT_PRESETS, deriveAccentPalette, normalizeHexColor, PASTEL_PRESETS } from '../utils/themeColor';
import { ColorWheel } from './ui/ColorWheel';

interface ColorChoice {
  /** Saves the choice (null = default FinTrack green). */
  onSave: (hex: string | null) => void;
  disabled?: boolean;
}

const DEFAULT_WHEEL_START = '#3B82F6';

/** Ready-made accent and pastel colours. */
export function ColorPresets({ onSave, disabled }: ColorChoice) {
  const accent = useAccentColor();
  const scheme = currentColorScheme();
  const row = (title: string, presets: readonly { name: string; hex: string | null }[]) => (
    <div>
      <h2 className="card__subtitle">{title}</h2>
      <div className="accent-presets" role="radiogroup" aria-label={title}>
        {presets.map((preset) => {
          const selected = accent === preset.hex;
          return (
            <button key={preset.name} type="button" role="radio" aria-checked={selected} className="accent-preset" onClick={() => onSave(preset.hex)} disabled={disabled} data-testid={`accent-${preset.hex ?? 'default'}`}>
              <span className={`accent-swatch${selected ? ' is-active' : ''}`} style={{ background: preset.hex ?? (scheme === 'dark' ? '#34D399' : '#0A7550') }}>
                {selected && <Check size={18} aria-hidden="true" />}
              </span>
              {preset.name}
            </button>
          );
        })}
      </div>
    </div>
  );
  return (
    <div className="accent-editor">
      {row('Accent colours', ACCENT_PRESETS)}
      {row('Pastel colours', PASTEL_PRESETS)}
    </div>
  );
}

/** Any colour, from the wheel or typed as HEX. The whole app previews it; leaving without saving puts the old one back. */
export function OwnColor({ onSave, disabled }: ColorChoice) {
  const accent = useAccentColor();
  const [draft, setDraft] = useState(accent ?? DEFAULT_WHEEL_START);
  const [hexText, setHexText] = useState(draft);
  const kept = useRef(accent);
  const touched = useRef(false);
  const hexId = useId();
  const scheme = currentColorScheme();
  const palette = deriveAccentPalette(draft, scheme);
  const typed = normalizeHexColor(hexText);

  const preview = (hex: string) => {
    touched.current = true;
    setDraft(hex);
    setAccentColor(hex);
  };
  useEffect(
    () => () => {
      if (touched.current) setAccentColor(kept.current);
    },
    [],
  );

  return (
    <div className="accent-editor">
      <ColorWheel
        value={draft}
        onChange={(hex) => {
          preview(hex);
          setHexText(hex);
        }}
      />
      <div className="field">
        <label htmlFor={hexId} className="field__label">
          HEX
        </label>
        <input
          id={hexId}
          className="field__input accent-editor__hex"
          value={hexText}
          maxLength={7}
          spellCheck={false}
          autoCapitalize="characters"
          onChange={(event) => {
            setHexText(event.target.value);
            const next = normalizeHexColor(event.target.value);
            if (next) preview(next);
          }}
          aria-invalid={typed === null}
          data-testid="accent-hex"
        />
        {typed === null && <span className="field__error">Use six digits, like #3B82F6.</span>}
      </div>
      <p className="accent-editor__note" aria-live="polite">
        {palette.adjusted ? `Shown as ${palette.brand} in ${scheme} mode, to stay readable.` : ''}
      </p>
      <button
        type="button"
        className="button button--primary button--block"
        disabled={typed === null || disabled}
        onClick={() => {
          kept.current = draft;
          onSave(draft);
        }}
        data-testid="accent-apply"
      >
        Use this colour
      </button>
    </div>
  );
}
