import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { hexToHsv, hsvToHex, hueSatToPoint, pointToHueSat, type Hsv } from '../../utils/colorWheel';

interface ColorWheelProps {
  /** #RRGGBB */
  value: string;
  onChange: (hexColor: string) => void;
}

/** Brightness never goes all the way to black, so the accent stays a colour. */
const MIN_BRIGHTNESS = 0.3;

/**
 * Drag on the wheel to choose the colour (round = hue, centre → edge = strength), and use the
 * slider underneath for brightness. Arrow keys move around the wheel too (Shift = bigger steps).
 */
export function ColorWheel({ value, onChange }: ColorWheelProps) {
  const wheelRef = useRef<HTMLDivElement>(null);
  const [hsv, setHsv] = useState<Hsv>(() => hexToHsv(value));
  const lastSent = useRef(value.toUpperCase());

  // Follow outside changes (a preset, a typed HEX) without fighting the drag.
  useEffect(() => {
    if (value.toUpperCase() !== lastSent.current) {
      lastSent.current = value.toUpperCase();
      setHsv(hexToHsv(value));
    }
  }, [value]);

  const commit = (next: Hsv) => {
    setHsv(next);
    const hex = hsvToHex(next);
    lastSent.current = hex;
    onChange(hex);
  };

  const pickAt = (clientX: number, clientY: number) => {
    const wheel = wheelRef.current;
    if (!wheel) return;
    const box = wheel.getBoundingClientRect();
    const radius = box.width / 2;
    const { h, s } = pointToHueSat(clientX - (box.left + radius), clientY - (box.top + radius), radius);
    commit({ h, s, v: Math.max(hsv.v, MIN_BRIGHTNESS) });
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    pickAt(event.clientX, event.clientY);
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) pickAt(event.clientX, event.clientY);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.shiftKey ? 15 : 5;
    const moves: Record<string, Partial<Hsv>> = {
      ArrowRight: { h: (hsv.h + step) % 360 },
      ArrowLeft: { h: (hsv.h - step + 360) % 360 },
      ArrowUp: { s: Math.min(1, hsv.s + 0.05) },
      ArrowDown: { s: Math.max(0, hsv.s - 0.05) },
    };
    const move = moves[event.key];
    if (!move) return;
    event.preventDefault();
    commit({ ...hsv, ...move });
  };

  const thumb = hueSatToPoint(hsv.h, hsv.s, 50);
  const hex = hsvToHex(hsv);
  const pureHue = hsvToHex({ h: hsv.h, s: Math.max(hsv.s, 0.0001), v: 1 });

  return (
    <div className="color-wheel" data-testid="color-wheel">
      <div
        ref={wheelRef}
        className="color-wheel__disc"
        role="slider"
        tabIndex={0}
        aria-label="Colour wheel: left and right change the colour, up and down its strength"
        aria-valuemin={0}
        aria-valuemax={360}
        aria-valuenow={Math.round(hsv.h)}
        aria-valuetext={hex}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onKeyDown={onKeyDown}
        style={{ ['--wheel-dim' as string]: String(1 - hsv.v) }}
        data-testid="color-wheel-disc"
      >
        <span className="color-wheel__thumb" style={{ left: `${50 + thumb.x}%`, top: `${50 + thumb.y}%`, background: hex }} aria-hidden="true" />
      </div>
      <label className="color-wheel__brightness">
        <span className="visually-hidden">Brightness</span>
        <input
          type="range"
          min={MIN_BRIGHTNESS * 100}
          max={100}
          value={Math.round(Math.max(hsv.v, MIN_BRIGHTNESS) * 100)}
          onChange={(event) => commit({ ...hsv, v: Number(event.target.value) / 100 })}
          style={{ ['--hue-full' as string]: pureHue }}
          aria-label="Brightness"
          data-testid="color-wheel-brightness"
        />
      </label>
    </div>
  );
}
