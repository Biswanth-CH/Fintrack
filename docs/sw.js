const VERSION = "f0f3bb72";
const PRECACHE = ["./","./manifest.webmanifest","./logo-graph.svg","./icons/graph-192.png","./icons/graph-512.png","./icons/graph-apple-180.png","./assets/AccountDetailPage-JtulPvn2.js","./assets/AccountModals-BS6VaZyh.js","./assets/AccountsPage-BTLJ4BOq.js","./assets/AddAccountPage-BEZd0Evc.js","./assets/AddCardPage-B1nWtniX.js","./assets/AnalyticsPage-rFHkrKnb.js","./assets/AppShell-BJd002VH.js","./assets/BudgetModal-Cnn4dDNe.js","./assets/BudgetsPage-UA-wfaic.js","./assets/CardDetailPage-wWCW6iIG.js","./assets/CardTile-DlWMrRwu.js","./assets/CardsPage-lVnQz9EF.js","./assets/CategoriesPage-DSVekJNF.js","./assets/ClearGoalDialog-Cer-8m94.js","./assets/ColorWheel-Bk0oYuGw.js","./assets/EditCardModal-CprdhbHI.js","./assets/FeedbackPage-DDti5ghw.js","./assets/GoalCard-DkTf3S7i.js","./assets/GoalDetailPage-BsurdsxT.js","./assets/GoalsPage-EU5mY-Sj.js","./assets/LoginPage-vdB_trvF.js","./assets/NotificationSettingsPage-DbJcUur7.js","./assets/NotificationsPage-C5UaFOQs.js","./assets/RecurringPage-C8vucHo1.js","./assets/Ring-C6ny6UfX.js","./assets/ScheduleDetailPage-B9JTwdPX.js","./assets/ScheduleFormPage-BNxXZtq1.js","./assets/ScheduleRow-B16AoRx3.js","./assets/SecurityPage-C55qppSZ.js","./assets/SyncPage-CIBNp_VV.js","./assets/ThemePage-B5OvY7kr.js","./assets/calendar-clock-Bxkrbldp.js","./assets/index-BuC0te8M.css","./assets/index-cFSXhmix.js","./assets/manrope-latin-ext-wght-normal-C-cYlMBm.woff2","./assets/manrope-latin-wght-normal-B6Sd7_ZV.woff2","./assets/react-C58kSzQO.js","./assets/supabase-B0cyXza_.js","./assets/useRecentForAccount-DYgYPN9y.js"];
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
