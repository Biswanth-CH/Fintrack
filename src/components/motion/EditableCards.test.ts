import { describe, expect, it } from 'vitest';
import { pairedIds } from './EditableCards';

describe('cards that share a row', () => {
  it('pairs neighbours that both may take half a row, two at a time', () => {
    const cards = [{ id: 'a' }, { id: 'b', half: true }, { id: 'c', half: true }, { id: 'd', half: true }, { id: 'e' }, { id: 'f', half: true }];
    expect([...pairedIds(cards)]).toEqual(['b', 'c']);
  });
});
