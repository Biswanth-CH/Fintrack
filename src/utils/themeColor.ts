/**
 * Custom accent colour (Phase 9). Turns the person's exact HEX into the brand tokens the whole
 * app already uses (--color-brand, -hover, -ink, -rgb), separately for dark and light mode.
 * The stored value is always their exact choice; only the shown shade is adjusted when needed so
 * text, links and focus rings stay readable (WCAG AA 4.5:1): lighter on dark surfaces, darker on
 * light ones.
 */

export interface AccentPalette {
  brand: string;
  brandHover: string;
  /** Text on top of the accent (buttons, badges). */
  brandInk: string;
  /** "r, g, b" for rgba(var(--color-brand-rgb), alpha) tints. */
  brandRgb: string;
  /** True when the chosen colour was adjusted for readability. */
  adjusted: boolean;
}

export type Scheme = 'dark' | 'light';

type Rgb = [number, number, number];

/**
 * What the accent must read on in each mode: the corner of a card and that of the page, where each has the most of
 * the chosen colour. The shares match styles/tokens.css.
 */
const SURFACES: Record<Scheme, readonly (readonly [base: string, accentShare: number])[]> = {
  dark: [['#22252B', 0.15], ['#07090C', 0.12]],
  light: [['#FFFFFF', 0.1], ['#ECEFF3', 0.1]],
};

/** `share` of `color` over `base`, as color-mix does it. */
export function mixColors(color: string, base: string, share: number): string {
  const [a, b] = [hexToRgb(color), hexToRgb(base)];
  return rgbToHex([0, 1, 2].map((i) => (a[i] ?? 0) * share + (b[i] ?? 0) * (1 - share)) as Rgb);
}

export function tintedSurfaces(color: string, scheme: Scheme): string[] {
  return SURFACES[scheme].map(([base, share]) => mixColors(color, base, share));
}
const DARK_INK = '#0B0D10';
const LIGHT_INK = '#FFFFFF';
export const MIN_CONTRAST = 4.5;

/** Sky: the theme of everyone who has not chosen one (nothing stored). styles/tokens.css holds its shades. */
export const DEFAULT_ACCENT = '#B3DAF8';

/** The preset accents offered next to the custom colour. */
export const ACCENT_PRESETS: readonly { name: string; hex: string }[] = [
  { name: 'FinTrack green', hex: '#34D399' },
  { name: 'Ocean blue', hex: '#3B82F6' },
  { name: 'Violet', hex: '#8B5CF6' },
  { name: 'Rose', hex: '#F43F5E' },
  { name: 'Amber', hex: '#F59E0B' },
  { name: 'Teal', hex: '#14B8A6' },
];

/** Soft accents. Text, buttons and the tint of the cards use a deeper shade of it in light mode. */
export const PASTEL_PRESETS: readonly { name: string; hex: string }[] = [
  { name: 'Sky', hex: DEFAULT_ACCENT },
  { name: 'Blush', hex: '#F9C2D1' },
  { name: 'Peach', hex: '#FFCFAD' },
  { name: 'Butter', hex: '#F6E29A' },
  { name: 'Mint', hex: '#B4E9C8' },
  { name: 'Lavender', hex: '#D0C3F7' },
];

/** One of the ready-made colours? */
export function isPresetColor(hex: string): boolean {
  return [...ACCENT_PRESETS, ...PASTEL_PRESETS].some((preset) => preset.hex === hex);
}

