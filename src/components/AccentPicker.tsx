import { useEffect, useId, useState } from 'react';
import { Check, Palette, Plus } from 'lucide-react';
import { Modal } from './Modal';
import { ColorWheel } from './ui/ColorWheel';
import { useAccentColor } from '../services/accent';
import { setAccentColor } from '../services/accent';
import { currentColorScheme } from '../services/theme';
import { ACCENT_PRESETS, deriveAccentPalette, normalizeHexColor } from '../utils/themeColor';

interface AccentPickerProps {
  /** Saves the choice (null = default FinTrack green). */
  onSave: (hex: string | null) => void;
  disabled?: boolean;
}

const DEFAULT_WHEEL_START = '#3B82F6';

/**
 * Accent colour: preset swatches plus a custom colour chosen on a colour wheel or typed as HEX.
 * The whole app previews the colour while choosing; Cancel puts the previous one back.
 */
export function AccentPicker({ onSave, disabled }: AccentPickerProps) {
  const accent = useAccentColor();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(accent ?? DEFAULT_WHEEL_START);
  const [hexText, setHexText] = useState(draft);
  const [before, setBefore] = useState<string | null>(accent);
  const hexId = useId();
  const isPreset = accent === null || ACCENT_PRESETS.some((p) => p.hex === accent);

  useEffect(() => {
    if (open) setAccentColor(draft);
  }, [open, draft]);

  const openWheel = () => {
    const start = accent ?? DEFAULT_WHEEL_START;
    setBefore(accent);
    setDraft(start);
    setHexText(start);
    setOpen(true);
  };

  const cancel = () => {
    setOpen(false);
    setAccentColor(before);
  };

  const scheme = currentColorScheme();
  const palette = deriveAccentPalette(draft, scheme);
  const typed = normalizeHexColor(hexText);

  return (
    <div className="accent-picker">
      <div className="accent-picker__swatches" role="radiogroup" aria-label="Accent colour">
        {ACCENT_PRESETS.map((preset) => {
          const selected = accent === preset.hex;
          const shown = preset.hex ?? (scheme === 'dark' ? '#34D399' : '#0A7550');
          return (
            <button
              key={preset.name}
              type="button"
              role="radio"
              aria-checked={selected}
              aria-label={preset.name}
              title={preset.name}
              className={`accent-swatch${selected ? ' is-active' : ''}`}
              style={{ background: shown }}
              onClick={() => onSave(preset.hex)}
              disabled={disabled}
              data-testid={`accent-${preset.hex ?? 'default'}`}
            >
              {selected && <Check size={16} aria-hidden="true" />}
            </button>
          );
        })}
        <button
          type="button"
          role="radio"
          aria-checked={!isPreset}
          aria-label={isPreset ? 'Custom colour' : `Custom colour ${accent ?? ''}`}
          title="Custom colour"
          className={`accent-swatch accent-swatch--custom${!isPreset ? ' is-active' : ''}`}
          style={!isPreset && accent ? { background: accent } : undefined}
          onClick={openWheel}
          disabled={disabled}
          data-testid="accent-custom"
        >
          {!isPreset ? <Palette size={16} aria-hidden="true" /> : <Plus size={16} aria-hidden="true" />}
        </button>
      </div>

      <Modal isOpen={open} onClose={cancel} title="Custom colour">
        <div className="accent-editor">
          <ColorWheel
            value={draft}
            onChange={(hex) => {
              setDraft(hex);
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
                if (next) setDraft(next);
              }}
              aria-invalid={typed === null}
              data-testid="accent-hex"
            />
            {typed === null && <span className="field__error">Use six digits, like #3B82F6.</span>}
          </div>
          <div className="accent-editor__preview" aria-live="polite">
            <span className="button button--primary accent-editor__sample">Button</span>
            <span className="accent-editor__link">Link text</span>
            <span className="accent-editor__note">{palette.adjusted ? `Shown as ${palette.brand} in ${scheme} mode so text stays readable.` : 'Readable as chosen.'}</span>
          </div>
          <div className="modal__actions">
            <button type="button" className="button button--ghost" onClick={cancel}>
              Cancel
            </button>
            <button
              type="button"
              className="button button--primary"
              disabled={typed === null}
              onClick={() => {
                setOpen(false);
                onSave(draft);
              }}
              data-testid="accent-apply"
            >
              Use colour
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
