-- =====================================================================================
-- FinTrack · Phase 10: deleting categories with their transactions, synced preferences
-- (FOR REVIEW: apply after Phase 9). Additive and idempotent (safe to run twice).
--
-- 1. category_usage / delete_category
--      move:  every transaction and schedule goes to another category of the same kind
--      purge: the transactions are deleted for good (balances, budgets, reports and goals
--             recalculate because they are all derived from what is left)
--    Both run in one database transaction: either everything happens or nothing does.
--    The category row itself is archived, as before, so retries are recognised.
--    Archiving without touching transactions keeps working the way it did.
-- 2. user_preferences: card order, hidden cards, accounts in the total, chart choice, category
--    order. One row per person, readable only by that person, written through one function.
--
-- The app works before this runs: preferences stay on the device and only "keep the
-- transactions" is offered when a category is deleted.
-- =====================================================================================

-- ---------- Categories ----------
alter table public.categories add column if not exists last_operation_id text;

-- What deleting a category would affect. Counts only what the person can see.
create or replace function public.category_usage(p_id uuid)
returns table (transaction_count bigint, schedule_count bigint)
language sql stable security invoker set search_path = '' as $$
  select
    (select count(*) from public.transactions t where t.category_id = p_id and t.user_id = (select auth.uid()) and t.deleted_at is null),
    (select count(*) from public.recurring_schedules s where s.category_id = p_id and s.user_id = (select auth.uid()) and s.deleted_at is null);
$$;

-- Returns how many visible transactions were moved or deleted.
-- p_expected_count is the number the person confirmed: if it changed since, nothing is deleted.
create or replace function public.delete_category(
  p_id uuid, p_mode text, p_target_id uuid, p_expected_count bigint, p_operation_id text
) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public._require_uid();
  v_category public.categories;
  v_target public.categories;
  v_count bigint;
  v_goals uuid[];
  v_goal uuid;
begin
  if p_operation_id is null or char_length(p_operation_id) = 0 then raise exception 'Missing operation id.' using errcode = '22023'; end if;
  if p_mode is null or p_mode not in ('move', 'purge') then raise exception 'Choose what happens to the transactions.' using errcode = '22023'; end if;

  -- Locked for the whole call: nothing new can be filed under it meanwhile.
  select * into v_category from public.categories where id = p_id and user_id = v_uid for update;
  if not found then raise exception 'Category not found.' using errcode = 'P0002'; end if;
  if v_category.last_operation_id = p_operation_id then return 0; end if; -- the same request again
  if v_category.archived_at is not null then raise exception 'This category was already deleted.' using errcode = 'P0002'; end if;
  if v_category.is_default then raise exception 'Built-in categories cannot be deleted. You can hide them instead.' using errcode = '22023'; end if;

  select count(*) into v_count from public.transactions where category_id = p_id and user_id = v_uid and deleted_at is null;

  if p_mode = 'move' then
    if p_target_id is null or p_target_id = p_id then raise exception 'Choose another category.' using errcode = '22023'; end if;
    select * into v_target from public.categories where id = p_target_id and user_id = v_uid for share;
    if not found then raise exception 'Choose one of your categories.' using errcode = '22023'; end if;
    if v_target.archived_at is not null then raise exception 'The category "%" has been deleted.', v_target.name using errcode = '22023'; end if;
    if v_target.kind <> v_category.kind then
      raise exception 'The category "%" is for %.', v_target.name, v_target.kind using errcode = '22023';
    end if;
    update public.transactions
      set category_id = v_target.id, category_name_snapshot = v_target.name, category_icon_snapshot = v_target.icon
      where category_id = p_id and user_id = v_uid;
    update public.recurring_schedules set category_id = v_target.id where category_id = p_id and user_id = v_uid;
  else
    if p_expected_count is null or p_expected_count <> v_count then
      raise exception 'This category now has % transaction(s). Check again before deleting them.', v_count using errcode = '40001';
    end if;
    select array_agg(distinct c.goal_id) into v_goals
      from public.goal_contributions c join public.transactions t on t.id = c.transaction_id
      where t.category_id = p_id and t.user_id = v_uid;
    -- Money taken out of a goal later may depend on a contribution that would disappear.
    if exists (
      select 1 from unnest(v_goals) g(id)
      where (select coalesce(sum(c.amount_minor), 0) from public.goal_contributions c left join public.transactions t on t.id = c.transaction_id
             where c.goal_id = g.id and (t.id is null or (t.deleted_at is null and t.category_id is distinct from p_id))) < 0
    ) then
      raise exception 'Some of these transactions paid for a savings goal that money was taken out of. Move them to another category instead.' using errcode = '22023';
    end if;
    -- Run history stays (it stops a date from being created twice) but no longer points anywhere.
    update public.recurring_runs r set transaction_id = null
      from public.transactions t where t.id = r.transaction_id and t.category_id = p_id and t.user_id = v_uid and r.user_id = v_uid;
    -- Ledger entries and goal contributions go with their transaction.
    delete from public.transactions where category_id = p_id and user_id = v_uid;
    -- A schedule without a category could only fail, so it waits until it gets a new one.
    update public.recurring_schedules set status = 'paused'
      where category_id = p_id and user_id = v_uid and status = 'active' and deleted_at is null;
    foreach v_goal in array coalesce(v_goals, '{}'::uuid[]) loop perform public._check_goal(v_goal); end loop;
  end if;

  -- Archiving also ends the category's budget (trigger categories_end_budget).
  update public.categories set archived_at = now(), last_operation_id = p_operation_id where id = p_id;
  if p_mode = 'move' and v_target.kind = 'expense' then perform public._check_budget(v_uid, v_target.id, current_date); end if;
  return v_count;
