const VERSION = "27463968";
const PRECACHE = ["./","./manifest.webmanifest","./logo-graph.svg","./icons/graph-192.png","./icons/graph-512.png","./icons/graph-apple-180.png","./assets/AccountDetailPage-wTup3rrQ.js","./assets/AccountModals-BYEYp3K7.js","./assets/AccountsPage-Chg8YheM.js","./assets/AddAccountPage-eOLhRLdm.js","./assets/AddCardPage-DMQoHKC7.js","./assets/AnalyticsPage-DbtQF2Ed.js","./assets/AppShell-CQnimtem.js","./assets/BudgetModal-DimIHzhi.js","./assets/BudgetsPage-BrWEqrBt.js","./assets/CardDetailPage-CJ2d26FM.js","./assets/CardTile-QQlhK44v.js","./assets/CardsPage-fCJRS_DF.js","./assets/CategoriesPage-CHFr44yB.js","./assets/ClearGoalDialog-djwvbgOm.js","./assets/ColorWheel-Bk0oYuGw.js","./assets/EditCardModal-B6cN4-ZN.js","./assets/FeedbackPage-Coo0uXHe.js","./assets/FormFooter-BvwAZMno.js","./assets/GoalCard-r1cJrEI5.js","./assets/GoalDetailPage-CGXRcrRj.js","./assets/GoalsPage-Dt4VHheN.js","./assets/LoginPage-vKXlPQWT.js","./assets/NotificationSettingsPage-DlTWhVad.js","./assets/NotificationsPage-BiQ9baQy.js","./assets/Piggy-ybDRHDNs.js","./assets/RecurringPage-CBm9XHd3.js","./assets/ScheduleDetailPage-D40IAYA7.js","./assets/ScheduleFormPage-Bxxlm6fF.js","./assets/ScheduleRow-BtgFnfZ9.js","./assets/SecurityPage-C1JHoAp3.js","./assets/SyncPage-D992P_87.js","./assets/ThemePage-X5VjsyhK.js","./assets/calendar-clock-DvjqtdsU.js","./assets/index-BW95Lz-J.js","./assets/index-Dh13BMVo.css","./assets/manrope-latin-ext-wght-normal-C-cYlMBm.woff2","./assets/manrope-latin-wght-normal-B6Sd7_ZV.woff2","./assets/react-C58kSzQO.js","./assets/supabase-B0cyXza_.js","./assets/turn-Bc4VzHbK.js","./assets/useRecentForAccount-DzBHIe5j.js"];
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
