const VERSION = "0ed6ba5f";
const PRECACHE = ["./","./manifest.webmanifest","./logo-graph.svg","./icons/graph-192.png","./icons/graph-512.png","./icons/graph-apple-180.png","./assets/AccountDetailPage-JHZoaN1t.js","./assets/AccountModals-DRc40-m5.js","./assets/AccountsPage-62uuFl7l.js","./assets/AddAccountPage-DCL_KKFK.js","./assets/AddCardPage-vSpQSK2Z.js","./assets/AnalyticsPage-CKw5XsK2.js","./assets/AppShell-DiPqvb3C.js","./assets/BudgetModal-B7Q8kFpl.js","./assets/BudgetsPage-BuZTfAPi.js","./assets/CardDetailPage-BT80aevL.js","./assets/CardTile-TSmpEUvn.js","./assets/CardsPage-DCvex-xN.js","./assets/CategoriesPage-CMXJlw-A.js","./assets/ClearGoalDialog-y95d_ncS.js","./assets/ColorWheel-Bk0oYuGw.js","./assets/EditCardModal-DsSnZ11p.js","./assets/FeedbackPage-kRUkBy6D.js","./assets/FormFooter-BvwAZMno.js","./assets/GoalCard-B0TBDtxr.js","./assets/GoalDetailPage-_g3yw6Ru.js","./assets/GoalsPage-D8ZYXq3J.js","./assets/LoginPage-DQkmzNbH.js","./assets/NotificationSettingsPage-DEQNXod6.js","./assets/NotificationsPage-WrMl3RYt.js","./assets/Piggy-BQ3k201s.js","./assets/RecurringPage-C77bwYEN.js","./assets/ScheduleDetailPage-lJCSdiC1.js","./assets/ScheduleFormPage-D8jqgU8a.js","./assets/ScheduleRow-BpIJOPI0.js","./assets/SecurityPage-DFixSDGx.js","./assets/SyncPage-CeuY9XM8.js","./assets/ThemePage-CBTK95uy.js","./assets/calendar-clock-vW4FJATc.js","./assets/index-Djx0f__h.css","./assets/index-QWdOcmHL.js","./assets/manrope-latin-ext-wght-normal-C-cYlMBm.woff2","./assets/manrope-latin-wght-normal-B6Sd7_ZV.woff2","./assets/react-C58kSzQO.js","./assets/supabase-B0cyXza_.js","./assets/turn-tXFa7-m8.js","./assets/useRecentForAccount-Dz7A4ZmO.js"];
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
