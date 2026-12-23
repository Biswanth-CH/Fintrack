const VERSION = "2fb9c3f6";
const PRECACHE = ["./","./manifest.webmanifest","./favicon.svg","./icons/icon-192.png","./icons/icon-512.png","./icons/apple-touch-icon.png","./assets/AccountDetailPage-DUkZAmYa.js","./assets/AccountsPage-CvjrCR54.js","./assets/AddAccountPage-xSDSzcqu.js","./assets/AddCardPage-DvmNrrjf.js","./assets/AnalyticsPage-2WD8Rkxf.js","./assets/BudgetsPage-KVuUywjk.js","./assets/CardDetailPage-CXnyjObi.js","./assets/CardsPage-CesJ5-sj.js","./assets/GoalDetailPage-DT9-SPUI.js","./assets/GoalModal-BLZHllS_.js","./assets/GoalsPage-CfcAETsL.js","./assets/NotificationsPage-ByvvhJlL.js","./assets/RecurringPage-DxTxMmJ4.js","./assets/ScheduleDetailPage-hi896T9l.js","./assets/ScheduleFormPage-B2G8os_Q.js","./assets/icons-B4OaogwK.js","./assets/index-BHfScz_R.js","./assets/index-CUwoSyn-.css","./assets/react-C58kSzQO.js","./assets/supabase-BrMsc3Or.js","./assets/useRecentForAccount-KPooRncy.js"];
const SHELL_CACHE = `fintrack-shell-${VERSION}`;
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
