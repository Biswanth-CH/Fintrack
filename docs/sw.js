const VERSION = "f945b9ff";
const PRECACHE = ["./","./manifest.webmanifest","./logo-graph.svg","./icons/graph-192.png","./icons/graph-512.png","./icons/graph-apple-180.png","./assets/AccountDetailPage-BqcDIFFg.js","./assets/AccountModals-Dz9MFrsJ.js","./assets/AccountsPage-lQGME9tE.js","./assets/AddAccountPage-CzsSpvHl.js","./assets/AddCardPage-DS4pKzOj.js","./assets/AnalyticsPage-CviCo5kl.js","./assets/AppShell-DKgYLd-g.js","./assets/BudgetModal-FrJlG-Es.js","./assets/BudgetsPage-wJ1JWvJq.js","./assets/CardDetailPage-CYYvfazs.js","./assets/CardTile-D2A6p9HB.js","./assets/CardsPage-DCNgP6XD.js","./assets/CategoriesPage-DCNCD1yi.js","./assets/ClearGoalDialog-CVt1-pZ1.js","./assets/ColorWheel-Bk0oYuGw.js","./assets/EditCardModal-B5qtTDwW.js","./assets/FeedbackPage-DC1KCE3V.js","./assets/FormFooter-BvwAZMno.js","./assets/GoalCard-GX14fUYC.js","./assets/GoalDetailPage-Don7bA4K.js","./assets/GoalsPage-Da3AYDOX.js","./assets/LoginPage-B371nMfS.js","./assets/NotificationSettingsPage-8Ssiz_6H.js","./assets/NotificationsPage-DKUnIKfC.js","./assets/Piggy-DUDIV8DZ.js","./assets/RecurringPage-IWdAqUJc.js","./assets/ScheduleDetailPage-D0xdtWIi.js","./assets/ScheduleFormPage-2dkDROvx.js","./assets/ScheduleRow-BYOS6-VN.js","./assets/SecurityPage-CVYNAXct.js","./assets/SyncPage-sy6ryO64.js","./assets/ThemePage-SCjsFlTj.js","./assets/calendar-clock-2acnkzx-.js","./assets/index-80B8C94O.css","./assets/index-CnxCW9_3.js","./assets/manrope-latin-ext-wght-normal-C-cYlMBm.woff2","./assets/manrope-latin-wght-normal-B6Sd7_ZV.woff2","./assets/react-C58kSzQO.js","./assets/supabase-B0cyXza_.js","./assets/turn-BzbWdwkw.js","./assets/useRecentForAccount-DUcdEgOn.js"];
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
