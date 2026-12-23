-- =====================================================================================
-- FinTrack · Phase 13: cleared notifications stay cleared  (apply after Phase 12)
-- Additive and idempotent (safe to run twice). Works with older versions of the app too.
--
-- A notification deleted in the app used to take its dedupe_key with it, so the server could write the
-- same alert again. Now the row stays, marked as dismissed and never shown.
-- =====================================================================================

alter table public.notifications add column if not exists dismissed_at timestamptz;

drop policy if exists "notifications_select_own" on public.notifications;
create policy "notifications_select_own" on public.notifications
  for select to authenticated using (user_id = (select auth.uid()) and dismissed_at is null);

-- Deleting from the app dismisses instead. Row-level security has already limited it to the person's own
-- rows. Everything else (deleting a user, the SQL Editor) still deletes.
create or replace function public._dismiss_notification()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(current_setting('role', true), '') <> 'authenticated' then return old; end if;
  update public.notifications set dismissed_at = coalesce(dismissed_at, now()), read_at = coalesce(read_at, now()) where id = old.id;
  return null;
end;
$$;
revoke execute on function public._dismiss_notification() from public, anon, authenticated;

drop trigger if exists notifications_dismiss on public.notifications;
create trigger notifications_dismiss before delete on public.notifications
  for each row execute function public._dismiss_notification();
