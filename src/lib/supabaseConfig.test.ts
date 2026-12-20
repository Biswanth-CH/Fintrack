import { describe, expect, it } from 'vitest';
import { validateSupabaseConfig } from './supabaseConfig';

const fakeJwt = (role: string) => `x.${btoa(JSON.stringify({ role })).replace(/=+$/, '')}.y`;

describe('Supabase config (never ship a secret key)', () => {
  it('accepts an https URL and a publishable key', () => {
    expect(validateSupabaseConfig('https://abc.supabase.co/', 'sb_publishable_123')).toEqual({ ok: true, config: { url: 'https://abc.supabase.co', publishableKey: 'sb_publishable_123' } });
  });

  it('reports missing values', () => {
    const result = validateSupabaseConfig(undefined, '');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.problems).toHaveLength(2);
  });

  it('refuses secret and service-role keys', () => {
    expect(validateSupabaseConfig('https://abc.supabase.co', 'sb_secret_123').ok).toBe(false);
    expect(validateSupabaseConfig('https://abc.supabase.co', fakeJwt('service_role')).ok).toBe(false);
    expect(validateSupabaseConfig('https://abc.supabase.co', fakeJwt('anon')).ok).toBe(true);
  });

  it('requires https except for local development', () => {
    expect(validateSupabaseConfig('http://abc.supabase.co', 'sb_publishable_1').ok).toBe(false);
    expect(validateSupabaseConfig('http://127.0.0.1:54321', 'sb_publishable_1').ok).toBe(true);
  });
});
