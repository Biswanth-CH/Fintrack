# Feedback by email: set-up

Feedback (Profile, Feedback) is saved in the `feedback` table and then emailed through Resend. Your address and the key live only in Supabase Vault. They are never in the app, the code or this folder.

## Steps, once

1. Supabase, SQL Editor: run `supabase/migrations/20261223100000_phase12_feedback.sql`.
2. Sign up at https://resend.com (free plan: 100 emails a day, 3,000 a month) **with the same address that should receive the feedback**. Without your own domain, Resend only delivers to the address of the account.
3. In Resend, API Keys: create a key with "Sending access" only, not full access.
4. In the SQL Editor, run these two lines with your own values, then clear the editor:

```sql
select vault.create_secret('YOUR_RESEND_KEY', 'resend_api_key');
select vault.create_secret('YOUR_EMAIL', 'feedback_email_to');
```

5. Send a test from the app. Check the spam folder the first time.

## Good to know

- Before step 1 the app says "Feedback isn't switched on yet". Before step 4 feedback is saved, but no email is sent.
- Read everything in Supabase, Table Editor, `feedback`. No user can read this table through the app.
- Sent while offline: it waits on the phone and goes out once, when the connection is back.
- At most 10 a day per person.
- Send the ones that had no email yet:

```sql
select public._email_feedback(id) from public.feedback where email_request_id is null;
```

- What Resend answered (kept for a few hours): `select id, status_code, content from net._http_response order by id desc limit 5;`
- Change a value: `select vault.update_secret((select id from vault.secrets where name = 'feedback_email_to'), 'NEW_EMAIL');`
- `pg_net` keeps a request, with its key, in a queue inside the database until it is sent. The app can't read that queue. It is the reason for a key that can only send.
- For other people to receive it, or to send from your own address, verify a domain in Resend and change `onboarding@resend.dev` in `_email_feedback`.

Sources: [Resend test domain](https://resend.com/docs/knowledge-base/403-error-resend-dev-domain), [Resend limits](https://resend.com/docs/knowledge-base/account-quotas-and-limits), [Supabase Vault](https://supabase.com/docs/guides/database/vault), [pg_net](https://supabase.com/docs/guides/database/extensions/pg_net).

There is no phone notification.
