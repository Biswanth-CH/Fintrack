-- =====================================================================================
-- FinTrack · Phase 0 foundation  (FOR REVIEW — not applied anywhere yet)
--
-- Run ONLY on FinTrack's own, new Supabase project (never GymTrack's). Additive and
-- idempotent: safe to run twice; it drops nothing except its own trigger before re-creating it.
--
-- Creates
--   * public.profiles          one row per auth user (name, avatar, base currency, theme)
--   * handle_new_user()        trigger: creates the profile when someone signs up
--   * touch_row()              trigger: updated_at + version bump on every update
--   * storage bucket fintrack-avatars (private) + per-user folder policies
--
-- Later phases add accounts (incl. the mandatory Cash account, created by extending
-- handle_new_user), ledger, budgets, goals, cards, recurring, notifications, sync.
-- See docs/PHASE0_AUDIT.md §8 for the full design.
-- =====================================================================================

-- ---------- Shared trigger: updated_at + optimistic-concurrency version ----------
create or replace function public.touch_row()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  new.version := old.version + 1;
  -- Immutable columns: a client can never rewrite identity or creation time.
  new.created_at := old.created_at;
  return new;
end;
$$;

-- ---------- Profiles ----------
create table if not exists public.profiles (
  id               uuid primary key references auth.users (id) on delete cascade,
  full_name        text not null default '' check (char_length(full_name) <= 120),
  avatar_path      text check (avatar_path is null or char_length(avatar_path) <= 300),
  base_currency    text not null default 'INR' check (base_currency ~ '^[A-Z]{3}$'),
  theme_preference text not null default 'system' check (theme_preference in ('light', 'dark', 'system')),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  version          bigint not null default 1
);

comment on table public.profiles is 'FinTrack user profile; one row per auth user, created by handle_new_user().';

drop trigger if exists profiles_touch_row on public.profiles;
create trigger profiles_touch_row
  before update on public.profiles
  for each row execute function public.touch_row();

-- The id can never change (the update policy also pins it to auth.uid()).
create or replace function public.profiles_lock_id()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.id <> old.id then
    raise exception 'profiles.id cannot change' using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_lock_id on public.profiles;
create trigger profiles_lock_id
  before update on public.profiles
  for each row execute function public.profiles_lock_id();

alter table public.profiles enable row level security;

-- Read and update your own profile only. No insert / delete policy: rows are created by the
-- signup trigger and removed by the auth.users cascade.
drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own" on public.profiles
  for select to authenticated
  using (id = (select auth.uid()));

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- Supabase grants ALL on new public tables by default. Narrow it: signed-in users may read
-- their row and change only these four columns (version / timestamps are trigger-managed).
revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (full_name, avatar_path, base_currency, theme_preference) on public.profiles to authenticated;

-- ---------- Signup trigger (Supabase "managing user data" pattern) ----------
-- SECURITY DEFINER so the auth service can write public.profiles; empty search_path and
-- fully-qualified names so it cannot be hijacked. Keep it minimal: an error here blocks signup.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name)
  values (
    new.id,
    left(coalesce(new.raw_user_meta_data ->> 'full_name', ''), 120)
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

-- Not callable through the API (it is only a trigger).
revoke execute on function public.handle_new_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Backfill: users who signed up before this migration (e.g. while testing) get a profile.
insert into public.profiles (id, full_name)
select u.id, left(coalesce(u.raw_user_meta_data ->> 'full_name', ''), 120)
from auth.users u
on conflict (id) do nothing;

-- ---------- Avatar storage ----------
-- Private bucket; object path: <auth.uid()>/<file name>. 2 MB, images only.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fintrack-avatars', 'fintrack-avatars', false, 2097152, array['image/webp', 'image/jpeg', 'image/png'])
on conflict (id) do nothing;

drop policy if exists "fintrack_avatars_select_own" on storage.objects;
create policy "fintrack_avatars_select_own" on storage.objects
  for select to authenticated
  using (bucket_id = 'fintrack-avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "fintrack_avatars_insert_own" on storage.objects;
create policy "fintrack_avatars_insert_own" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'fintrack-avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "fintrack_avatars_update_own" on storage.objects;
create policy "fintrack_avatars_update_own" on storage.objects
  for update to authenticated
  using (bucket_id = 'fintrack-avatars' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'fintrack-avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "fintrack_avatars_delete_own" on storage.objects;
create policy "fintrack_avatars_delete_own" on storage.objects
  for delete to authenticated
  using (bucket_id = 'fintrack-avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
