import { isWriteRequest } from './pendingWrites';

/** How long the server may take before a request counts as "no connection". */
const READ_MS = 20_000;
/** Longer, because giving up on a change that did arrive means sending it again (each carries an id that makes that safe). */
const WRITE_MS = 30_000;
/** Pictures are files, slow to send on a weak connection. */
const FILE_MS = 90_000;

export function timeLimit(url: string, method: string | undefined): number {
  if (/\/storage\/v1\/object\/(?!sign\/)/.test(url)) return FILE_MS;
  return isWriteRequest(method) ? WRITE_MS : READ_MS;
}

/** What a lost connection looks like. Named AbortError so supabase-js doesn't wait through it three more times. */
function noAnswer(): Error {
  const error = new TypeError('Failed to fetch');
  error.name = 'AbortError';
  return error;
}

/** `fetch` that gives up when the whole answer hasn't arrived in time, so nothing waits forever. */
export function withTimeout(request: typeof fetch, limit = timeLimit): typeof fetch {
  return async (input, init) => {
    const url = input instanceof Request ? input.url : String(input);
    const stop = new AbortController();
    const outer = init?.signal ?? (input instanceof Request ? input.signal : null);
    const forward = () => stop.abort(outer?.reason);
    if (outer?.aborted) forward();
    outer?.addEventListener('abort', forward);
    let late = false;
    const timer = setTimeout(() => {
      late = true;
      stop.abort();
    }, limit(url, init?.method ?? (input instanceof Request ? input.method : 'GET')));
    try {
      const response = await request(input, { ...init, signal: stop.signal });
      // The body can stall too: it is read within the same time limit. "Done, nothing to say" answers may not carry one.
      const body = await response.arrayBuffer();
      return new Response([204, 205, 304].includes(response.status) ? null : body, { status: response.status, statusText: response.statusText, headers: response.headers });
    } catch (error) {
      throw late ? noAnswer() : error;
    } finally {
      clearTimeout(timer);
      outer?.removeEventListener('abort', forward);
    }
  };
}
