const VERSION = "0769d85f";
const PRECACHE = ["./","./manifest.webmanifest","./logo-graph.svg","./icons/graph-192.png","./icons/graph-512.png","./icons/graph-apple-180.png","./assets/AccountDetailPage-D50Nzh2L.js","./assets/AccountModals-4clWG7L6.js","./assets/AccountsPage-waCYGkjO.js","./assets/AddAccountPage-EJv7o3jk.js","./assets/AddCardPage-KWjgbRvL.js","./assets/AnalyticsPage-BpY_MSFU.js","./assets/AppShell-DXq3YAF-.js","./assets/BudgetModal-BsDADOJC.js","./assets/BudgetsPage-CJAZnh1j.js","./assets/CardDetailPage-D6TGJnDM.js","./assets/CardTile-YhiNnfft.js","./assets/CardsPage-DSJHSbts.js","./assets/CategoriesPage-DErCLLBo.js","./assets/ClearGoalDialog-DvzZOkay.js","./assets/ColorWheel-Bk0oYuGw.js","./assets/EditCardModal-DzXeZYta.js","./assets/FeedbackPage-CosLfZKW.js","./assets/FormFooter-BvwAZMno.js","./assets/GoalCard-DHVGRqbq.js","./assets/GoalDetailPage-nYzneFD6.js","./assets/GoalsPage-C1uk9pVZ.js","./assets/LoginPage-Dg_xa-K9.js","./assets/NotificationSettingsPage-B5HcCnHi.js","./assets/NotificationsPage-D3n_TpuS.js","./assets/Piggy-DmTU1TgN.js","./assets/RecurringPage-B2WP7AUF.js","./assets/ScheduleDetailPage-CYliwzmF.js","./assets/ScheduleFormPage-BK54BiJD.js","./assets/ScheduleRow-C76eDsSe.js","./assets/SecurityPage-npNF3lOP.js","./assets/SyncPage-Ch0wRUjs.js","./assets/ThemePage-CK5gOo__.js","./assets/calendar-clock-Bdd7QFYg.js","./assets/index-C_tj4j5G.js","./assets/index-Djx0f__h.css","./assets/manrope-latin-ext-wght-normal-C-cYlMBm.woff2","./assets/manrope-latin-wght-normal-B6Sd7_ZV.woff2","./assets/react-C58kSzQO.js","./assets/supabase-B0cyXza_.js","./assets/turn-C2jTOUOH.js","./assets/useRecentForAccount-SoGBDaJi.js"];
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
