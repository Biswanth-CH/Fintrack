const VERSION = "63d07a19";
const PRECACHE = ["./","./manifest.webmanifest","./logo-graph.svg","./icons/graph-192.png","./icons/graph-512.png","./icons/graph-apple-180.png","./assets/AccountDetailPage-BsPhwq8v.js","./assets/AccountModals-B-ZrPCsr.js","./assets/AccountsPage-kH7Y0TCU.js","./assets/AddAccountPage-FNAkp_Ke.js","./assets/AddCardPage-Ck7SiG9M.js","./assets/AnalyticsPage-CR8B9WNg.js","./assets/AppShell-C4NqgrDH.js","./assets/BudgetModal-Xz4sm0mW.js","./assets/BudgetsPage-BY1u988x.js","./assets/CardDetailPage-8aER3sAC.js","./assets/CardTile-Eoif8sLi.js","./assets/CardsPage-B02fOD2m.js","./assets/CategoriesPage-CTDP4Hb8.js","./assets/ClearGoalDialog-Ca-kG4OZ.js","./assets/ColorWheel-Bk0oYuGw.js","./assets/DeleteAccountPage-D49yC-cU.js","./assets/EditCardModal-BE3OODQb.js","./assets/FeedbackPage-BlR6VdN5.js","./assets/FormFooter-BvwAZMno.js","./assets/GoalCard-DeerDcyV.js","./assets/GoalDetailPage-aaw0yUJ-.js","./assets/GoalsPage-BX6eufkr.js","./assets/LoginPage-B28QnwoH.js","./assets/NotificationSettingsPage-Bn60mpRY.js","./assets/NotificationsPage-BTcAPQmn.js","./assets/Piggy-CulvG5aX.js","./assets/RecurringPage-BO6qPPxK.js","./assets/ResetPage-BCQ1gqPN.js","./assets/ScheduleDetailPage-BT24TjIz.js","./assets/ScheduleFormPage-YEleeUYN.js","./assets/ScheduleRow-ChhRcQil.js","./assets/SecurityPage-D_7-jAmM.js","./assets/SyncPage-DTyxATQo.js","./assets/ThemePage-D0rgjQax.js","./assets/TransactionSettingsPage-D52hl8AT.js","./assets/calendar-clock-C2RPOmcv.js","./assets/index-B8JwVJR4.js","./assets/index-Csgfms1e.css","./assets/manrope-latin-ext-wght-normal-C-cYlMBm.woff2","./assets/manrope-latin-wght-normal-B6Sd7_ZV.woff2","./assets/react-C58kSzQO.js","./assets/supabase-B0cyXza_.js","./assets/turn-CccvsZca.js","./assets/useRecentForAccount-B_M_audG.js"];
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