/** "#4f46e5" / "4F46E5" → "#4F46E5"; anything else → null. */
export function normalizeHexColor(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const match = value.trim().match(/^#?([0-9a-fA-F]{6})$/);
  return match?.[1] ? `#${match[1].toUpperCase()}` : null;
}

function hexToRgb(hex: string): Rgb {
  const value = Number.parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

function rgbToHex([r, g, b]: Rgb): string {
  return `#${[r, g, b].map((channel) => Math.round(Math.min(255, Math.max(0, channel))).toString(16).padStart(2, '0')).join('').toUpperCase()}`;
}

function relativeLuminance([r, g, b]: Rgb): number {
  const linear = (channel: number) => {
    const c = channel / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

export function contrastRatio(a: string, b: string): number {
  const la = relativeLuminance(hexToRgb(a));
  const lb = relativeLuminance(hexToRgb(b));
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

function rgbToHsl([r, g, b]: Rgb): [number, number, number] {
  const [rn, gn, bn] = [r / 255, g / 255, b / 255];
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const lightness = (max + min) / 2;
  if (max === min) return [0, 0, lightness];
  const delta = max - min;
  const saturation = lightness > 0.5 ? delta / (2 - max - min) : delta / (max + min);
  const hue = max === rn ? (gn - bn) / delta + (gn < bn ? 6 : 0) : max === gn ? (bn - rn) / delta + 2 : (rn - gn) / delta + 4;
  return [hue / 6, saturation, lightness];
}

function hslToRgb([h, s, l]: [number, number, number]): Rgb {
  if (s === 0) return [l * 255, l * 255, l * 255];
  const hueToChannel = (p: number, q: number, t: number) => {
    const tt = t < 0 ? t + 1 : t > 1 ? t - 1 : t;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return [hueToChannel(p, q, h + 1 / 3) * 255, hueToChannel(p, q, h) * 255, hueToChannel(p, q, h - 1 / 3) * 255];
}

function withLightness(hex: string, lightness: number): string {
  const [h, s] = rgbToHsl(hexToRgb(hex));
  return rgbToHex(hslToRgb([h, s, Math.min(1, Math.max(0, lightness))]));
}

/**
 * The touch of colour on every card: the accent. Very light and very dark accents are brought to a middle
 * lightness first, so a tint shows without washing out the text on it.
 */
export function cardTone(hexColor: string, scheme: Scheme): string {
  const base = normalizeHexColor(hexColor) ?? DEFAULT_ACCENT;
  const tooStrong = (hex: string) => (scheme === 'dark' ? relativeLuminance(hexToRgb(hex)) > 0.32 : relativeLuminance(hexToRgb(hex)) < 0.14);
  let lightness = rgbToHsl(hexToRgb(base))[2];
  let tone = base;
  while (tooStrong(tone) && (scheme === 'dark' ? lightness > 0 : lightness < 1)) {
    lightness += scheme === 'dark' ? -0.02 : 0.02;
    tone = withLightness(base, lightness);
  }
  return tone;
}

/** Pale enough that a button is filled with the colour itself, under dark text. */
export function isPastel(hexColor: string): boolean {
  const [, saturation, lightness] = rgbToHsl(hexToRgb(hexColor));
  return lightness >= 0.75 && saturation >= 0.2;
}

function readsOn(color: string, scheme: Scheme): boolean {
  return tintedSurfaces(color, scheme).every((surface) => contrastRatio(color, surface) >= MIN_CONTRAST);
}

/** A readable palette for one mode from any HEX colour (very dark, very light, grey, neon…). */
export function deriveAccentPalette(hexColor: string, scheme: Scheme): AccentPalette {
  const base = normalizeHexColor(hexColor) ?? DEFAULT_ACCENT;
  let brand = base;
  let lightness = rgbToHsl(hexToRgb(base))[2];
  const step = scheme === 'dark' ? 0.02 : -0.02;
  // Same hue and saturation; lighter on dark surfaces, darker on light ones, until it reads.
  while (!readsOn(brand, scheme) && (scheme === 'dark' ? lightness < 1 : lightness > 0)) {
    lightness = Math.min(1, Math.max(0, lightness + step));
    brand = withLightness(base, lightness);
  }
  const hoverLightness = scheme === 'dark' ? (lightness <= 0.88 ? lightness + 0.08 : lightness - 0.08) : Math.max(0, lightness - 0.06);
  const brandHover = withLightness(brand, hoverLightness);
  const brandInk = contrastRatio(brand, DARK_INK) >= contrastRatio(brand, LIGHT_INK) ? DARK_INK : LIGHT_INK;
  const [r, g, b] = hexToRgb(brand);
  return { brand, brandHover, brandInk, brandRgb: `${r}, ${g}, ${b}`, adjusted: brand !== base };
}

function declarations(palette: AccentPalette, scheme: Scheme): string {
  const tone = hexToRgb(cardTone(palette.brand, scheme)).join(', ');
  return `--color-brand:${palette.brand};--color-brand-hover:${palette.brandHover};--color-brand-ink:${palette.brandInk};--color-brand-rgb:${palette.brandRgb};--color-tone-rgb:${tone};`;
}

/** What the Add button is filled with: a pastel itself, under dark text, otherwise the accent. Lit from the corner, away from the colour of its text. */
function fill(hex: string, { brand, brandInk }: AccentPalette): string {
  const [from, to, ink] = isPastel(hex) ? [mixColors('#FFFFFF', hex, 0.3), hex, DARK_INK] : brandInk === DARK_INK ? [mixColors('#FFFFFF', brand, 0.2), brand, brandInk] : [brand, mixColors('#000000', brand, 0.12), brandInk];
  return `--hero-fill:linear-gradient(135deg,${from},${to});--hero-ink:${ink};`;
}

/** The stylesheet that overrides the brand tokens in both modes (null = Sky, which tokens.css already has). */
export function accentStylesheet(hexColor: string | null): string {
  const hex = normalizeHexColor(hexColor);
  if (!hex) return '';
  const [dark, light] = [deriveAccentPalette(hex, 'dark'), deriveAccentPalette(hex, 'light')];
  return (
    // html:root[…] is more specific than tokens.css, which may load after this stylesheet.
    `html:root,html:root[data-color-scheme='dark']{${declarations(dark, 'dark')}${fill(hex, dark)}}` +
    `html:root[data-color-scheme='light']{${declarations(light, 'light')}${fill(hex, light)}}`
  );
}
