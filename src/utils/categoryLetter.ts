/**
 * Letters as category icons. The database accepts icon names made of a-z, 0-9 and dashes, so "A" is
 * stored as `letter-a` and a letter outside that set by its code point: "अ" is `letter-u0905`.
 */
const STORED = /^letter-(?:([a-z0-9])|u([0-9a-f]{3,6}))$/;

export function letterIcon(letter: string): string {
  const lower = letter.toLowerCase();
  return /^[a-z0-9]$/.test(lower) ? `letter-${lower}` : `letter-u${(letter.codePointAt(0) ?? 0).toString(16).padStart(4, '0')}`;
}

/** The letter an icon name stands for, or null for a picture. */
export function letterOf(icon: string | null): string | null {
  const match = icon ? STORED.exec(icon) : null;
  if (!match) return null;
  if (match[1]) return match[1].toUpperCase();
  const code = Number.parseInt(match[2] ?? '', 16);
  return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code).toUpperCase() : null;
}

/** The icon a new category starts with: the first letter (or digit) of its name. */
export function iconFromName(name: string): string | null {
  const first = /[\p{L}\p{N}]/u.exec(name)?.[0];
  return first ? letterIcon(first) : null;
}
