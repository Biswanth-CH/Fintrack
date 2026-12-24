const VERSION = "aeee17bf";
const PRECACHE = ["./","./manifest.webmanifest","./logo-graph.svg","./icons/graph-192.png","./icons/graph-512.png","./icons/graph-apple-180.png","./assets/AccountDetailPage-EvJ94wgK.js","./assets/AccountModals-Cy_fOkBE.js","./assets/AccountsPage-pPRHEhTV.js","./assets/AddAccountPage-BRQ0McLU.js","./assets/AddCardPage-DmJTwT-I.js","./assets/AnalyticsPage-BgUGmhLp.js","./assets/AppShell-DWsScMEe.js","./assets/BudgetModal-CAe2iDWU.js","./assets/BudgetsPage-DpoTvMVD.js","./assets/CardDetailPage-D_RT_Zrj.js","./assets/CardTile-BdgwuoJ5.js","./assets/CardsPage-BU_wLyLv.js","./assets/CategoriesPage-DoR6HDlL.js","./assets/ClearGoalDialog-C4uIOMTm.js","./assets/ColorWheel-Bk0oYuGw.js","./assets/EditCardModal-D89VH0hg.js","./assets/FeedbackPage-BdJgAJBf.js","./assets/FormFooter-BvwAZMno.js","./assets/GoalCard-Dv3ZHXt-.js","./assets/GoalDetailPage-0g1WYkZV.js","./assets/GoalsPage-B2F5hR-b.js","./assets/LoginPage-BQ_h2ssU.js","./assets/NotificationSettingsPage-UZSraNYV.js","./assets/NotificationsPage-Dzo9MdLH.js","./assets/Piggy-51WURCxq.js","./assets/RecurringPage-C9Nu8VtL.js","./assets/ScheduleDetailPage-BhlXSWqx.js","./assets/ScheduleFormPage-0F1gUSlP.js","./assets/ScheduleRow-Yvi2JjNH.js","./assets/SecurityPage-DvZR4_Py.js","./assets/SyncPage-DJ_hZGfU.js","./assets/ThemePage-CIC9ichp.js","./assets/calendar-clock-B4t8Z6Dn.js","./assets/index-B27d-egk.css","./assets/index-BI2qYOSW.js","./assets/manrope-latin-ext-wght-normal-C-cYlMBm.woff2","./assets/manrope-latin-wght-normal-B6Sd7_ZV.woff2","./assets/react-C58kSzQO.js","./assets/supabase-B0cyXza_.js","./assets/turn-Cn8MHfnS.js","./assets/useRecentForAccount-BxJosG4h.js"];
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
