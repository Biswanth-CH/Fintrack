import { describe, expect, it } from 'vitest';
import { cardGradient, defaultCardColor, noteColors } from './cardColor';
import { bankMark, suggestBanks } from './banks';
import { contrastRatio } from './themeColor';

describe('bank names on cards', () => {
  it('knows common banks however they are typed, and makes initials for others', () => {
    expect(bankMark('icici')?.short).toBe('ICICI');
    expect(bankMark('ICICI Bank')?.short).toBe('ICICI');
    expect(bankMark('hdfc bank')?.color).toBe('#004C8F');
    expect(bankMark('City Union Trust')).toEqual({ short: 'CUT', color: null });
    expect(bankMark('  ')).toBeNull();
  });

  it('offers the banks of the currency first', () => {
    expect(suggestBanks('', 'INR')[0]).toBe('SBI');
    expect(suggestBanks('ici', 'INR')).toEqual(['ICICI Bank']);
    expect(suggestBanks('chas', 'INR')).toEqual(['Chase']);
    expect(suggestBanks('SBI', 'INR')).toEqual([]);
  });

  it('colours a card after its bank until a colour is picked', () => {
    expect(defaultCardColor('a', 'bank', 'SBI')).toBe('#1B6FC2');
    expect(contrastRatio('#FFFFFF', cardGradient('#1B6FC2').from)).toBeGreaterThanOrEqual(4.5);
  });

  it('prints the default note in ink that reads on its paper', () => {
    const { from, to, ink } = noteColors(defaultCardColor('cash', 'cash'));
    expect(contrastRatio(ink, from)).toBeGreaterThanOrEqual(6);
    expect(contrastRatio(ink, to)).toBeGreaterThanOrEqual(6);
    for (const hex of ['#FFFFFF', '#000000', '#F2B93B', '#C7D0DB']) expect(contrastRatio(noteColors(hex).ink, noteColors(hex).to)).toBeGreaterThanOrEqual(6);
  });
});
