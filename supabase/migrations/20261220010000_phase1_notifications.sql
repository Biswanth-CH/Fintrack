-- =====================================================================================
-- FinTrack · Phase 1: notifications  (FOR REVIEW — apply after the Phase 0 file)
-- Additive and idempotent. Notifications are created only by server functions
-- (public._notify) so a retried job can never duplicate one (unique dedupe_key per user).
-- Users may read them, mark them read and delete them.
-- =====================================================================================

create table if not exists public.notifications (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  kind        text not null check (char_length(kind) between 1 and 40),
  title       text not null check (char_length(title) between 1 and 120),
  body        text not null default '' check (char_length(body) <= 500),
  entity_type text check (entity_type in ('transaction', 'account', 'goal', 'budget', 'schedule')),
  entity_id   uuid,
  dedupe_key  text not null check (char_length(dedupe_key) between 1 and 200),
  read_at     timestamptz,
  created_at  timestamptz not null default now(),
  unique (user_id, dedupe_key)
);

create index if not exists notifications_user_created_idx on public.notifications (user_id, created_at desc);

alter table public.notifications enable row level security;

drop policy if exists "notifications_select_own" on public.notifications;
create policy "notifications_select_own" on public.notifications
  for select to authenticated using (user_id = (select auth.uid()));

drop policy if exists "notifications_update_own" on public.notifications;
create policy "notifications_update_own" on public.notifications
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

drop policy if exists "notifications_delete_own" on public.notifications;
create policy "notifications_delete_own" on public.notifications
  for delete to authenticated using (user_id = (select auth.uid()));

revoke all on public.notifications from anon, authenticated;
grant select, delete on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;

-- Server-side helper for later phases (autopay, goals, budgets, account events).
create or replace function public._notify(
  p_user_id uuid, p_kind text, p_title text, p_body text,
  p_entity_type text, p_entity_id uuid, p_dedupe_key text
) returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.notifications (user_id, kind, title, body, entity_type, entity_id, dedupe_key)
  values (p_user_id, p_kind, p_title, coalesce(p_body, ''), p_entity_type, p_entity_id, p_dedupe_key)
  on conflict (user_id, dedupe_key) do nothing;
$$;

revoke execute on function public._notify(uuid, text, text, text, text, uuid, text) from public, anon, authenticated;
