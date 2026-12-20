# FinTrack — Supabase setup (manual steps)

FinTrack uses its **own** Supabase project. Never point it at GymTrack's project or reuse GymTrack's keys.

## 1. Create the project
1. supabase.com → New project (name e.g. `fintrack`). Choose a region close to you and save the database password in your password manager.
2. Project Settings → API: copy the **Project URL** and the **publishable** key (`sb_publishable_…`). Never use a `sb_secret_…` or service-role key in the app — the app refuses to start with one.

## 2. Local environment
Create `.env.local` in the FinTrack folder (it is git-ignored):
```
VITE_SUPABASE_URL=https://<project-ref>.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
```
Restart `npm run dev` after changing it.

## 3. Authentication settings
- Authentication → Providers → Email: enabled. Keep "Confirm email" on.
- Authentication → URL Configuration:
  - Site URL: your deployed URL (or `http://localhost:5173/` while developing).
  - Redirect URLs: add `http://localhost:5173/**` and the deployed URL with `/**`.
- Password recovery works with the default template (PKCE link, same browser). For links that work in any browser, change the Reset Password template's link to `{{ .SiteURL }}?token_hash={{ .TokenHash }}&type=recovery` (same approach as GymTrack).

## 4. Apply the database migrations (after review)
In the SQL Editor, run each file in `supabase/migrations/` in file-name order. All are additive and safe to run twice.

| File | Adds |
|---|---|
| `20261220000000_phase0_foundation.sql` | `profiles` (RLS), signup trigger, private `fintrack-avatars` bucket |
| `20261220010000_phase1_notifications.sql` | `notifications` (read / mark read / delete own; written only by the server) |
| `20261220020000_phase2_accounts_ledger.sql` | `accounts`, `transactions`, `ledger_entries`, `account_balances`, `exchange_rates`, default Cash per user, account functions |
| `20261220030000_phase3_transactions.sql` | `categories` (12 defaults per user), save / transfer / delete functions, `transaction_list`, `period_totals` |
| `20261220040000_phase4_budgets_goals.sql` | `category_budgets`, `savings_goals`, `goal_contributions`, `goal_progress`, budget alerts, the Add Account wizard function, `ledger_summary` (analytics) |
| `20261220050000_phase5_credit_cards.sql` | `credit_card_details`, add / edit card, card purchases, `pay_credit_card` |
| `20261220070000_phase7_recurring.sql` | `recurring_schedules`, `recurring_runs`, schedule functions, reminders, `catch_up_schedules`; registers the hourly cron job **only if** `pg_cron` is already enabled |
| `20261220090000_phase9_profile_accent.sql` | `profiles.accent_color` (custom accent colour, #RRGGBB or empty), so the colour follows you to other devices |

Before applying to a real project you can re-run the offline checks: `supabase/tests/phase0_rls.check.mjs`, `supabase/tests/phase1to3.check.mjs`, `supabase/tests/phase4to7.check.mjs` and `supabase/tests/phase8to9.check.mjs` (headers explain how; they use PGlite, never a live database).

Check: sign up in the app, then Table Editor → `profiles` shows your row with your full name, `INR`, `system`.

Phase 6 (analytics) needs no migration of its own: it reads `ledger_summary` from the Phase 4 file.

## 5. Recurring transactions (Phase 7): Supabase Cron
Recurring income and autopay run on the server. To run them every hour even when nobody has the app open:
1. Dashboard → Integrations → **Cron** → enable it (this installs `pg_cron`).
2. Re-run `20261220070000_phase7_recurring.sql`. It calls `cron.schedule('fintrack-recurring', '5 * * * *', 'select public.process_due_schedules()')`; using the same job name again updates the job instead of adding a second one.
3. Check: Integrations → Cron shows the `fintrack-recurring` job.

Without cron, nothing breaks: the app calls `catch_up_schedules()` on start-up and on reconnect, which runs the signed-in person's missed dates. `process_due_schedules()` (all users) is not callable from the app.

## 6. Offline sync (Phase 8)
No extra setup. The offline queue replays changes through the same database functions, which already record every operation id (idempotency) and check versions (conflicts). Nothing in Supabase needs to be enabled for it.

## 7. Publishing on GitHub Pages
See [DEPLOYMENT.md](DEPLOYMENT.md): it covers the Site URL and redirect URLs for the Pages address, and where the URL and publishable key go for the build.
