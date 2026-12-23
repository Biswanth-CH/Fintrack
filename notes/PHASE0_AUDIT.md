# FinTrack — Phase 0: GymTrack audit and foundation

Date: 20 Dec 2026. GymTrack source inspected read-only at `Desktop/Files/Gym-Tracker-main/Gym-Tracker-main` (≈17k lines of TS/TSX, 13k lines of CSS, `supabase/schema.sql` + 8 migrations). Nothing in GymTrack was modified. Its `.env.local` was not opened.

---

## 1. Architecture assessment

| Aspect | GymTrack today | Verdict for FinTrack |
|---|---|---|
| Stack | React 18, TS 5.6 strict, Vite 6, Vitest 5, supabase-js 2, lucide-react. No router, no state library, no CSS framework. | **Reuse as is.** Same four runtime deps; FinTrack pins the exact versions from GymTrack's lockfile. |
| Layers | Pages/components → hooks (`useCloud.ts`) → in-memory store (`cloudStore.ts`, `useSyncExternalStore`) → `services/cloud/*` → Supabase. | **Reuse the layering.** FinTrack adds `services/local` (IndexedDB) and `services/sync` (queue) between store and cloud. |
| Routing | Hash router (`useHashRoute.ts`) with a hierarchical history stack; PKCE auth codes use `?code=` so they never collide with `#/` routes. | **Reuse the idea, rewrite small.** GymTrack's router is 300 lines of gym routes; FinTrack's is ~110 lines with the same "Back always goes up" rule and a pure, tested `planNavigation`. |
| Source of truth | Supabase only. Store is an in-memory mirror, refreshed by Realtime + focus + reconnect. Nothing persisted. | **Does not fit.** FinTrack must be offline-first (see §5). |
| Errors | `CloudError` with kinds (network/auth/conflict/permission/validation/unknown) + `toCloudError`, `ensureOk`. | **Reused verbatim**, plus `isRetryable()` for the sync queue. |
| Styling | One 8.6k-line `index.css` + 4.5k-line `liquid-glass.css`, dark only, 8 brand-colour themes via `data-theme`. | **Extract, don't copy.** FinTrack took the token names, glass surfaces, nav, transitions and odometer (~350 lines) and added a light scheme. |
| Tests | 160 unit tests on pure utils; browser and SQL checks were throw-away scripts. | Same approach; FinTrack also guards architecture in a test. |

Business logic in GymTrack (splits, attendance, PRs, exercise library, profile PINs, multi-profile accounts, card backgrounds) has no FinTrack equivalent and was **not** carried over (an architecture test fails if `gymtrack-`, `workout`, `gym_profiles` etc. appear in `src`).

## 2. Reusable component inventory

