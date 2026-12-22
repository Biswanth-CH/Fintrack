# FinTrack: UI release, then Phases 10–11 (saved settings, Google sign-in, performance)

The two releases can go out separately. The new app code works on a database without the new
migrations and on a Supabase without Google: it falls back as described below.

## UI release (no backend changes)
Home cards, forms, categories and budgets, Analytics, navigation, swipe actions and the animation
system. No new packages. What it could not do without the backend:

| Needs the backend | State now |
|---|---|
| Move or permanently delete a category's transactions | Done in Phase 10 |
| Accounts in the total, card order, hidden cards, chart choice and category order on every device | Done in Phase 10 |
| Bank name and last four digits on a card | **Still open.** They are not stored; the card shows its name, limit and available credit |
| Spending by payment method in Analytics | **Still open.** The summary has no payment method, so the donut groups by kind of account |

## Phase 10: categories and preferences
- `delete_category`: *move* files every transaction and schedule under another category of the same
  kind; *purge* deletes the transactions for good. Each runs as one database transaction. The
  person confirms a number of transactions; if that number changed meanwhile, nothing is deleted.
  Purging also pauses the category's schedules, and is refused if a savings goal would go below zero.
- Deleting with *move* or *purge* needs a connection; it is never queued for later.
- `user_preferences`: one row per person, readable only by that person, written through
  `save_user_preferences`. Changes merge setting by setting, so two devices don't undo each other.
- Before the migration runs: preferences stay on the device, and only "Keep them in the history" is
  offered.

## Google sign-in
- "Continue with Google" on the sign-in page and "Google: Connect / Disconnect" in Profile. Both
  stay hidden until Google is switched on in Supabase.
- Same confirmed email: Supabase opens the existing account. Different Google email: sign in with
  the password first, then connect it in Profile. Signing in with an unknown Google email creates a
  new account, and the app says so.
- Google can't be disconnected when it is the only way in.

## Phase 11: performance
Time per query in a local Postgres (PGlite), 20,000 transactions for one person and 1,000 for each
of 39 others. Single runs: read them as sizes, not exact values. Not measured on the live project.

| Query | Before | After |
|---|---|---|
| Search with a rare word | 418 ms | 77 ms |
| History sorted by amount | 396 ms | 69 ms |
| Activity of a rarely used account | 368 ms | 2 ms (new function) |
| Balances | 42 ms | 39 ms |
| 12-month summary | 57 ms | 55 ms |
| History page, one month, one category | about 2.7 ms | about 2.1 ms |
| Month summary | 3.7 ms | 6.6 ms (fewer pages read; not investigated) |

- N+1 fixed: the Cards screen asked once per card, now once for all; card reminders computed each
  card's balance separately, now in one query.
- The new index on `ledger_entries (transaction_id, …)` replaces the older one on `transaction_id`
  alone, which the migration drops. No data is touched.
- Reuse in the app (`src/store/freshness.ts`): profile, categories and card limits for 5 minutes,
  dropped as soon as this device changes one; an identical report for 1 minute, dropped by any
  change. Balances, history, budgets and goals are always read again. A category renamed on
  another device can therefore take up to 5 minutes to appear.
- Category edits now check the version, so an edit on another device is not overwritten.

## Checks
`supabase/tests/phase10.check.mjs` and `phase11.check.mjs` (the second upgrades a database already
in use and compares every row and balance). Google was tested only against a simulated Supabase and
Google; the real round trip needs the setup in [SUPABASE_SETUP.md](SUPABASE_SETUP.md), section 8.
