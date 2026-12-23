-- =====================================================================================
-- FinTrack · Phase 12: feedback  (FOR REVIEW: apply after Phase 11)
-- Additive and idempotent (safe to run twice).
--
-- A rating (1 to 5) and a suggestion, saved first and then emailed. People can send feedback but
-- never read any, not even their own: read it in the Table Editor.
--
-- The email goes out through Resend. The address and the key are NOT in this file: they are two
-- Vault secrets, feedback_email_to and resend_api_key (see notes/FEEDBACK_EMAIL.md). Without
-- them feedback is still saved, only no email is sent.
-- =====================================================================================

create table if not exists public.feedback (
  id               uuid primary key,
  user_id          uuid not null references auth.users (id) on delete cascade,
  app              text not null default 'fintrack' check (app in ('fintrack', 'gymtrack')),
  rating           smallint not null check (rating between 1 and 5),
  message          text not null default '' check (char_length(message) <= 2000),
  created_at       timestamptz not null default now(),
  -- The request that carried the email; null when none was sent.
  email_request_id bigint
);
create index if not exists feedback_user_idx on public.feedback (user_id, created_at);

alter table public.feedback enable row level security;
revoke all on public.feedback from anon, authenticated;

-- Sends requests   from the database. Already there on some projects.
do $$
begin
  create extension if not exists pg_net with schema extensions;
exception when others then
  raise notice 'pg_net is not available here: feedback is saved, but no email is sent (%).', sqlerrm;
end $$;

-- Emails one saved feedback. A problem here never stops the feedback from being saved.
create or replace function public._email_feedback(p_id uuid)
returns bigint language plpgsql security definer set search_path = '' as $$
declare
  f public.feedback;
  v_key text;
  v_to text;
  v_name text;
  v_from text;
  v_app text;
  v_request bigint;
begin
  select * into f from public.feedback where id = p_id;
  if f.id is null then return null; end if;
  execute 'select decrypted_secret from vault.decrypted_secrets where name = $1' into v_key using 'resend_api_key';
  execute 'select decrypted_secret from vault.decrypted_secrets where name = $1' into v_to using 'feedback_email_to';
  if coalesce(v_key, '') = '' or coalesce(v_to, '') = '' then return null; end if;
  execute 'select email from auth.users where id = $1' into v_from using f.user_id;
  select full_name into v_name from public.profiles where id = f.user_id;
  v_app := case f.app when 'gymtrack' then 'GymTrack' else 'FinTrack' end;
  execute 'select net.http_post(url := $1, body := $2, headers := $3, timeout_milliseconds := 10000)' into v_request
  using
    'https://api.resend.com/emails',
    jsonb_strip_nulls(jsonb_build_object(
      'from', v_app || ' feedback <onboarding@resend.dev>',
      'to', jsonb_build_array(v_to),
      'reply_to', v_from,
      'subject', v_app || ' feedback: ' || f.rating || ' of 5',
      'text', 'Rating: ' || f.rating || ' of 5' || e'\n\n' || coalesce(nullif(f.message, ''), '(no suggestion written)')
              || e'\n\n' || 'From: ' || coalesce(nullif(v_name, ''), 'no name') || coalesce(', ' || v_from, ''))),
    jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_key, 'Idempotency-Key', 'feedback-' || f.id);
  update public.feedback set email_request_id = v_request where id = f.id;
  return v_request;
exception when others then
  raise warning 'Feedback % was saved, but not emailed: %', p_id, sqlerrm;
  return null;
end;
$$;

-- p_id comes from the device, so sending the same feedback again (after a lost connection) changes nothing.
create or replace function public.submit_feedback(p_id uuid, p_rating int, p_message text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public._require_uid();
  v_message text := btrim(coalesce(p_message, ''));
begin
  if p_id is null then raise exception 'Feedback needs an id.' using errcode = '22023'; end if;
  if p_rating is null or p_rating not between 1 and 5 then raise exception 'Choose 1 to 5 stars.' using errcode = '22023'; end if;
  if char_length(v_message) > 2000 then raise exception 'Keep it under 2000 characters.' using errcode = '22023'; end if;
  if exists (select 1 from public.feedback where id = p_id) then return; end if;
  -- One at a time per person, so the daily limit can't be passed by sending many at once.
  perform pg_advisory_xact_lock(hashtextextended('feedback:' || v_uid, 0));
  if (select count(*) from public.feedback where user_id = v_uid and created_at > now() - interval '1 day') >= 10 then
    raise exception 'That is a lot of feedback for one day. Send more tomorrow.' using errcode = '22023';
  end if;
  insert into public.feedback (id, user_id, app, rating, message) values (p_id, v_uid, 'fintrack', p_rating, v_message)
  on conflict (id) do nothing;
  if found then perform public._email_feedback(p_id); end if;
end;
$$;

-- ---------- API surface ----------
revoke execute on function public._email_feedback(uuid), public.submit_feedback(uuid, int, text) from public, anon, authenticated;
grant execute on function public.submit_feedback(uuid, int, text) to authenticated;