| GymTrack component | Fits FinTrack? | Action taken |
|---|---|---|
| `BottomNav.tsx` — floating glass pill, tap + finger-following drag, velocity stretch, droplet on travel, settle glide, haptics | Yes (core requirement) | **Adapted**: 5 tabs, Add centred as a filled bead, hub/profile-avatar logic removed. Drag maths (`pillOffsetAt`, `nearestTabForOffset`) reused verbatim. Verified in a browser: drag Home → Transactions navigates. |
| `PageLayer.tsx` — forward/back/tab transitions, settles animations on "still" pages | Yes | **Reused verbatim.** Swipe-back "peek" layer not wired yet (Phase 1, with `useGestures`). |
| `Modal.tsx` — sheet/top/page placements, focus trap, Escape, visual-viewport keyboard handling, drag-to-dismiss, exit animation, portal | Yes (sheets for add account, edit budget, card payment…) | **Reused verbatim** (two strict-index fixes). |
| `ConfirmDialog`, `BackButton`, `EmptyState`, `Toast` + `useToast` | Yes | **Reused verbatim.** |
| `ui/AnimatedNumber.tsx` — odometer digits | Yes (Home metrics) | **Reused.** Callers must pass a pre-formatted money string. |
| `ui/Skeleton.tsx` | Partly — GymTrack deliberately shows an empty page | **Rewritten** as card-shaped shimmer skeletons (requirement), shimmer off under reduced motion. |
| `ui/DragSegmented.tsx` | Yes — Expense/Income switch, analytics filters | Phase 1/3. |
| `ui/SwipeRow.tsx` | Yes — swipe-to-delete transactions/notifications | Phase 3/7. |
| `ui/PullToRefresh.tsx`, `hooks/useGestures.ts` (edge swipe back, scroll-direction nav shrink) | Yes | Phase 1. |
| `ImageCropper.tsx`, `utils/imageUtils.ts` | Yes — profile picture | Phase 1. |
| `ProfileAvatar.tsx` | Partly (seeded colours per gym profile) | **Rewritten** small: picture or initials. |
| `SyncStatus.tsx` (`AccountBar`, `SyncBanner`), `AppStatusNotices.tsx` | Partly — online-only wording | **Adapted** into `StatusBanners.tsx` (offline / back online / update available). Phase 8 adds Syncing / Pending / Failed / Sync now. |
| `InkIntro`, `WelcomeWipe`, `LiquidBackdrop`, `CardStack`, `InfoCarousel`, `TickRuler`, `ColorWheel`, `AnimatedCheck` | Decorative / gym-specific | Not carried over; `AnimatedCheck` may be useful for "goal achieved". |
| Everything under `workout/`, `consistency/`, `restTimer/`, `stopwatch/`, `stretch/`, `profileLock/`, `cardBackground/` | No | Not carried over. |

## 3. Reusable service inventory

| GymTrack module | Action |
|---|---|
| `lib/supabaseConfig.ts` — env validation that **refuses secret/service-role keys** | Reused verbatim (+ tests). |
| `lib/supabaseClient.ts` — single client, PKCE, `trackedFetch` | Reused with FinTrack's own `storageKey: 'fintrack-auth'` (no session sharing with GymTrack on localhost) and bucket name. |
| `lib/pendingWrites.ts` — counts in-flight writes so an app update never reloads mid-save | Reused. |
| `lib/pwa.ts` — SW registration, "update available" that waits for saves, install prompt | Reused. |
| `pwa/serviceWorker.ts` + Vite plugin — build-time precache list, versioned caches, never caches other origins | Reused (cache names → `fintrack-*`). |
| `services/cloud/cloudErrors.ts` | Reused + `isRetryable`. |
| `services/cloud/authService.ts` — sign in/up, reset, recovery-link parsing (PKCE + token-hash), friendly errors | Reused; PIN re-auth removed; sign-up sends `full_name`; **logout fixed** (see below). |
| `auth/AuthProvider.tsx` — session restore, PASSWORD_RECOVERY flow, expired/other-browser link messages | Reused minus profile-lock/multi-profile parts. |
| `services/cloud/db.ts` (`fetchAllRows` paging, `upsertRow`) | Phase 1 — fits, but FinTrack transactions need cursor pagination, not "load all". |
| `services/cloud/profilePhotoService.ts`, `utils/signedUrlCache.ts`, `utils/pendingFileDeletes.ts` | Phase 1 for avatars (signed URL caching is good). |
| `store/cloudStore.ts` | Pattern only (subscribe/getSnapshot, generation counter against stale loads, Realtime + focus + reconnect refresh). FinTrack's store reads IndexedDB first. |
| `utils/haptics.ts`, `utils/motion.ts`, `utils/routeMotion.ts`, `utils/navTabs.ts` | haptics reused; motion folded into CSS media queries; routeMotion/navTabs adapted. |
| `services/*StorageService.ts`, `localStorageClient.ts`, `dataMigrationService.ts` | Legacy gym LocalStorage import — not applicable. |

