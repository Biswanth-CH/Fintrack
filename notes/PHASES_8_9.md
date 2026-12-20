# FinTrack Phases 8–9: offline sync, custom theme, polish and deployment

## What was built

### Phase 8: offline-first sync
- **Device copy (IndexedDB, `src/services/local/localDb.ts`)**: profile, accounts and balances,
  cards, recent transactions, categories, budgets, goals, schedules, notifications, this month's
  totals and summary (one snapshot per person), every history row this device has seen (indexed
  by person and date, for offline search), and the last answer of every analytics / card / goal
  history query. Theme, accent and exchange rates are kept in localStorage. Each person's data is
  keyed by their user id.
- **Sync queue (`src/sync/syncQueue.ts` rules, `src/store/syncEngine.ts` runner)**: every change is
  an operation with operation id, user id, entity type, entity id, op type, payload, created time,
  retry count, status and idempotency key (= the operation id the server records). The queue is
  saved in IndexedDB after every step, so it survives reloads, closing the browser and app updates.
- **What works offline, shown at once**: add / edit / delete income, expenses and transfers; add
  and edit accounts (and the Add Account wizard), balance adjustments; budgets; goals and
  contributions; create, pause and delete schedules; credit cards, card purchases and card
  payments; new categories; notification read / delete; name, currency, theme and accent.
  Everything you see = the server's last data + your pending changes replayed in order
  (`src/store/operations.ts`), so balances, month totals, budgets and the history agree.
- **On reconnect** (the `online` event, the app coming back into view, a timer while changes
  wait, or **Sync now**): pending changes are sent one at a time **in order**; a temporary failure
  (no connection, server unreachable) stops the run and retries with backoff (2 s, 4 s, 8 s … up to
  5 min) without letting later changes overtake it; an expired session pauses syncing until you sign
  in again.
- **No duplicates**: each change carries its idempotency key; the server functions ignore a key
  they have already applied, so a change whose answer was lost is never applied twice. A category
  created offline uses its own id, and "already exists" on a resend counts as done.
- **No blind overwrites**: edits carry the version they were based on. If another device changed
  or deleted the item meanwhile, the server refuses it (conflict / not found). The only automatic
  retry is when the newer version came from **this** device's own earlier queued edit (it re-reads
  the version once; the server still checks it).
- **Refused changes stay recoverable**: they are taken out of your balances but kept, listed in
  Profile → Sync with the reason, each with **Retry** or **Discard** (with a confirmation). A banner
  says "N changes couldn't sync · Review". Nothing is dropped silently.
- **Connectivity banner**: Offline (with how many changes are saved on the device), Syncing,
  N changes waiting to sync + **Sync now**, Sync failed + Review, Back online.
- **Profile → Sync**: Online / Offline / Syncing / Pending changes / Sync failed, how many are
  waiting, when the device copy was last updated, Sync now, and the failed list.
- **Log out**: removes your offline copy from the device, unless changes are still waiting (then
  they stay and sync at your next sign-in on that device; the dialog says so).

### Custom theme (Profile → Appearance → Accent colour)
- Preset swatches (FinTrack green, blue, violet, rose, amber, teal) plus a custom swatch that opens
  a **colour wheel** (drag for colour and strength, slider for brightness, arrow keys work too), a
  HEX field and a live preview. Cancel puts the previous colour back.
- The exact colour you choose is saved; the shown shade is only adjusted when needed so text,
  links and buttons stay readable (WCAG AA 4.5:1): lighter in dark mode, darker in light mode. The
  picker tells you when that happens.
- Applies to the whole app instantly, before the first paint on reload, in both light and dark
  mode, and follows you to other devices (`profiles.accent_color`, new migration).

### Phase 9: polish
- Less-used screens (analytics, budgets, goals, cards, recurring, accounts, notifications, the Add
  Account wizard) load on first visit; the service worker caches all of them at install, so they
  still open offline. Main bundle went from one file to a set of small per-screen chunks.
- Error boundaries: a crash in one screen shows "Something went wrong on this screen" with Try
  again / Go to Home, and the rest of the app keeps working; the whole app has a last-resort boundary.
- History, transaction details, analytics and card / goal history fall back to the device copy
  offline, with a note saying so. Requests are skipped straight away when the browser knows it is
  offline.
- Pending rows say "Not synced yet".
- GitHub Pages deployment workflow and guide (see `notes/DEPLOYMENT.md`).

## Files
- New: `src/sync/syncQueue.ts`, `src/store/syncEngine.ts`, `src/store/operations.ts`,
  `src/store/history.ts`, `src/services/local/localDb.ts`, `src/services/cloud/syncService.ts`,
  `src/domain/localQuery.ts`, `src/services/accent.ts`, `src/utils/colorWheel.ts`,
  `src/utils/themeColor.ts`, `src/components/ui/ColorWheel.tsx`, `src/components/AccentPicker.tsx`,
  `src/components/SyncPanel.tsx`, `src/components/ErrorBoundary.tsx`,
  `supabase/migrations/20261220090000_phase9_profile_accent.sql`,
  `supabase/tests/phase8to9.check.mjs`, `.github/workflows/deploy.yml`, `notes/DEPLOYMENT.md`.
- Rewritten: `src/store/financeStore.ts` (queue-based). Changed: `App.tsx`, `StatusBanners.tsx`,
  `ProfilePage.tsx`, `TransactionsPage.tsx`, `useTransaction.ts`, `useCloudQuery.ts`,
  `profileService.ts`, `types/finance.ts`, `TransactionRow.tsx`, `index.html`, CSS.
- Tests: `src/sync/syncQueue.test.ts` (spec tests #15 and #16), `src/store/operations.test.ts`,
  `src/domain/localQuery.test.ts`, `src/utils/themeColor.test.ts`.

## Checks run (on this computer)
- TypeScript strict: clean.
- Unit tests: 119 of 119 pass (14 files).
- Production build: passes; asset paths are relative (works under the Pages sub-path).
- SQL checks in PGlite with all 8 migrations applied twice: Phase 0 20/20, Phases 1–3 62/62,
  Phases 4–7 92/92, Phases 8–9 25/25 (accent column and RLS; replayed operations apply once; stale
  versions refused with 40001; retry with the latest version succeeds; invalid changes refused
  with 22023; category resend gives 23505).
- Browser test against the local Supabase stand-in (real migrations, RLS and functions), with the
  server made unreachable on purpose: added an expense while unreachable (balance, totals and
  history updated at once; banner "1 change waiting to sync"); reloaded while unreachable (data and
  queue restored from the device; history searched offline from the device copy); reconnected and
  pressed Sync now (saved once on the server: one row, balance 4,750 → correct); edited the row
  offline while "another device" deleted it, then synced (refused, kept, shown in Profile → Sync,
  discarded after confirmation); picked a custom colour on the wheel (saved to the profile, kept
  after reload, adjusted shade in light mode); Profile on a phone-sized screen. No app errors in
  the console (only the expected failed requests while the server was unreachable).

## Limits
- Profile pictures need a connection (they are files in Storage).
- Offline, history and analytics show what this device has already loaded; older rows and periods
  you never opened appear when you are back online.
- Signing in for the first time needs a connection. An existing session keeps working offline.
- Nothing was deployed, pushed or applied to a live Supabase project.
