const VERSION = "0ec1afbd";
const PRECACHE = ["./","./manifest.webmanifest","./favicon.svg","./icons/icon-192.png","./icons/icon-512.png","./icons/apple-touch-icon.png","./assets/AccountDetailPage-BTjYyXCO.js","./assets/AccountModals-Bcfnyf4W.js","./assets/AccountsPage-g9_LA6ej.js","./assets/AddAccountPage-CzFtGR0X.js","./assets/AddCardPage-CH9DitS3.js","./assets/AnalyticsPage-CPa0UhaT.js","./assets/AppShell-UaKmXymp.js","./assets/BudgetModal-qp4SZ2em.js","./assets/BudgetsPage-6sWJV60_.js","./assets/CardDetailPage-BtGV-tqr.js","./assets/CardTile-DgAyJcPP.js","./assets/CardsPage-Cm8Wuqhe.js","./assets/CategoriesPage-D89oMdqv.js","./assets/ColorWheel-Bk0oYuGw.js","./assets/DeleteCategoryDialog-9ZM47W4K.js","./assets/EditCardModal-DgwvGuDM.js","./assets/FeedbackPage-ClVlTtMW.js","./assets/GoalCard-gHM84IO6.js","./assets/GoalDetailPage-B7y7kjdx.js","./assets/GoalsPage-X-VZkyK7.js","./assets/NotificationSettingsPage-zVyB87o-.js","./assets/NotificationsPage-BIbR79yo.js","./assets/RecurringPage-BTK529N6.js","./assets/Ring-87Ehoj8F.js","./assets/ScheduleDetailPage-BUJBJuPC.js","./assets/ScheduleFormPage-BznFUrwP.js","./assets/ScheduleRow-BdGd1wuZ.js","./assets/SecurityPage-DPTc0IV1.js","./assets/SyncPage-DWWDok-E.js","./assets/ThemePage-DfzBgZOe.js","./assets/calendar-clock-CFQwddc-.js","./assets/index-D-NQfNw-.css","./assets/index-y3mjvjPJ.js","./assets/manrope-latin-ext-wght-normal-C-cYlMBm.woff2","./assets/manrope-latin-wght-normal-B6Sd7_ZV.woff2","./assets/react-C58kSzQO.js","./assets/supabase-B0cyXza_.js","./assets/useRecentForAccount-ClhSuHi4.js"];
const SHELL_CACHE = `fintrack-shell-${VERSION}`;
const RUNTIME_CACHE = 'fintrack-runtime-v1';
const RUNTIME_MAX_ENTRIES = 120;

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(SHELL_CACHE).then((cache) => cache.addAll(PRECACHE.map((file) => new Request(file, { cache: 'reload' })))));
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

  // Page loads: this version's own shell. A newer version is offered by the app itself.
  if (request.mode === 'navigate') {
    event.respondWith(caches.match('./', { cacheName: SHELL_CACHE }).then((cached) => cached || fetch(request)));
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
