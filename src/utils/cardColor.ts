import type { AccountKind } from '../types/finance';
import { bankMark } from './banks';
import { contrastRatio, mixColors } from './themeColor';

/** Card colours offered first; any other colour can be picked on the wheel. */
export const CARD_COLORS: readonly { name: string; hex: string }[] = [
  { name: 'Ocean', hex: '#2563EB' },
  { name: 'Sky', hex: '#0891B2' },
  { name: 'Emerald', hex: '#0E9F6E' },
  { name: 'Violet', hex: '#7C3AED' },
  { name: 'Plum', hex: '#A21CAF' },
  { name: 'Rose', hex: '#E11D48' },
  { name: 'Ember', hex: '#D9480F' },
  { name: 'Gold', hex: '#F2B93B' },
  { name: 'Graphite', hex: '#3B4454' },
  { name: 'Silver', hex: '#C7D0DB' },
];

const DEFAULTS: Record<AccountKind, readonly string[]> = {
  bank: ['#2563EB', '#0891B2', '#4F46E5'],
  wallet: ['#7C3AED', '#A21CAF'],
  cash: ['#2F9E63'],
  credit_card: ['#3B4454', '#D9480F', '#E11D48'],
};

/** The colour an account has until its owner picks one: green for cash, its bank's, else always the same for the same account. */
export function defaultCardColor(id: string, kind: AccountKind, bank = ''): string {
  const branded = kind === 'cash' ? null : bankMark(bank)?.color;
  if (branded) return branded;
  const choices = DEFAULTS[kind];
  let sum = 0;
  for (const char of id) sum = (sum * 31 + char.charCodeAt(0)) % 9973;
  return choices[sum % choices.length] ?? '#2563EB';
}

/** A banknote: pale paper in the colour's tint, printed in a deep shade of it. */
export function noteColors(hex: string): { from: string; to: string; ink: string } {
  const from = mixColors(hex, '#FFFFFF', 0.2);
  const to = mixColors(hex, '#FFFFFF', 0.42);
  let ink = hex;
  for (let step = 0; contrastRatio(ink, to) < 6 && step < 60; step += 1) ink = mixColors('#000000', ink, 0.08);
  // Paper that came out dark (a black note) is lightened instead.
  return contrastRatio(ink, to) >= 6 ? { from, to, ink } : { from: '#E9EBEE', to: '#C9CED6', ink: BLACK };
}

const WHITE = '#FFFFFF';
const BLACK = '#0B0D10';

/** Two ends of the card's gradient and the text colour that reads on both (4.5:1 or more). */
export function cardGradient(hex: string): { from: string; to: string; ink: string } {
  if (contrastRatio(WHITE, hex) >= 2.8) {
    let from = hex;
    while (contrastRatio(WHITE, from) < 4.5) from = mixColors('#000000', from, 0.06);
    return { from, to: mixColors('#050814', from, 0.48), ink: WHITE };
  }
  const to = mixColors('#000000', hex, 0.2);
  return contrastRatio(BLACK, to) >= 4.5 ? { from: hex, to, ink: BLACK } : { from: hex, to: hex, ink: BLACK };
}
