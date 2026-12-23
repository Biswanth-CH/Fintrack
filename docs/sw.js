const VERSION = "53d962fd";
const PRECACHE = ["./","./manifest.webmanifest","./logo-graph.svg","./icons/graph-192.png","./icons/graph-512.png","./icons/graph-apple-180.png","./assets/AccountDetailPage-BWic6xmQ.js","./assets/AccountModals-BKOig4nk.js","./assets/AccountsPage-momvK29P.js","./assets/AddAccountPage-6-65FHJ7.js","./assets/AddCardPage-_GJ_LqG1.js","./assets/AnalyticsPage-DMg2JdoE.js","./assets/AppShell-RdawHcn4.js","./assets/BudgetModal-DnaMmZp7.js","./assets/BudgetsPage-dmMf6xwE.js","./assets/CardDetailPage-2ZLIeKko.js","./assets/CardTile-D9IMI_3Y.js","./assets/CardsPage-BM-qdc8W.js","./assets/CategoriesPage-ehVUIoDB.js","./assets/ColorWheel-Bk0oYuGw.js","./assets/DeleteCategoryDialog-BiEnscz3.js","./assets/EditCardModal-B21Z6qrc.js","./assets/FeedbackPage-Bw8lZVmY.js","./assets/GoalCard-DmEDtG_g.js","./assets/GoalDetailPage-kJ9_WRbC.js","./assets/GoalsPage-ag8aJvgd.js","./assets/NotificationSettingsPage-CQMdrR_-.js","./assets/NotificationsPage-BHgSJfU0.js","./assets/RecurringPage-B_ccRD-W.js","./assets/Ring-DJSEitTD.js","./assets/ScheduleDetailPage-BrXLCE3h.js","./assets/ScheduleFormPage-DHnDXfDm.js","./assets/ScheduleRow-Bn6hsLQx.js","./assets/SecurityPage-DQ-Dke4L.js","./assets/SyncPage-DvRpom3E.js","./assets/ThemePage-Cl4uDHBX.js","./assets/calendar-clock-BXNKypeW.js","./assets/index-CLKl_2J2.js","./assets/index-D2J7Uf8I.css","./assets/manrope-latin-ext-wght-normal-C-cYlMBm.woff2","./assets/manrope-latin-wght-normal-B6Sd7_ZV.woff2","./assets/react-C58kSzQO.js","./assets/supabase-B0cyXza_.js","./assets/useRecentForAccount-TzTZrPnA.js"];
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
