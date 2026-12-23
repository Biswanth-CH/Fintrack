import { describe, expect, it, vi } from 'vitest';
import { bindRequests, sessionFetch } from './sessionFetch';

const REFRESH = 'https://x.supabase.co/auth/v1/token?grant_type=refresh_token';
const answer = (status: number, body: string) => vi.fn(() => Promise.resolve(new Response(body, { status }))) as unknown as typeof fetch;

describe('staying signed in', () => {
  it('treats a busy, broken or hijacked connection as offline, not as a logout', async () => {
    for (const [status, body] of [[429, '{"code":"over_request_rate_limit"}'], [500, '{"code":"unexpected_failure"}'], [403, '<html>Wi-Fi login</html>'], [400, 'nope']] as const) {
      await expect(sessionFetch('key', () => null, answer(status, body))(REFRESH, { method: 'POST' })).rejects.toThrow('Failed to fetch');
    }
  });

  it('passes on a clear refusal and every success', async () => {
    expect((await sessionFetch('key', () => null, answer(400, '{"code":"refresh_token_not_found"}'))(REFRESH, { method: 'POST' })).status).toBe(400);
    expect((await sessionFetch('key', () => null, answer(200, '{}'))(REFRESH, { method: 'POST' })).status).toBe(200);
  });

  it('never sends one login’s request with another login’s token', async () => {
    const request = answer(200, '[]');
    const token = (id: string) => ({ headers: { Authorization: `Bearer h.${btoa(JSON.stringify({ sub: id }))}.s` } });
    bindRequests('asha');
    await expect(sessionFetch('key', () => ({}), request)('https://x.supabase.co/rest/v1/accounts', token('ravi'))).rejects.toThrow('Failed to fetch');
    expect((await sessionFetch('key', () => ({}), request)('https://x.supabase.co/rest/v1/accounts', token('asha'))).status).toBe(200);
    bindRequests(null);
  });

  it('never asks for data without the person’s own token while they are signed in', async () => {
    const request = answer(200, '[]');
    const url = 'https://x.supabase.co/rest/v1/accounts';
    await expect(sessionFetch('key', () => ({ id: 'a' }), request)(url, { headers: { Authorization: 'Bearer key' } })).rejects.toThrow('Failed to fetch');
    expect(request).not.toHaveBeenCalled();
    expect((await sessionFetch('key', () => ({ id: 'a' }), request)(url, { headers: { Authorization: 'Bearer own' } })).status).toBe(200);
  });
});
