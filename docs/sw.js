const VERSION = "e5792629";
const PRECACHE = ["./","./manifest.webmanifest","./logo-graph.svg","./icons/graph-192.png","./icons/graph-512.png","./icons/graph-apple-180.png","./assets/AccountDetailPage-BZpP-Kbu.js","./assets/AccountModals-BLF6AzOB.js","./assets/AccountsPage-Dhf-XsjA.js","./assets/AddAccountPage-O3ATZYvC.js","./assets/AddCardPage-BAK9oi-J.js","./assets/AnalyticsPage-URT32WJh.js","./assets/AppShell-OpAM80FY.js","./assets/BudgetModal-D1CQn4Ng.js","./assets/BudgetsPage-Bm1Pa2wC.js","./assets/CardDetailPage-DZRmoPdo.js","./assets/CardTile-DsYTBlZz.js","./assets/CardsPage-CjIeA4zT.js","./assets/CategoriesPage-k6b-xSYI.js","./assets/ClearGoalDialog-CGTFtI5m.js","./assets/ColorWheel-Bk0oYuGw.js","./assets/DeleteAccountPage-C5WONqSJ.js","./assets/EditCardModal-dY8q5nTY.js","./assets/FeedbackPage-ADeWa5xy.js","./assets/FormFooter-BvwAZMno.js","./assets/GoalCard-BR5HIFjK.js","./assets/GoalDetailPage-B67dDLIk.js","./assets/GoalsPage-DNciEFzb.js","./assets/LoginPage-B41Xw2NN.js","./assets/NotificationSettingsPage-dTZl9rL8.js","./assets/NotificationsPage-DBwvS1Nh.js","./assets/Piggy-DWrrJzcf.js","./assets/RecurringPage-C4DawY8x.js","./assets/ResetPage-DjCFN40u.js","./assets/ScheduleDetailPage-C_sXoqiH.js","./assets/ScheduleFormPage-UzsPfbh_.js","./assets/ScheduleRow-pYoJCuCp.js","./assets/SecurityPage-Vzt57DcK.js","./assets/SyncPage-DFnmQlDr.js","./assets/ThemePage-Clwy3QgY.js","./assets/TransactionSettingsPage-D7pGMTmD.js","./assets/calendar-clock-CZ8p6QXu.js","./assets/index-DXbvhujg.css","./assets/index-qXZx7MP7.js","./assets/manrope-latin-ext-wght-normal-C-cYlMBm.woff2","./assets/manrope-latin-wght-normal-B6Sd7_ZV.woff2","./assets/react-C58kSzQO.js","./assets/supabase-B0cyXza_.js","./assets/turn-D6GKdchj.js","./assets/useRecentForAccount-Gn81hOsz.js"];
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
