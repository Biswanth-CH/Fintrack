import { describe, expect, it } from 'vitest';
import { toCloudError } from '../services/cloud/cloudErrors';
import { timeLimit, withTimeout } from './requestTimeout';

const hangs: typeof fetch = (_input, init) => new Promise((_resolve, reject) => init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError'))));

describe('request timeouts', () => {
  it('reports a server that never answers as no connection', async () => {
    const error: unknown = await withTimeout(hangs, () => 10)('https://x.supabase.co/rest/v1/accounts').catch((cause: unknown) => cause);
    expect(toCloudError(error).kind).toBe('network');
    expect((error as Error).name).toBe('AbortError'); // supabase-js retries anything else three times
  });

  it('covers an answer that stops half-way', async () => {
    const stalls: typeof fetch = (_input, init) =>
      Promise.resolve(new Response(new ReadableStream({ start: (stream) => init?.signal?.addEventListener('abort', () => stream.error(new Error('cut'))) })));
    const error: unknown = await withTimeout(stalls, () => 10)('https://x.supabase.co/rest/v1/accounts').catch((cause: unknown) => cause);
    expect(toCloudError(error).kind).toBe('network');
  });

  it('passes answers on unchanged', async () => {
    const answer = await withTimeout(() => Promise.resolve(new Response('[1]', { status: 206, headers: { 'content-range': '0-0/9' } })))('https://x/rest/v1/a');
    expect([answer.status, answer.headers.get('content-range'), await answer.text()]).toEqual([206, '0-0/9', '[1]']);
    expect((await withTimeout(() => Promise.resolve(new Response(null, { status: 204 })))('https://x/rest/v1/a')).status).toBe(204);
  });

  it('gives changes longer than reads, and pictures longest', () => {
    const read = timeLimit('https://x/rest/v1/accounts', 'GET');
    const write = timeLimit('https://x/rest/v1/rpc/save_transaction', 'POST');
    expect(read).toBeLessThan(write);
    expect(timeLimit('https://x/storage/v1/object/fintrack-avatars/u/a.webp', 'POST')).toBeGreaterThan(write);
    expect(timeLimit('https://x/storage/v1/object/sign/fintrack-avatars/u/a.webp', 'POST')).toBe(write);
  });

  it('passes on an answer that has no body, even when the browser hands over an empty one', async () => {
    const empty = { status: 204, statusText: '', headers: new Headers(), body: new ReadableStream(), arrayBuffer: () => Promise.resolve(new ArrayBuffer(0)) } as unknown as Response;
    expect((await withTimeout(() => Promise.resolve(empty))('https://x.test/rest/v1/a')).status).toBe(204);
  });
});
