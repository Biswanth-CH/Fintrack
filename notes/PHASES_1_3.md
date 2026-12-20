# FinTrack Phases 1–3: profile, accounts, transactions

Status: built and tested locally, online-only (offline queue is Phase 8). Not pushed, not deployed, no live Supabase project touched.

## What works

**Phase 1: profile and notifications**
- Profile (tab and top-right avatar, same screen): picture (centre-cropped, re-encoded to WebP, private bucket, signed URLs), editable full name, email, joined date, theme (Light/Dark/System, stored on the device and synced to the profile), Manage accounts, base currency, log out.
- Notifications: newest first, unread dot and bell badge, tap to open the related account or transaction (marks it read), mark all read, delete. Rows are written only by server functions (deduplicated per user).

**Phase 2: accounts and currency**
- Every user gets a default **Cash** account (database trigger plus backfill). It cannot be deleted, archived or changed to another kind, by the app or by direct API calls.
- Add account wizard: 1 currency (defaults to the base currency, INR), 2 type, name, opening balance. Steps 3–4 (budgets, goal) are shown as coming in Phase 4.
- Manage accounts: name, type, currency, balance, removed accounts on request.
- Account detail: edit name; edit currency only while the account has no activity; balance edits are recorded as an auditable "Balance adjustment" transaction; recent activity; remove (deleted if unused, archived with history kept otherwise; refused while it holds money).
- Home: total balance in the base currency, this month's income and spending (links to Analytics income / expense), accounts, recent transactions with View all.
- Multi-currency: amounts keep their own currency. Totals convert with stored rate snapshots and show the rate date; currencies without a rate are left out and named, never treated as 1.

**Phase 3: transactions**
- Add: Expense / Income / Transfer; amount, description, date, payment method, account, category, notes. Cash picks the Cash account automatically; UPI offers bank and wallet accounts; Bank offers bank accounts; Credit Card is shown as "Soon" (Phase 5).
- Categories: 7 default expense + 5 default income; custom categories with name, description and icon picker. Categories are archived, not deleted, and transactions keep the category name they were saved with.
- Validation: positive amount, currency precision (e.g. no decimals for JPY), required fields, account and payment method must match, category must match the type. The same rules are enforced again by the database.
- Duplicate protection: each save carries an operation id; a double tap or a retry is applied once (tested with a double click in the browser and in SQL).
- Transfers move money between two accounts as one operation and never count as income or expense. Cross-currency transfers record both amounts and the rate.
- History: search (description, category, account), type filter, category, date range, four sort orders, "Load more" pagination, detail view, edit and delete (soft delete, kept for audit). Balances and totals are recalculated from the ledger, so edits and deletes stay consistent.

## Design notes
- Balances are never stored: `account_balances` sums `ledger_entries` of live transactions.
- All balance-changing writes are `security definer` functions with `search_path = ''`, owner checks via `auth.uid()`, optimistic concurrency (`version`, error 40001) and idempotency (`operation id`). Clients have select-only access to the ledger tables.
- The app applies each change immediately (optimistic UI), then reloads the server's numbers; on failure it rolls back and shows the server's message.
- Offline-ready shape: client-generated UUIDs and operation ids, so the Phase 8 queue can replay the same calls safely.
- All Supabase calls are in `src/services/cloud/`; screens use the store and services only (checked by `architecture.test.ts`).

## Decisions made by default (easy to change)
- UPI works with bank and wallet accounts (not Cash).
- Cash and other accounts may go negative; nothing blocks overspending.
- Opening balances and adjustments are not income.
- Exchange rates: the app reads the `exchange_rates` table through a provider interface and caches the latest rates on the device. **No external rate service is connected yet**: choosing one (and running a scheduled job to fill the table) needs your OK. Until then, multi-currency totals exclude currencies without a rate and say so.
- Adjustments are dated with the server's date (UTC).

## Tests run
- `npm run typecheck`: passes.
- `npm test`: 8 files, 72 tests pass (money, ledger rules, validation, transfers, totals, query planner, routes, theme, config, service worker, architecture).
- `npm run build`: passes.
- `supabase/tests/phase1to3.check.mjs` on PGlite: 62 of 62 SQL checks pass (RLS isolation, Cash guard, balances after expense/income/transfer/edit/delete, retries applied once, stale edits rejected, validation, categories, currency lock, removal rules, cascade on user deletion).
- Browser (375 px phone size) against `supabase/tests/local-supabase.mjs`, a local stand-in for the Supabase API that runs these migrations in PGlite: add account, expense (double tap saved once), income, transfer, search, filter, edit, delete, balance adjustment, notifications, name, picture, base currency, theme after reload, Cash removal refused. Bugs found and fixed during this: a render loop on Add account, transfer source/destination clash, navigation after a hand-typed URL, layout of the currency picker.
