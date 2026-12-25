const VERSION = "fa3f0103";
const PRECACHE = ["./","./manifest.webmanifest","./logo-graph.svg","./icons/graph-192.png","./icons/graph-512.png","./icons/graph-apple-180.png","./assets/AccountDetailPage-BFyS0iGJ.js","./assets/AccountModals-BZ6zVVAe.js","./assets/AccountsPage-COECbirX.js","./assets/AddAccountPage-CRAMLuvS.js","./assets/AddCardPage-4pykwulx.js","./assets/AnalyticsPage-DOs0fBzP.js","./assets/AppShell-DWk91zK2.js","./assets/BudgetModal-BG85tTpT.js","./assets/BudgetsPage-jdN-Pl_r.js","./assets/CardDetailPage-BDIPHk7j.js","./assets/CardTile-CBuw91bb.js","./assets/CardsPage-DiPiqA6C.js","./assets/CategoriesPage-WIiSsFxK.js","./assets/ClearGoalDialog-BXpbMlG4.js","./assets/ColorWheel-Bk0oYuGw.js","./assets/EditCardModal-eRPl-8Kk.js","./assets/FeedbackPage-N-BJNv5-.js","./assets/FormFooter-BvwAZMno.js","./assets/GoalCard-zo_nibku.js","./assets/GoalDetailPage-BzcH29uX.js","./assets/GoalsPage-B6P5WKr_.js","./assets/LoginPage-C8MfsR98.js","./assets/NotificationSettingsPage-C59TZqco.js","./assets/NotificationsPage-BY11-pqz.js","./assets/Piggy-X8dVmL0Z.js","./assets/RecurringPage-B4SS4tvH.js","./assets/ScheduleDetailPage-C0de_uKH.js","./assets/ScheduleFormPage-Dj3EfWeu.js","./assets/ScheduleRow-37xn3gFz.js","./assets/SecurityPage-Cw3SGjpm.js","./assets/SyncPage-ZzPIThle.js","./assets/ThemePage-Bamk05KN.js","./assets/calendar-clock-CIQUPdbB.js","./assets/index-B35-yhec.css","./assets/index-BuAoDci6.js","./assets/manrope-latin-ext-wght-normal-C-cYlMBm.woff2","./assets/manrope-latin-wght-normal-B6Sd7_ZV.woff2","./assets/react-C58kSzQO.js","./assets/supabase-B0cyXza_.js","./assets/turn-C2suuty1.js","./assets/useRecentForAccount-Bp6MKPHu.js"];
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
