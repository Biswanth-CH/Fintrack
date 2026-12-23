const VERSION = "b83f1a67";
const PRECACHE = ["./","./manifest.webmanifest","./logo-graph.svg","./icons/graph-192.png","./icons/graph-512.png","./icons/graph-apple-180.png","./assets/AccountDetailPage-BAU9mQOO.js","./assets/AccountModals-h2znriRJ.js","./assets/AccountsPage-VdhjqsGf.js","./assets/AddAccountPage-DJEnhBY7.js","./assets/AddCardPage-BNYmDv88.js","./assets/AnalyticsPage-UIsMylsb.js","./assets/AppShell-DDGa1VCl.js","./assets/BudgetModal-DbBbkVAQ.js","./assets/BudgetsPage-BeVbkMUe.js","./assets/CardDetailPage-pwYyVN5w.js","./assets/CardTile-BskL-aQ8.js","./assets/CardsPage-DS3JHeET.js","./assets/CategoriesPage-fhG_yKUv.js","./assets/ClearGoalDialog-DkRXGYZC.js","./assets/ColorWheel-Bk0oYuGw.js","./assets/EditCardModal-rTaJRvOF.js","./assets/FeedbackPage-D-sV94GZ.js","./assets/GoalCard-BTsAOUYN.js","./assets/GoalDetailPage-DF3p4jfU.js","./assets/GoalsPage-CBY3sFGZ.js","./assets/LoginPage-bHWZsc2h.js","./assets/NotificationSettingsPage-Dw7JyNgN.js","./assets/NotificationsPage-C0_LMgP2.js","./assets/RecurringPage-D9upDjcw.js","./assets/Ring-CHPWFbBB.js","./assets/ScheduleDetailPage-DDrh1ubd.js","./assets/ScheduleFormPage-CTBC8kX5.js","./assets/ScheduleRow-CSV4D-Sa.js","./assets/SecurityPage-uC9vjJ9a.js","./assets/SyncPage-Dtuf82qo.js","./assets/ThemePage-BRQHYd8Z.js","./assets/calendar-clock-FN5W0xjJ.js","./assets/index-BF_tFL_W.js","./assets/index-UvYOZvtK.css","./assets/manrope-latin-ext-wght-normal-C-cYlMBm.woff2","./assets/manrope-latin-wght-normal-B6Sd7_ZV.woff2","./assets/react-C58kSzQO.js","./assets/supabase-B0cyXza_.js","./assets/useRecentForAccount-C8R2o6Jf.js"];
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
