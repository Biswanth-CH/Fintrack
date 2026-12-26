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
- Password reset link: Authentication → Email Templates → Reset Password. Set the link to `<a href="{{ .RedirectTo }}?token_hash={{ .TokenHash }}&type=recovery">Choose a new password</a>`. It then works in any browser, also when the app is installed on the iPhone home screen (the email opens in Safari, which shares nothing with the installed app). With the default template the link only works in the browser that asked for it.
- After a password change the login that changed it stays signed in. Supabase signs out the person's other devices.
- Supabase's built-in email service sends only 2 emails an hour for the whole project. Custom SMTP lifts that.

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
| `20261222100000_phase10_categories_preferences.sql` | `user_preferences`, `save_user_preferences`, `category_usage`, `delete_category` (move or permanently delete) |
| `20261222110000_phase11_performance.sql` | indexes (replaces one older index), `recent_account_transactions`, faster card reminders |
| `20261223100000_phase12_feedback.sql` | `feedback`, `submit_feedback`; emails it once the two secrets are set (`FEEDBACK_EMAIL.md`) |
| `20261223110000_phase13_clear_notifications.sql` | cleared or deleted notifications stay cleared, the same alert is not written again |
| `20261223120000_phase14_budget_and_goal_alerts.sql` | budget alerts for groups too, one alert when an expense reaches both limits. Alerts and reminders for goals that follow an account |
| `20261223130000_phase15_delete_any_category.sql` | the categories everyone starts with can be deleted too |
| `20261224100000_phase16_subcategories_and_search.sql` | subcategories, turning a category into a subcategory and back, the custom report in Reports |
| `20261224160000_phase17_report_descriptions_and_totals.sql` | descriptions in the custom report and in opened charts, what a report adds up to. Replaces three read-only functions, no data is touched |
| `20261226100000_phase18_resets_account_deletion_bulk_delete.sql` | Profile, Reset and Delete account, deleting several transactions at once, taking balance adjustments and opening balances off the lists. No saved data changes when it runs |

Before applying to a real project you can re-run the offline checks: `supabase/tests/phase0_rls.check.mjs`, `supabase/tests/phase1to3.check.mjs`, `supabase/tests/phase4to7.check.mjs`, `supabase/tests/phase8to9.check.mjs`, `supabase/tests/phase16.check.mjs`, `supabase/tests/phase10.check.mjs`, `supabase/tests/phase11.check.mjs`, `supabase/tests/phase12.check.mjs`, `supabase/tests/phase13.check.mjs`, `supabase/tests/phase14.check.mjs`, `supabase/tests/phase15.check.mjs` and `supabase/tests/phase18.check.mjs` (headers explain how; they use PGlite, never a live database).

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

## 8. Google sign-in (optional)
The Google button appears in FinTrack once step 2 is saved. Do the steps in this order.

1. **Google Cloud console** (console.cloud.google.com), in a project of your own:
   - Google Auth Platform → Branding: app name, support email.
   - Audience: External. FinTrack only asks for name, email and profile.
   - Clients → Create client → **Web application**.
     - Authorized JavaScript origins: `https://<user>.github.io` and `http://localhost:5173`.
     - Authorized redirect URIs: `https://<project-ref>.supabase.co/auth/v1/callback` (Supabase
       shows this address on its Google provider page).
   - Keep the client ID and client secret for the next step. The secret goes only into Supabase,
     never into `.env.local` or the repository.
2. **Supabase → Authentication → Providers → Google**: enable it, paste the client ID and secret.
3. **Supabase → Authentication settings**: enable **manual linking**. Without it, "Connect" in
   Profile says that connecting is not switched on.
4. Keep **Confirm email** on (section 3).
5. **URL Configuration**: the Site URL and Redirect URLs of section 3 must include the address you
   open FinTrack at, with `/**`.

Then check, with a test account first: sign in with Google; sign in with a password and connect a
different Google address in Profile, Account and password; log out and sign in with that Google address (same data);
cancel once on Google's page; disconnect.