end;
$$;

-- ---------- Preferences ----------
create table if not exists public.user_preferences (
  user_id     uuid primary key references auth.users (id) on delete cascade,
  preferences jsonb not null default '{}'::jsonb
    check (jsonb_typeof(preferences) = 'object' and octet_length(preferences::text) <= 65536),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

alter table public.user_preferences enable row level security;
drop policy if exists "user_preferences_select_own" on public.user_preferences;
create policy "user_preferences_select_own" on public.user_preferences for select to authenticated using (user_id = (select auth.uid()));
revoke all on public.user_preferences from anon, authenticated;
grant select on public.user_preferences to authenticated;

-- Saves only the settings in p_patch, so two devices changing different things keep both.
-- Accounts left out of the total must be the person's own; others are dropped.
create or replace function public.save_user_preferences(p_patch jsonb)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public._require_uid();
  v_patch jsonb := p_patch;
  v_saved jsonb;
begin
  if v_patch is null or jsonb_typeof(v_patch) <> 'object' then raise exception 'Preferences must be an object.' using errcode = '22023'; end if;
  if v_patch ? 'excludedAccountIds' then
    if jsonb_typeof(v_patch -> 'excludedAccountIds') <> 'array' then raise exception 'Choose accounts from your list.' using errcode = '22023'; end if;
    v_patch := jsonb_set(v_patch, '{excludedAccountIds}', coalesce((
      select jsonb_agg(a.id::text order by x.position)
      from jsonb_array_elements_text(v_patch -> 'excludedAccountIds') with ordinality as x(id, position)
      join public.accounts a on a.id::text = x.id and a.user_id = v_uid), '[]'::jsonb));
  end if;
  insert into public.user_preferences as p (user_id, preferences) values (v_uid, v_patch)
  on conflict (user_id) do update set preferences = p.preferences || excluded.preferences, updated_at = now()
  returning p.preferences into v_saved;
  return v_saved;
end;
$$;

-- ---------- API surface ----------
revoke execute on function public.category_usage(uuid), public.delete_category(uuid, text, uuid, bigint, text), public.save_user_preferences(jsonb) from public, anon;
grant execute on function public.category_usage(uuid), public.delete_category(uuid, text, uuid, bigint, text), public.save_user_preferences(jsonb) to authenticated;

-- The app sees the new functions at once instead of after the next schema reload.
notify pgrst, 'reload schema';
