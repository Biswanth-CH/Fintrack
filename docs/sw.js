const VERSION = "333dc7e2";
const PRECACHE = ["./","./manifest.webmanifest","./favicon.svg","./icons/icon-192.png","./icons/icon-512.png","./icons/apple-touch-icon.png","./assets/AccountDetailPage-D4axl6t9.js","./assets/AccountModals-A-NmV3VD.js","./assets/AccountsPage-swv9edQM.js","./assets/AddAccountPage-Cn-YvzF_.js","./assets/AddCardPage-DhUJPnw1.js","./assets/AnalyticsPage-DKlIBOx3.js","./assets/BudgetModal-CEC5T4jR.js","./assets/BudgetsPage-02oLHHgf.js","./assets/CardDetailPage-DPFP7Y3v.js","./assets/CardTile-CSlbWAwx.js","./assets/CardsPage-nHw13WRU.js","./assets/CategoriesPage-DptXyP5S.js","./assets/DeleteCategoryDialog-V3diQVLW.js","./assets/EditCardModal-tRL3NL10.js","./assets/GoalCard-CSuJnibS.js","./assets/GoalDetailPage-mJrd54nv.js","./assets/GoalsPage-BtvnsE7I.js","./assets/NotificationsPage-DPcHrfpd.js","./assets/RecurringPage-DpKn4Aky.js","./assets/Ring-B7XjUvL3.js","./assets/ScheduleDetailPage-3ZYpMk2_.js","./assets/ScheduleFormPage-CrdDtjeU.js","./assets/ScheduleRow-CAA3eZVd.js","./assets/analytics-BEOLqzS0.js","./assets/icons-6dv09Ag6.js","./assets/index-5EDFviq6.js","./assets/index-CMM2iYJH.css","./assets/manrope-latin-ext-wght-normal-C-cYlMBm.woff2","./assets/manrope-latin-wght-normal-B6Sd7_ZV.woff2","./assets/react-C58kSzQO.js","./assets/supabase-BrMsc3Or.js","./assets/useRecentForAccount-B9WK5_BM.js"];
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
