/**
 * Stands in for @supabase/realtime-js, which supabase-js always loads (see `alias` in vite.config.ts).
 * FinTrack has no live channels, so its websocket client was download and start-up time for nothing.
 * To use channels one day, remove the alias.
 */
export class RealtimeClient {
  /** supabase-js passes every new token on; there is no socket to give it to. */
  setAuth(): Promise<void> {
    return Promise.resolve();
  }

  getChannels(): [] {
    return [];
  }

  removeChannel(): Promise<'ok'> {
    return Promise.resolve('ok');
  }

  removeAllChannels(): Promise<[]> {
    return Promise.resolve([]);
  }

  channel(): never {
    throw new Error('Realtime is left out of this build. See src/lib/noRealtime.ts.');
  }
}
