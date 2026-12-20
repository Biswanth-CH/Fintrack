import { describe, expect, it } from 'vitest';
import { buildVersion, precacheList, serviceWorkerSource } from './serviceWorker';

describe('service worker build', () => {
  it('versions change with the built files', () => {
    expect(buildVersion(['a.js'])).not.toBe(buildVersion(['b.js']));
    expect(buildVersion(['a.js'])).toMatch(/^[0-9a-f]{8}$/);
  });

  it('precaches the shell and hashed assets, not index.html / sw.js / maps', () => {
    expect(precacheList(['assets/x.js', 'assets/x.js.map', 'index.html', 'sw.js'], ['./manifest.webmanifest'])).toEqual(['./', './manifest.webmanifest', './assets/x.js']);
  });

  it('uses FinTrack cache names and never caches other origins (Supabase data)', () => {
    const source = serviceWorkerSource('deadbeef', ['./']);
    expect(source).toContain('fintrack-shell-');
    expect(source).not.toMatch(/gymtrack/i);
    expect(source).toContain('if (url.origin !== self.location.origin) return;');
    expect(source).toContain("if (request.method !== 'GET') return;");
  });
});
