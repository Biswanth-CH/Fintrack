import { describe, expect, it } from 'vitest';
import { refuse } from './shake';

describe('refuse', () => {
  it('hands back what it was given, wrong or not', () => {
    const errors = { name: 'Enter a name.' };
    expect(refuse(errors)).toBe(errors);
    expect(refuse('Too long')).toBe('Too long');
    expect(refuse(null)).toBeNull();
    expect(refuse({})).toEqual({});
  });
});
