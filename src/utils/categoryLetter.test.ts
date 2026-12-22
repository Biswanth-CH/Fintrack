import { describe, expect, it } from 'vitest';
import { iconFromName, letterIcon, letterOf } from './categoryLetter';

/** The check on public.categories.icon in the phase 3 migration. */
const ACCEPTED = /^[a-z0-9-]{1,40}$/;

describe('letters as category icons', () => {
  it('starts a new category with the first letter of its name', () => {
    expect(letterOf(iconFromName('groceries'))).toBe('G');
    expect(letterOf(iconFromName('  "Rent"'))).toBe('R');
    expect(letterOf(iconFromName('2nd car'))).toBe('2');
    expect(iconFromName(' 🎉 ')).toBeNull();
    expect(iconFromName('')).toBeNull();
  });
  it('keeps letters of every script in a form the database accepts', () => {
    for (const letter of ['A', 'z', '7', 'é', 'अ', 'త', '字', '𐐷']) {
      const stored = letterIcon(letter);
      expect(stored).toMatch(ACCEPTED);
      expect(letterOf(stored)).toBe(letter.toUpperCase());
    }
  });
  it('leaves picture icons alone', () => {
    expect(letterOf('shopping-bag')).toBeNull();
    expect(letterOf('letter-')).toBeNull();
    expect(letterOf(null)).toBeNull();
  });
});
