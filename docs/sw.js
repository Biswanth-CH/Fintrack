const VERSION = "a2f0eb96";
const PRECACHE = ["./","./manifest.webmanifest","./favicon.svg","./icons/icon-192.png","./icons/icon-512.png","./icons/apple-touch-icon.png","./assets/AccountDetailPage-CPfRtI2D.js","./assets/AccountModals-Dznr1Mwg.js","./assets/AccountsPage-CWoWIIUx.js","./assets/AddAccountPage-D_ldtuW0.js","./assets/AddCardPage-CRT66EWX.js","./assets/AnalyticsPage-BHMQQUc5.js","./assets/BudgetModal-BoHO9K1d.js","./assets/BudgetsPage-0yWOA9mB.js","./assets/CardDetailPage-DggvEplE.js","./assets/CardTile-BqEHexV2.js","./assets/CardsPage-DoXDRyNC.js","./assets/CategoriesPage-BnLFNVUn.js","./assets/DeleteCategoryDialog-B71lWeeI.js","./assets/EditCardModal-ComogtD7.js","./assets/GoalCard-DSmoGNo7.js","./assets/GoalDetailPage-B6R8pRi8.js","./assets/GoalsPage-C0R68ptE.js","./assets/NotificationsPage-0vgJfILS.js","./assets/RecurringPage-DroWzYf2.js","./assets/ScheduleDetailPage-DI-GKb6-.js","./assets/ScheduleFormPage-CbqsCUfx.js","./assets/ScheduleRow-CywX1MQ3.js","./assets/analytics-Dw2u7Xpe.js","./assets/icons-B8EeaVwQ.js","./assets/index-G42hBNHr.js","./assets/index-VWYnJLw9.css","./assets/react-C58kSzQO.js","./assets/supabase-BrMsc3Or.js","./assets/useRecentForAccount-DAd4Hxet.js"];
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