**Bug found in GymTrack's logout while verifying FinTrack:** when the server is unreachable, `supabase.auth.signOut()` fails and supabase-js keeps the stored session, so a reload signs the user back in. FinTrack now falls back to `signOut({ scope: 'local' })`, which always clears the device (verified in the browser). GymTrack was not changed; worth porting back.

## 4. Authentication and Supabase assessment

- **Auth pattern is solid and reused:** email/password, PKCE, session persistence + auto refresh, protected app (the signed-in shell only renders for `status === 'signed-in'`), recovery via PKCE or `token_hash` links, per-tab "recovery pending" flag, clean-up of auth params from the URL.
- **Profile bootstrap:** GymTrack creates profile rows from the client. FinTrack uses the Supabase-recommended `after insert on auth.users` trigger (`security definer`, `search_path = ''`, execute revoked from API roles) so every user has a profile — and in Phase 2 the mandatory **Cash** account — without trusting the client ([Supabase: managing user data](https://supabase.com/docs/guides/auth/managing-user-data)).
- **RLS model:** GymTrack uses `owner_id = (select auth.uid())` and a `security definer` ownership helper for child tables. FinTrack keeps `(select auth.uid())` (cached per statement) but puts `user_id` directly on every financial table so policies never need joins, and adds composite foreign keys `(user_id, account_id)` so a row can never reference another user's account even through a definer function.
- **Writes:** GymTrack does direct table upserts. FinTrack will do balance-affecting writes through Postgres functions (one transaction, ownership checks, idempotency key) — see §8.
- **Separation from GymTrack:** separate Supabase project (setup doc), separate env file, separate auth storage key, separate bucket and cache names.

## 5. Offline synchronisation assessment

GymTrack is **online-first**. Its own docs list "No offline queue. Failed writes must be retried by the user." There is no IndexedDB, no persisted store and no retry queue; the service worker caches only the app shell. What *is* reusable: the shell caching, reconnect/focus refresh triggers, Realtime subscription with back-off, the pending-writes guard and `CloudError` classification.

So FinTrack's offline layer is **new work (Phase 8)**, designed now so earlier phases don't paint us into a corner:

- **Local store:** IndexedDB, one database per user (`fintrack-<userId>`), object stores per entity with indexes on `occurredOn`, `accountId`, `categoryId`, `kind`. Small wrapper over the raw API (no dependency); `fake-indexeddb` as a dev dependency for tests.
- **Ids and keys:** UUIDs generated on the device (`crypto.randomUUID()`); every operation carries an `operationId` that doubles as the server-side idempotency key.
- **Queue:** `SyncOperation` (type in `src/types/finance.ts`) persisted in IndexedDB, processed in creation order per entity, exponential back-off on `network` errors, stops on `permission`/`validation`, marks `conflict` on a version mismatch. Survives reloads.
- **Server side:** `sync_operations(op_id primary key, user_id, applied_at, result)` — replaying an op returns the stored result instead of applying it again (no double-counted transactions).
- **Concurrency:** every row has `version`; updates send `baseVersion`; the server rejects stale writes (`40001` → conflict), the client refetches and shows the conflict. Balances are never written by clients — they are derived from ledger entries — so most conflicts are on metadata, not money.

## 6. UI / animation assessment

Reused and consolidated into `src/styles/glass.css`: floating glass surfaces, the pill (spring move, droplet stretch, drag with no easing lag, slow settle), page transitions (tab cross-fade, push, pop), staggered content rise, card cascade, sheet/drop/pop modals with exit animations, toast pop, odometer reels, `prefers-reduced-transparency` and `prefers-reduced-motion` fallbacks.

New for FinTrack: a **light scheme** with checked contrast (muted text 7.0:1, subtle text ≥ 5.5:1, brand `#0b7d55` 5.2:1 on white and 4.75:1 on the page, expense red 5.4:1; all ≥ WCAG AA 4.5:1), Light/Dark/System preference applied before first paint (no flash), stored locally so it works offline; **system font stack** instead of GymTrack's Google Fonts request (fonts would be unavailable offline); income/expense/transfer colour tokens; a centre Add bead.

Not carried over: the 13k lines of gym screen CSS, eight brand themes, ink intro, liquid backdrop blobs, view-transition hero morph (revisit in Phase 9 if wanted).

## 7. FinTrack project structure

```
FinTrack/
  index.html            pre-paint theme script, PWA meta
  vite.config.ts        React + build-time service worker (from GymTrack)
  pwa/serviceWorker.ts  app-shell precache (+ test)
  public/               manifest, logo-graph.svg, icons/ (generated by scripts/generate-icons.mjs)
  supabase/migrations/  reviewed SQL, one file per phase
  supabase/tests/       PGlite RLS check script
  notes/                this audit, SUPABASE_SETUP.md
  src/
    main.tsx, App.tsx   entry, auth gate, signed-in shell
    auth/               AuthProvider
    lib/                Supabase config + client (cloud services only), PWA, pending writes
    services/cloud/     ALL Supabase access + CloudError        (enforced by architecture.test.ts)
    services/local/     device storage (preferences now; IndexedDB in Phase 8)
    services/sync/      sync queue + engine                     (Phase 8)
    services/notifications/                                     (Phase 7)
    services/theme.ts   Light / Dark / System
    store/              offline-first store                     (Phase 1–2)
    features/<area>/    accounts, transactions, budgets, goals, credit-cards, recurring, analytics:
                        each owns its pure calculations (+ tests), hooks and components
    components/, components/ui/   shared UI (mostly from GymTrack)
    pages/              screens
    hooks/, types/, utils/        money.ts (integer minor units), currencies, routes, theme
    styles/             tokens.css (light/dark), base.css, glass.css
```

## 8. Database architecture proposal

Principles: money is `bigint` minor units + `char(3)` currency; balances are **derived from a ledger**, never blindly written; every user-owned table has `user_id uuid not null default auth.uid()`, RLS on, `version`, `created_at`, `updated_at`; deletes of financial records are soft (`deleted_at`) so history and sync tombstones survive.

| Table | Key columns | Notes |
|---|---|---|
| `profiles` *(Phase 0, done)* | `id = auth.users.id`, full_name, avatar_path, base_currency, theme_preference | Created by signup trigger; clients may update 4 columns only. |
| `accounts` | id, user_id, name, kind (`cash`,`bank`,`wallet`,`credit_card`), currency, is_default_cash, archived_at | Partial unique index: one `is_default_cash` per user. Trigger blocks delete/archive of Cash and of accounts with ledger activity (archive instead). Cash created by the signup trigger. |
| `credit_card_details` | account_id (PK, FK to a `credit_card` account), credit_limit_minor, statement_day, due_day, notes | Cards are ledger accounts (so purchases/payments use the same entries) but shown and managed separately. |
| `categories` | id, user_id, kind (`income`/`expense`), name, description, icon, is_default, archived_at | Defaults seeded per user (Shopping, Bills, Health, Food, Transport, Entertainment, Other; Salary, Business, Freelance, Investment Income, Other Income). Archived, never hard-deleted. |
| `transactions` | id, user_id, kind (`income`,`expense`,`transfer`,`card_payment`,`adjustment`,`opening_balance`), occurred_on, description, notes, category_id, category_name_snapshot, payment_method, idempotency_key (unique per user), recurring_schedule_id, recurring_occurrence, fx_rate, deleted_at | The logical operation. Only `income`/`expense` count in reports. |
| `ledger_entries` | id, transaction_id, user_id, account_id, amount_minor (signed), currency | 1 entry for income/expense, 2 for transfers and card payments (cross-currency: each side in its own currency, rate on the transaction). Balance = Σ entries (the opening balance is itself an entry). |
| `exchange_rates` | rate_date, base, quote, rate `numeric(20,10)`, source, fetched_at | Shared reference data: readable by signed-in users, written only by a server job. Reports convert by transaction date; a missing rate is shown as missing, never assumed 1. |
| `budget_rules` | id, user_id, category_id, currency, mode (`fixed`/`percent_of_income`), amount_minor, basis_points, effective_from, effective_to | Editing creates a new rule from the current month, so past months keep their budget. Percent budgets use current-month income (`income` kind only, transfers excluded). |
| `savings_goals` / `goal_contributions` | target_minor, due_on, achieved_at / goal_id, amount_minor, transaction_id (nullable), idempotency_key | Manual or transaction-linked contributions. |
| `recurring_schedules` / `recurring_runs` | frequency, start_on, end_on, next_run_on, time_zone, status / unique(schedule_id, occurrence_date), status, transaction_id, error | The unique run key makes execution idempotent across cron + client catch-up. |
| `notifications` | kind, title, body, entity_type, entity_id, dedupe_key (unique per user), read_at | Retries can't duplicate. |
| `sync_operations` | op_id PK, user_id, applied_at, result | Idempotent replay of offline operations. |

**Balance-affecting writes** go through Postgres functions (`record_transaction`, `update_transaction`, `delete_transaction`, `transfer`, `pay_credit_card`, `contribute_to_goal`): one database transaction, `auth.uid()` ownership checks on every referenced account/category/goal, positive-amount and currency checks, card payment ≤ outstanding, idempotency key, version check. Edits reverse the old entries and write new ones in the same transaction, so balances, budgets and analytics stay consistent.

**Recurring execution:** Supabase Cron (pg_cron) runs a `run_due_recurring()` SQL function on a schedule ([Supabase Cron docs](https://supabase.com/docs/guides/cron)). Because cron availability depends on the project, the client also calls `run_my_due_recurring()` on start-up and reconnect as a catch-up; both are idempotent through `recurring_runs`. Missed dates are generated in order using the schedule's stored time zone.

## 9. Phase 0 implementation plan — and what was done

| Step | Status |
|---|---|
| Inspect GymTrack (structure, layers, auth, Supabase, RLS, store/sync, nav, transitions, theme, PWA) | Done |
| Reuse assessment (§1–6) | Done (this document) |
| Separate project: Vite/React/TS strict (+ `noUncheckedIndexedAccess`, `verbatimModuleSyntax`), pinned deps from GymTrack's lockfile, Vitest | Done |
| Independent Supabase integration: own env, own session key, secret-key refusal, cloud layer + `CloudError` | Done |
| Types: money (integer minor units), domain contracts, routes | Done |
| Money utilities with BigInt maths (parse, format, add, percent-of in basis points, explicit-rate conversion) + tests | Done |
| Theme: Light / Dark / System, pre-paint, persisted offline | Done |
| Auth: sign up (with full name), sign in, forgot/reset password, session persistence, loading skeleton, protected shell, logout (offline-safe) | Done |
| Routing: 5-tab hash routes, history that always goes "up", notifications stacked, pill nav, transitions | Done |
| PWA: manifest, generated icons, build-time service worker, update banner | Done |
| Phase 0 SQL migration (profiles, signup trigger, avatar bucket) for review | Written + checked in PGlite; **not applied to any Supabase project** |

### Open decisions (defaults chosen, change any time)

1. **Budgets are per user, not per account.** The Add Account wizard's step 3 creates the user's category budgets (in base currency); a second account doesn't get a second budget set. Tell me if you meant per-account budgets.
2. **Credit cards are ledger accounts with a details table**, shown in their own Home section and excluded from cash/bank pickers.
3. **Exchange-rate provider:** not chosen. Proposal: a free ECB-based source (no API key) fetched by a scheduled server job into `exchange_rates`, cached on the device. Needs your OK before any external service is called.
4. **Opening balances** are recorded as an `opening_balance` ledger transaction (auditable) rather than a mutable column, so later "edit balance" becomes an `adjustment`.
