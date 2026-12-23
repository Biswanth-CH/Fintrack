const VERSION = "88a9ec19";
const PRECACHE = ["./","./manifest.webmanifest","./logo-graph.svg","./icons/graph-192.png","./icons/graph-512.png","./icons/graph-apple-180.png","./assets/AccountDetailPage-B6svcDVF.js","./assets/AccountModals-BQNYMhFF.js","./assets/AccountsPage-mi6xmb3n.js","./assets/AddAccountPage-WDPTgkAn.js","./assets/AddCardPage-CF4sq3os.js","./assets/AnalyticsPage-ETsFBqFL.js","./assets/AppShell-CJKosQWY.js","./assets/BudgetModal-BT675DFq.js","./assets/BudgetsPage-C1MiAyLD.js","./assets/CardDetailPage-BlhVrIn5.js","./assets/CardTile-D03xEeHT.js","./assets/CardsPage-q6bHpXa_.js","./assets/CategoriesPage-B0RBUBaI.js","./assets/ClearGoalDialog-CLQdYX0f.js","./assets/ColorWheel-Bk0oYuGw.js","./assets/EditCardModal-p_wbNlmK.js","./assets/FeedbackPage-B_MLLocO.js","./assets/GoalCard-CiJ_E6xh.js","./assets/GoalDetailPage-CGk-AYZp.js","./assets/GoalsPage-p1NfzHvB.js","./assets/LoginPage-DHM7nRB8.js","./assets/NotificationSettingsPage-DRl67XfZ.js","./assets/NotificationsPage-CXEZkSFc.js","./assets/RecurringPage-X3FbBzi1.js","./assets/Ring-Jz36RFa6.js","./assets/ScheduleDetailPage-Ct-4HrxQ.js","./assets/ScheduleFormPage-MnLLHkEv.js","./assets/ScheduleRow-CZNHtMpQ.js","./assets/SecurityPage-C8gjLgBr.js","./assets/SyncPage-DVx-4A2x.js","./assets/ThemePage-CEM2My_C.js","./assets/calendar-clock-wkw3dCRZ.js","./assets/index-CADwrtWb.js","./assets/index-DddYjFLg.css","./assets/manrope-latin-ext-wght-normal-C-cYlMBm.woff2","./assets/manrope-latin-wght-normal-B6Sd7_ZV.woff2","./assets/react-C58kSzQO.js","./assets/supabase-B0cyXza_.js","./assets/useRecentForAccount-ae2QMxOD.js"];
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
