/**
 * Colour wheel maths (custom accent, Phase 9): hue goes clockwise from the top (red),
 * saturation grows from the centre. Same behaviour as GymTrack's wheel, written for FinTrack.
 */

export interface Hsv {
  /** 0–360 */
  h: number;
  /** 0–1 */
  s: number;
  /** 0–1 */
  v: number;
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export function hsvToHex({ h, s, v }: Hsv): string {
  const hue = ((h % 360) + 360) % 360;
  const c = v * s;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = v - c;
  const [r, g, b] = hue < 60 ? [c, x, 0] : hue < 120 ? [x, c, 0] : hue < 180 ? [0, c, x] : hue < 240 ? [0, x, c] : hue < 300 ? [x, 0, c] : [c, 0, x];
  const hex = (channel: number) => Math.round((channel + m) * 255).toString(16).padStart(2, '0');
  return `#${hex(r)}${hex(g)}${hex(b)}`.toUpperCase();
}

export function hexToHsv(hexColor: string): Hsv {
  const match = /^#?([0-9a-f]{6})$/i.exec(hexColor.trim());
  if (!match) return { h: 0, s: 0, v: 1 };
  const value = parseInt(match[1] ?? '000000', 16);
  const r = ((value >> 16) & 255) / 255;
  const g = ((value >> 8) & 255) / 255;
  const b = (value & 255) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  let h = 0;
  if (delta !== 0) {
    if (max === r) h = 60 * (((g - b) / delta) % 6);
    else if (max === g) h = 60 * ((b - r) / delta + 2);
    else h = 60 * ((r - g) / delta + 4);
  }
  return { h: (h + 360) % 360, s: max === 0 ? 0 : delta / max, v: max };
}

/** A point relative to the wheel's centre (y grows downwards) → hue and saturation. */
export function pointToHueSat(dx: number, dy: number, radius: number): { h: number; s: number } {
  const h = ((Math.atan2(dx, -dy) * 180) / Math.PI + 360) % 360;
  const s = radius > 0 ? clamp(Math.hypot(dx, dy) / radius, 0, 1) : 0;
  return { h: Math.round(h * 10) / 10, s };
}

/** Hue and saturation → a point relative to the wheel's centre. */
export function hueSatToPoint(h: number, s: number, radius: number): { x: number; y: number } {
  const angle = (h * Math.PI) / 180;
  return { x: Math.sin(angle) * s * radius, y: -Math.cos(angle) * s * radius };
}
