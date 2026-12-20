/**
 * FinTrack service worker source (adapted from GymTrack). vite.config.ts turns this into dist/sw.js at build
 * time with the exact list of built files and a version derived from them (no dependency).
 *
 * Rules of the generated worker:
 *  - Only GET requests to this site's own origin are handled. Supabase (data, signed image URLs,
 *    auth) and other sites are never touched or cached by it, so private data stays out.
 *  - Built files (hashed names) are cached at install and served cache-first.
 *  - Page loads are network-first with the cached app shell as the offline fallback.
 *  - A new version waits until the app sends SKIP_WAITING (after the user taps Update).
 */

/** Small, stable 32-bit FNV-1a hash (hex) of the built file list = the worker version. */
export function buildVersion(files: readonly string[]): string {
  let hash = 0x811c9dc5;
  for (const char of files.join('|')) {
    hash ^= char.charCodeAt(0);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

/** Files to cache at install: the app shell, the given static files and every built file. */
export function precacheList(builtFiles: readonly string[], staticFiles: readonly string[]): string[] {
  const built = [...builtFiles].filter((file) => !file.endsWith('.map') && file !== 'index.html' && file !== 'sw.js').sort();
  return ['./', ...staticFiles, ...built.map((file) => `./${file}`)];
}

export function serviceWorkerSource(version: string, precache: readonly string[]): string {
  return `const VERSION = ${JSON.stringify(version)};
const PRECACHE = ${JSON.stringify(precache)};
const SHELL_CACHE = \`fintrack-shell-\${VERSION}\`;
const RUNTIME_CACHE = 'fintrack-runtime-v1';
const RUNTIME_MAX_ENTRIES = 120;

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(SHELL_CACHE).then((cache) => cache.addAll(PRECACHE)));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith('fintrack-shell-') && key !== SHELL_CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

async function trimRuntimeCache() {
  const cache = await caches.open(RUNTIME_CACHE);
  const keys = await cache.keys();
  for (let index = 0; index < keys.length - RUNTIME_MAX_ENTRIES; index += 1) await cache.delete(keys[index]);
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return; // Supabase and other origins: never cached here (private data)
  if (url.pathname.endsWith('/sw.js')) return;

  // Page loads: fresh when online, the cached shell when offline.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            void caches.open(SHELL_CACHE).then((cache) => cache.put('./', copy));
          }
          return response;
        })
        .catch(() => caches.match('./', { cacheName: SHELL_CACHE }).then((cached) => cached || caches.match(request))),
    );
    return;
  }

  // Built files and other same-origin files: cache first, then network (and remember it).
  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request).then((response) => {
        if (response.ok && response.type === 'basic') {
          const copy = response.clone();
          void caches
            .open(RUNTIME_CACHE)
            .then((cache) => cache.put(request, copy))
            .then(trimRuntimeCache);
        }
        return response;
      });
    }),
  );
});
`;
}
