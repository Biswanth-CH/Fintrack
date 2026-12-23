-- =====================================================================================
-- FinTrack · Phase 16: subcategories, and the custom report in Reports  (apply after Phase 15)
-- Safe to run twice. Changes no transaction, total or budget by itself.
--
-- A subcategory belongs to one category, and is an extra label on a transaction or recurring item. The
-- transaction keeps its category, so every total, budget, group, report and alert counts exactly as before.
-- Deleting a subcategory only takes the label away. A category can become a subcategory of another one,
-- and a subcategory a category of its own. Its transactions follow, past ones too.
--
-- Whether the app shows them is a setting (off at first). Turning it off keeps everything stored here.
-- An older copy of the app keeps working, and leaves the label alone unless it changes the category.
-- Without this file the app works as before and says that subcategories and the custom report need it.
-- =====================================================================================

create table if not exists public.subcategories (
  id          uuid primary key,
  user_id     uuid not null references auth.users (id) on delete cascade,
  category_id uuid not null,
  name        text not null check (name = btrim(name) and char_length(name) between 1 and 40),
  archived_at timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  version     bigint not null default 1,
  unique (id, user_id),
  foreign key (category_id, user_id) references public.categories (id, user_id)
);
create unique index if not exists subcategories_unique_active_name on public.subcategories (category_id, lower(name)) where archived_at is null;
create index if not exists subcategories_user_idx on public.subcategories (user_id, category_id);

drop trigger if exists subcategories_touch_row on public.subcategories;
create trigger subcategories_touch_row before update on public.subcategories
  for each row execute function public.touch_row();

-- Read by its owner only, written only through the functions below.
alter table public.subcategories enable row level security;
drop policy if exists "subcategories_select_own" on public.subcategories;
create policy "subcategories_select_own" on public.subcategories for select to authenticated using (user_id = (select auth.uid()));
revoke all on public.subcategories from anon, authenticated;
grant select on public.subcategories to authenticated;

alter table public.transactions add column if not exists subcategory_id uuid;
alter table public.recurring_schedules add column if not exists subcategory_id uuid;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'transactions_subcategory_fk') then
    alter table public.transactions
      add constraint transactions_subcategory_fk foreign key (subcategory_id, user_id) references public.subcategories (id, user_id);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'recurring_schedules_subcategory_fk') then
    alter table public.recurring_schedules
      add constraint recurring_schedules_subcategory_fk foreign key (subcategory_id, user_id) references public.subcategories (id, user_id);
  end if;
end;
$$;
create index if not exists transactions_subcategory_idx on public.transactions (subcategory_id, occurred_on desc) where subcategory_id is not null;

-- ---------- Checks ----------
-- It must be the person's own and of the chosen category. One deleted since may stay where it was.
create or replace function public._check_subcategory(p_uid uuid, p_id uuid, p_category_id uuid, p_current uuid)
returns void language plpgsql stable set search_path = '' as $$
declare v_sub public.subcategories;
begin
  if p_id is null then return; end if;
  select * into v_sub from public.subcategories where id = p_id and user_id = p_uid;
  if not found or v_sub.category_id is distinct from p_category_id then
    raise exception 'Choose a subcategory of this category.' using errcode = '22023';
  end if;
  if v_sub.archived_at is not null and p_current is distinct from p_id then
    raise exception 'The subcategory "%" has been deleted.', v_sub.name using errcode = '22023';
  end if;
end;
$$;

-- The same subcategory if it is in this category, else the one there with the same name, else none.
create or replace function public._subcategory_in(p_id uuid, p_category_id uuid)
returns uuid language sql stable set search_path = '' as $$
  select o.id from public.subcategories s
  join public.subcategories o on o.category_id = p_category_id and (o.id = s.id or lower(o.name) = lower(s.name))
  where s.id = p_id and s.archived_at is null and o.archived_at is null
  order by (o.id = s.id) desc limit 1;
$$;

-- ---------- Add, rename, delete ----------
create or replace function public.save_subcategory(p_id uuid, p_category_id uuid, p_name text)
returns public.subcategories
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public._require_uid();
  v_category public.categories;
  v_row public.subcategories;
  v_name text := btrim(coalesce(p_name, ''));
begin
  if p_id is null then raise exception 'Missing id.' using errcode = '22023'; end if;
  if char_length(v_name) = 0 then raise exception 'Give the subcategory a name.' using errcode = '22023'; end if;
  if char_length(v_name) > 40 then raise exception 'Keep the name under 40 characters.' using errcode = '22023'; end if;
  -- Locked, so the category can't be deleted meanwhile, and the same name can't be added twice.
  select * into v_category from public.categories where id = p_category_id and user_id = v_uid for update;
  if not found then raise exception 'Choose one of your categories.' using errcode = '22023'; end if;
  if v_category.archived_at is not null then raise exception 'The category "%" has been deleted.', v_category.name using errcode = '22023'; end if;
  select * into v_row from public.subcategories where id = p_id for update;
  if found then
    if v_row.user_id <> v_uid then raise exception 'Subcategory not found.' using errcode = 'P0002'; end if;
    if v_row.archived_at is not null then raise exception 'This subcategory was deleted.' using errcode = 'P0002'; end if;
    if v_row.category_id <> p_category_id then raise exception 'A subcategory stays in its category.' using errcode = '22023'; end if;
  end if;
  if exists (select 1 from public.subcategories where category_id = p_category_id and archived_at is null and lower(name) = lower(v_name) and id <> p_id) then
    raise exception '"%" already has a subcategory with this name.', v_category.name using errcode = '22023';
  end if;
  insert into public.subcategories as s (id, user_id, category_id, name) values (p_id, v_uid, p_category_id, v_name)
  on conflict (id) do update set name = excluded.name
  returning * into v_row;
  return v_row;
end;
$$;

-- Transactions keep their category. The row stays, archived, so a repeated request changes nothing.
create or replace function public.delete_subcategory(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := public._require_uid();
begin
  update public.subcategories set archived_at = now() where id = p_id and user_id = v_uid and archived_at is null;
  if not found and not exists (select 1 from public.subcategories where id = p_id and user_id = v_uid) then
    raise exception 'Subcategory not found.' using errcode = 'P0002';
  end if;
end;
$$;

-- ---------- Income / expense with a subcategory ----------
-- save_transaction of Phase 5, with the subcategory.
create or replace function public.save_entry(
  p_id uuid, p_kind text, p_account_id uuid, p_amount_minor bigint, p_occurred_on date,
  p_description text, p_notes text, p_category_id uuid, p_payment_method text,
  p_subcategory_id uuid, p_expected_version bigint, p_operation_id text
) returns public.transactions
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public._require_uid();
  v_lock record;
  v_existing public.transactions;
  v_account public.accounts;
  v_category public.categories;
  v_row public.transactions;
begin
  if p_operation_id is null or char_length(p_operation_id) = 0 then raise exception 'Missing operation id.' using errcode = '22023'; end if;
  select * into v_lock from public._lock_transaction(v_uid, p_id, p_expected_version, p_operation_id);
  v_existing := v_lock.o_row;
  if v_lock.o_replay then return v_existing; end if;
  if v_existing.id is null and p_expected_version is not null then
    raise exception 'This transaction no longer exists.' using errcode = 'P0002';
  end if;
  if v_existing.id is not null and v_existing.kind not in ('income', 'expense') then
    raise exception 'Only income and expenses can be edited here.' using errcode = '22023';
  end if;

  if p_kind not in ('income', 'expense') then raise exception 'Choose Income or Expense.' using errcode = '22023'; end if;
  if p_amount_minor is null or p_amount_minor <= 0 then raise exception 'Amount must be greater than zero.' using errcode = '22023'; end if;
  if p_occurred_on is null then raise exception 'Choose a date.' using errcode = '22023'; end if;
  if char_length(btrim(coalesce(p_description, ''))) = 0 then raise exception 'Enter a description.' using errcode = '22023'; end if;

  v_account := public._owned_account(v_uid, p_account_id,
    v_existing.id is not null and exists (select 1 from public.ledger_entries where transaction_id = p_id and account_id = p_account_id));
  perform public._check_payment(p_kind, p_payment_method, v_account);

  if p_category_id is not null then
    select * into v_category from public.categories where id = p_category_id and user_id = v_uid;
    if not found then raise exception 'Choose one of your categories.' using errcode = '22023'; end if;
    if v_category.kind <> p_kind then
      raise exception 'The category "%" is for %.', v_category.name, v_category.kind using errcode = '22023';
    end if;
    if v_category.archived_at is not null and v_existing.category_id is distinct from p_category_id then
      raise exception 'The category "%" has been deleted.', v_category.name using errcode = '22023';
    end if;
  end if;

  perform public._check_subcategory(v_uid, p_subcategory_id, p_category_id, v_existing.subcategory_id);

  if v_existing.id is null then
    insert into public.transactions (id, user_id, kind, occurred_on, description, notes, category_id, subcategory_id, category_name_snapshot,
      category_icon_snapshot, payment_method, idempotency_key, last_operation_id)
    values (p_id, v_uid, p_kind, p_occurred_on, btrim(p_description), coalesce(p_notes, ''), p_category_id, p_subcategory_id, v_category.name,
      v_category.icon, p_payment_method, p_operation_id, p_operation_id)
    returning * into v_row;
  else
    update public.transactions
      set kind = p_kind, occurred_on = p_occurred_on, description = btrim(p_description), notes = coalesce(p_notes, ''),
          category_id = p_category_id, subcategory_id = p_subcategory_id, category_name_snapshot = v_category.name, category_icon_snapshot = v_category.icon,
          payment_method = p_payment_method, last_operation_id = p_operation_id
      where id = p_id
      returning * into v_row;
    delete from public.ledger_entries where transaction_id = p_id;
  end if;

  insert into public.ledger_entries (user_id, transaction_id, account_id, amount_minor, currency)
  values (v_uid, p_id, p_account_id, case when p_kind = 'income' then p_amount_minor else -p_amount_minor end, v_account.currency);
  return v_row;
end;
$$;

-- What an older copy of the app calls: the label stays, unless the category changes.
create or replace function public.save_transaction(
  p_id uuid, p_kind text, p_account_id uuid, p_amount_minor bigint, p_occurred_on date,
  p_description text, p_notes text, p_category_id uuid, p_payment_method text,
  p_expected_version bigint, p_operation_id text
) returns public.transactions
language sql security definer set search_path = '' as $$
  select public.save_entry(p_id, p_kind, p_account_id, p_amount_minor, p_occurred_on, p_description, p_notes, p_category_id, p_payment_method,
    (select t.subcategory_id from public.transactions t join public.subcategories s on s.id = t.subcategory_id
      where t.id = p_id and t.user_id = (select auth.uid()) and s.category_id = p_category_id),
    p_expected_version, p_operation_id);
$$;

-- ---------- Recurring items with a subcategory ----------
-- save_schedule of Phase 7, with the subcategory.
create or replace function public.save_recurring(
  p_id uuid, p_name text, p_kind text, p_amount_minor bigint, p_account_id uuid, p_category_id uuid, p_description text,
  p_payment_method text, p_goal_id uuid, p_frequency text, p_start_on date, p_end_on date, p_time_zone text,
  p_subcategory_id uuid, p_expected_version bigint, p_operation_id text
) returns public.recurring_schedules
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public._require_uid();
  v_old public.recurring_schedules;
  v_new public.recurring_schedules;
  v_account public.accounts;
  v_category public.categories;
  v_goal public.savings_goals;
  v_timing_changed boolean;
begin
  if p_operation_id is null or char_length(p_operation_id) = 0 then raise exception 'Missing operation id.' using errcode = '22023'; end if;
  select * into v_old from public.recurring_schedules where id = p_id for update;
  if found then
    if v_old.user_id <> v_uid then raise exception 'Schedule not found.' using errcode = 'P0002'; end if;
    if v_old.last_operation_id = p_operation_id then return v_old; end if;
    if v_old.deleted_at is not null then raise exception 'This schedule was deleted.' using errcode = 'P0002'; end if;
    if p_expected_version is null or v_old.version <> p_expected_version then
      raise exception 'This schedule was changed on another device. Reload and try again.' using errcode = '40001';
    end if;
  elsif p_expected_version is not null then
    raise exception 'This schedule no longer exists.' using errcode = 'P0002';
  end if;

  if char_length(btrim(coalesce(p_name, ''))) = 0 then raise exception 'Give the schedule a name.' using errcode = '22023'; end if;
  if char_length(btrim(p_name)) > 60 then raise exception 'Keep the name under 60 characters.' using errcode = '22023'; end if;
  if p_kind not in ('income', 'expense') then raise exception 'Choose income or expense.' using errcode = '22023'; end if;
  if coalesce(p_amount_minor, 0) <= 0 then raise exception 'Amount must be greater than zero.' using errcode = '22023'; end if;
  if p_frequency not in ('daily', 'weekly', 'monthly', 'yearly') then raise exception 'Choose how often it repeats.' using errcode = '22023'; end if;
  if p_start_on is null then raise exception 'Choose a start date.' using errcode = '22023'; end if;
  if p_end_on is not null and p_end_on < p_start_on then raise exception 'The end date must be after the start date.' using errcode = '22023'; end if;
  if p_time_zone is null or not exists (select 1 from pg_catalog.pg_timezone_names where name = p_time_zone) then
    raise exception 'Unknown time zone.' using errcode = '22023';
  end if;
  if char_length(coalesce(p_description, '')) > 140 then raise exception 'Keep the description under 140 characters.' using errcode = '22023'; end if;

  -- Autopay requires a selected eligible account.
  v_account := public._owned_account(v_uid, p_account_id, false);
  perform public._check_payment(p_kind, p_payment_method, v_account);
  select * into v_category from public.categories where id = p_category_id and user_id = v_uid;
  if not found then raise exception 'Choose a category.' using errcode = '22023'; end if;
  if v_category.kind <> p_kind then raise exception 'The category "%" is for %.', v_category.name, v_category.kind using errcode = '22023'; end if;
  if v_category.archived_at is not null then raise exception 'The category "%" has been deleted.', v_category.name using errcode = '22023'; end if;
  perform public._check_subcategory(v_uid, p_subcategory_id, p_category_id, v_old.subcategory_id);
  if p_goal_id is not null then
    select * into v_goal from public.savings_goals where id = p_goal_id and user_id = v_uid and deleted_at is null;
    if not found then raise exception 'Choose one of your goals.' using errcode = '22023'; end if;
    if v_goal.currency <> v_account.currency then
      raise exception 'The goal is in % but the account is in %.', v_goal.currency, v_account.currency using errcode = '22023';
    end if;
  end if;

  if v_old.id is null then
    v_new := row(p_id, v_uid, btrim(p_name), p_kind, p_amount_minor, v_account.currency, p_account_id, p_category_id,
      coalesce(btrim(p_description), ''), p_payment_method, p_goal_id, p_frequency, p_start_on, p_end_on,
      extract(day from p_start_on)::smallint, 0, null, null, p_time_zone, 'active', null, p_operation_id, now(), now(), 1, p_subcategory_id)::public.recurring_schedules;
    v_new := public._reschedule(v_new);
    insert into public.recurring_schedules select v_new.*;
  else
    v_new := v_old;
    v_timing_changed := v_old.frequency <> p_frequency or v_old.start_on <> p_start_on or v_old.end_on is distinct from p_end_on
      or v_old.time_zone <> p_time_zone;
    v_new.name := btrim(p_name); v_new.kind := p_kind; v_new.amount_minor := p_amount_minor; v_new.currency := v_account.currency;
    v_new.account_id := p_account_id; v_new.category_id := p_category_id; v_new.description := coalesce(btrim(p_description), '');
    v_new.payment_method := p_payment_method; v_new.goal_id := p_goal_id; v_new.frequency := p_frequency; v_new.start_on := p_start_on;
    v_new.end_on := p_end_on; v_new.time_zone := p_time_zone; v_new.anchor_day := extract(day from p_start_on)::smallint;
    if v_timing_changed then
      if v_new.status = 'ended' then v_new.status := 'active'; end if;
      v_new := public._reschedule(v_new);
    end if;
    update public.recurring_schedules set
      name = v_new.name, kind = v_new.kind, amount_minor = v_new.amount_minor, currency = v_new.currency, account_id = v_new.account_id,
      category_id = v_new.category_id, subcategory_id = p_subcategory_id, description = v_new.description, payment_method = v_new.payment_method, goal_id = v_new.goal_id,
      frequency = v_new.frequency, start_on = v_new.start_on, end_on = v_new.end_on, anchor_day = v_new.anchor_day,
      occurrence_index = v_new.occurrence_index, next_run_on = v_new.next_run_on, time_zone = v_new.time_zone, status = v_new.status,
      last_operation_id = p_operation_id
    where id = p_id;
  end if;
  select * into v_new from public.recurring_schedules where id = p_id;
  return v_new;
end;
$$;

create or replace function public.save_schedule(
  p_id uuid, p_name text, p_kind text, p_amount_minor bigint, p_account_id uuid, p_category_id uuid, p_description text,
  p_payment_method text, p_goal_id uuid, p_frequency text, p_start_on date, p_end_on date, p_time_zone text,
  p_expected_version bigint, p_operation_id text
) returns public.recurring_schedules
language sql security definer set search_path = '' as $$
  select public.save_recurring(p_id, p_name, p_kind, p_amount_minor, p_account_id, p_category_id, p_description, p_payment_method, p_goal_id,
    p_frequency, p_start_on, p_end_on, p_time_zone,
    (select r.subcategory_id from public.recurring_schedules r join public.subcategories s on s.id = r.subcategory_id
      where r.id = p_id and r.user_id = (select auth.uid()) and s.category_id = p_category_id),
    p_expected_version, p_operation_id);
$$;

-- A transaction made by a schedule gets the schedule's subcategory.
create or replace function public.transactions_from_schedule()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.subcategory_id := (
    select s.id from public.recurring_schedules r join public.subcategories s on s.id = r.subcategory_id
    where r.id = new.recurring_schedule_id and r.user_id = new.user_id and s.category_id = new.category_id and s.archived_at is null);
  return new;
end;
$$;
drop trigger if exists transactions_from_schedule on public.transactions;
create trigger transactions_from_schedule before insert on public.transactions
  for each row when (new.recurring_schedule_id is not null and new.subcategory_id is null) execute function public.transactions_from_schedule();

-- ---------- Deleting a category ----------
-- As in Phase 15. Its subcategories go with it, or move with its transactions.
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

  select count(*) into v_count from public.transactions where category_id = p_id and user_id = v_uid and deleted_at is null;

  if p_mode = 'move' then
    if p_target_id is null or p_target_id = p_id then raise exception 'Choose another category.' using errcode = '22023'; end if;
    select * into v_target from public.categories where id = p_target_id and user_id = v_uid for share;
    if not found then raise exception 'Choose one of your categories.' using errcode = '22023'; end if;
    if v_target.archived_at is not null then raise exception 'The category "%" has been deleted.', v_target.name using errcode = '22023'; end if;
    if v_target.kind <> v_category.kind then
      raise exception 'The category "%" is for %.', v_target.name, v_target.kind using errcode = '22023';
    end if;
    -- Its subcategories move along. One the other category already has, by name, is joined with it.
    update public.subcategories s set category_id = v_target.id
      where s.category_id = p_id and s.user_id = v_uid and s.archived_at is null
        and not exists (select 1 from public.subcategories o where o.category_id = v_target.id and o.archived_at is null and lower(o.name) = lower(s.name));
    update public.transactions t
      set category_id = v_target.id, category_name_snapshot = v_target.name, category_icon_snapshot = v_target.icon,
          subcategory_id = public._subcategory_in(t.subcategory_id, v_target.id)
      where t.category_id = p_id and t.user_id = v_uid;
    update public.recurring_schedules r
      set category_id = v_target.id, subcategory_id = public._subcategory_in(r.subcategory_id, v_target.id)
      where r.category_id = p_id and r.user_id = v_uid;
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

  update public.subcategories set archived_at = now() where category_id = p_id and user_id = v_uid and archived_at is null;
  -- Archiving also ends the category's budget (trigger categories_end_budget).
  update public.categories set archived_at = now(), last_operation_id = p_operation_id where id = p_id;
  if p_mode = 'move' and v_target.kind = 'expense' then perform public._check_budget(v_uid, v_target.id, current_date); end if;
  return v_count;
end;
$$;

-- ---------- A category becomes a subcategory, and back ----------
-- Everything filed under p_id moves to p_parent_id with p_id's name as its subcategory. What had a
-- subcategory of its own keeps that one, which moves along: there is only one level. Returns how many
-- transactions moved. Its monthly limit ends, as when a category is deleted.
create or replace function public.category_to_subcategory(p_id uuid, p_parent_id uuid, p_subcategory_id uuid, p_operation_id text)
returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public._require_uid();
  v_category public.categories;
  v_parent public.categories;
  v_sub uuid;
  v_count bigint;
begin
  if p_operation_id is null or char_length(p_operation_id) = 0 or p_subcategory_id is null then raise exception 'Missing operation id.' using errcode = '22023'; end if;
  if p_parent_id is null or p_parent_id = p_id then raise exception 'Choose another category.' using errcode = '22023'; end if;
  -- Both locked in one order, so two of these at once can't wait for each other.
  perform 1 from public.categories where id in (p_id, p_parent_id) and user_id = v_uid order by id for update;
  select * into v_category from public.categories where id = p_id and user_id = v_uid;
  if not found then raise exception 'Category not found.' using errcode = 'P0002'; end if;
  if v_category.archived_at is not null then
    if v_category.last_operation_id = p_operation_id then return 0; end if; -- the same request again
    raise exception 'The category "%" has been deleted.', v_category.name using errcode = 'P0002';
  end if;
  select * into v_parent from public.categories where id = p_parent_id and user_id = v_uid;
  if not found then raise exception 'Choose one of your categories.' using errcode = '22023'; end if;
  if v_parent.archived_at is not null then raise exception 'The category "%" has been deleted.', v_parent.name using errcode = '22023'; end if;
  if v_parent.kind <> v_category.kind then raise exception 'The category "%" is for %.', v_parent.name, v_parent.kind using errcode = '22023'; end if;

  update public.subcategories s set category_id = p_parent_id
    where s.category_id = p_id and s.user_id = v_uid and s.archived_at is null
      and not exists (select 1 from public.subcategories o where o.category_id = p_parent_id and o.archived_at is null and lower(o.name) = lower(s.name));
  select id into v_sub from public.subcategories where category_id = p_parent_id and archived_at is null and lower(name) = lower(btrim(v_category.name));
  if v_sub is null then
    v_sub := p_subcategory_id;
    insert into public.subcategories (id, user_id, category_id, name) values (v_sub, v_uid, p_parent_id, btrim(v_category.name));
  end if;

  select count(*) into v_count from public.transactions where category_id = p_id and user_id = v_uid and deleted_at is null;
  update public.transactions t
    set category_id = v_parent.id, category_name_snapshot = v_parent.name, category_icon_snapshot = v_parent.icon,
        subcategory_id = coalesce(public._subcategory_in(t.subcategory_id, v_parent.id), v_sub)
    where t.category_id = p_id and t.user_id = v_uid;
  update public.recurring_schedules r
    set category_id = v_parent.id, subcategory_id = coalesce(public._subcategory_in(r.subcategory_id, v_parent.id), v_sub)
    where r.category_id = p_id and r.user_id = v_uid;
  update public.subcategories set archived_at = now() where category_id = p_id and user_id = v_uid and archived_at is null;
  update public.categories set archived_at = now(), last_operation_id = p_operation_id where id = p_id;
  if v_parent.kind = 'expense' then perform public._check_budget(v_uid, v_parent.id, current_date); end if;
  return v_count;
end;
$$;

-- The other way round: a new category with the subcategory's name, which takes its transactions along.
create or replace function public.subcategory_to_category(p_id uuid, p_category_id uuid, p_icon text, p_operation_id text)
returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public._require_uid();
  v_sub public.subcategories;
  v_parent public.categories;
  v_count bigint;
begin
  if p_operation_id is null or char_length(p_operation_id) = 0 or p_category_id is null then raise exception 'Missing operation id.' using errcode = '22023'; end if;
  if exists (select 1 from public.categories where id = p_category_id and user_id = v_uid and last_operation_id = p_operation_id) then return 0; end if; -- the same request again
  select * into v_sub from public.subcategories where id = p_id and user_id = v_uid;
  if not found then raise exception 'Subcategory not found.' using errcode = 'P0002'; end if;
  -- The category first, as everywhere else, then the subcategory as it is by now.
  select * into v_parent from public.categories where id = v_sub.category_id and user_id = v_uid for update;
  select * into v_sub from public.subcategories where id = p_id for update;
  if v_sub.archived_at is not null or v_sub.category_id <> v_parent.id then raise exception 'This subcategory was changed meanwhile. Try again.' using errcode = '40001'; end if;
  if exists (select 1 from public.categories where user_id = v_uid and kind = v_parent.kind and archived_at is null and lower(btrim(name)) = lower(v_sub.name)) then
    raise exception 'You already have a category called "%".', v_sub.name using errcode = '22023';
  end if;
  insert into public.categories (id, user_id, kind, name, icon, last_operation_id) values (p_category_id, v_uid, v_parent.kind, v_sub.name, p_icon, p_operation_id);
  select count(*) into v_count from public.transactions where subcategory_id = p_id and user_id = v_uid and deleted_at is null;
  update public.transactions
    set category_id = p_category_id, category_name_snapshot = v_sub.name, category_icon_snapshot = p_icon, subcategory_id = null
    where subcategory_id = p_id and user_id = v_uid;
  update public.recurring_schedules set category_id = p_category_id, subcategory_id = null where subcategory_id = p_id and user_id = v_uid;
  update public.subcategories set archived_at = now() where id = p_id;
  return v_count;
end;
$$;

-- ---------- History ----------
-- As in Phase 3, with the subcategory at the end, also found by the search.
create or replace view public.transaction_list with (security_invoker = true) as
select
  t.id, t.user_id, t.kind, t.occurred_on, t.description, t.notes, t.category_id,
  t.category_name_snapshot as category_name, t.category_icon_snapshot as category_icon,
  t.payment_method, t.transfer_rate, t.version, t.created_at, t.updated_at,
  p.account_id as primary_account_id, p.amount_minor as primary_amount_minor, p.currency as primary_currency, pa.name as primary_account_name,
  c.account_id as counter_account_id, c.amount_minor as counter_amount_minor, c.currency as counter_currency, ca.name as counter_account_name,
  abs(p.amount_minor) as abs_amount_minor,
  lower(concat_ws(' ', t.description, t.category_name_snapshot, s.name, pa.name, ca.name)) as search_text,
  s.id as subcategory_id, s.name as subcategory_name
from public.transactions t
left join lateral (
  select e.account_id, e.amount_minor, e.currency from public.ledger_entries e
  where e.transaction_id = t.id order by e.amount_minor asc limit 1
) p on true
left join lateral (
  select e.account_id, e.amount_minor, e.currency from public.ledger_entries e
  where e.transaction_id = t.id and t.kind in ('transfer', 'card_payment') and e.amount_minor > 0 limit 1
) c on true
left join public.accounts pa on pa.id = p.account_id
left join public.accounts ca on ca.id = c.account_id
left join public.subcategories s on s.id = t.subcategory_id and s.archived_at is null
where t.deleted_at is null;

-- ---------- Custom report in Reports ----------
-- The transactions that meet every kind of condition given. Several values of one kind mean any of them.
-- All three functions read with the person's own rights, so only their rows.
-- p_filters: { "category": [id], "subcategory": [id], "account": [id], "type": [kind], "method": [method],
--              "amount": [{"from": "100", "to": null}], "date": [{"from", "to"}], "time": [{"from": "22:00", "to": "06:00"}] }
-- An amount is compared without its sign. The time is when the transaction was recorded, in the person's time zone.
create or replace function public.filter_transactions(p_filters jsonb, p_time_zone text)
returns setof public.transaction_list
language plpgsql stable security invoker set search_path = '' as $$
begin
  if (select auth.uid()) is null then raise exception 'You are signed out. Please sign in again.' using errcode = '28000'; end if;
  if p_filters is null or jsonb_typeof(p_filters) <> 'object'
    or exists (select 1 from jsonb_each(p_filters) f where f.key not in ('category', 'subcategory', 'account', 'type', 'method', 'amount', 'date', 'time') or jsonb_typeof(f.value) <> 'array') then
    raise exception 'Unknown filters.' using errcode = '22023';
  end if;
  return query
    select t.* from public.transaction_list t
    cross join lateral (
      select t.abs_amount_minor / power(10::numeric, case t.primary_currency when 'JPY' then 0 when 'KWD' then 3 else 2 end) as amount,
        date_trunc('minute', t.created_at at time zone p_time_zone)::time as recorded
    ) v
    where (p_filters->'category' is null or t.category_id in (select x::uuid from jsonb_array_elements_text(p_filters->'category') x))
      and (p_filters->'subcategory' is null or t.subcategory_id in (select x::uuid from jsonb_array_elements_text(p_filters->'subcategory') x))
      and (p_filters->'type' is null or t.kind in (select x from jsonb_array_elements_text(p_filters->'type') x))
      and (p_filters->'account' is null or t.primary_account_id in (select x::uuid from jsonb_array_elements_text(p_filters->'account') x)
        or t.counter_account_id in (select x::uuid from jsonb_array_elements_text(p_filters->'account') x))
      and (p_filters->'method' is null or case t.payment_method when 'bank' then 'upi' else t.payment_method end in (select x from jsonb_array_elements_text(p_filters->'method') x))
      and (p_filters->'date' is null or exists (select 1 from jsonb_array_elements(p_filters->'date') x
        where t.occurred_on >= coalesce((x->>'from')::date, '-infinity') and t.occurred_on <= coalesce((x->>'to')::date, 'infinity')))
      and (p_filters->'amount' is null or exists (select 1 from jsonb_array_elements(p_filters->'amount') x
        where v.amount >= coalesce((x->>'from')::numeric, 0) and ((x->>'to') is null or v.amount <= (x->>'to')::numeric)))
      and (p_filters->'time' is null or exists (select 1 from jsonb_array_elements(p_filters->'time') x
        where case when (x->>'from')::time > (x->>'to')::time then v.recorded >= (x->>'from')::time or v.recorded <= (x->>'to')::time -- past midnight
          else v.recorded >= coalesce((x->>'from')::time, '00:00') and v.recorded <= coalesce((x->>'to')::time, '24:00') end));
end;
$$;

-- As a table: sorted as asked over all of them, one page at a time, with how many there are.
create or replace function public.search_transactions(
  p_filters jsonb, p_sort text, p_descending boolean, p_time_zone text, p_limit int, p_offset int
) returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
declare
  v_column text := case p_sort
    when 'date' then 'l.occurred_on' when 'time' then '(l.created_at at time zone $2)::time' when 'description' then 'lower(l.description)'
    when 'category' then 'lower(l.category_name)' when 'subcategory' then 'lower(l.subcategory_name)'
    when 'account' then 'lower(l.primary_account_name)' when 'type' then 'l.kind'
    when 'method' then 'case l.payment_method when ''bank'' then ''upi'' else l.payment_method end'
    when 'amount' then 'l.abs_amount_minor / power(10::numeric, case l.primary_currency when ''JPY'' then 0 when ''KWD'' then 3 else 2 end)' end;
  v_way text := case when p_descending then 'desc' else 'asc' end;
  v_result jsonb;
begin
  if v_column is null then raise exception 'Unknown column.' using errcode = '22023'; end if;
  -- Only the column and its direction, both from the fixed lists above, are put into the text of the query.
  execute format($q$
    with l as materialized (select * from public.filter_transactions($1, $2)),
    shown as (
      select l.*, row_number() over (order by %1$s %2$s nulls last, l.occurred_on desc, l.created_at desc, l.id) as place
      from l order by place limit $3 offset $4
    )
    select jsonb_build_object('total', (select count(*) from l), 'rows', coalesce((select jsonb_agg(to_jsonb(s) order by s.place) from shown s), '[]'::jsonb))
  $q$, v_column, v_way)
  into v_result using p_filters, p_time_zone, least(greatest(coalesce(p_limit, 50), 1), 200), greatest(coalesce(p_offset, 0), 0);
  return v_result;
end;
$$;

-- As a chart: how many and how much, by day or by what they belong to, kept apart by type and currency.
-- The app adds days up to weeks, months or years, and converts currencies with its own rates.
create or replace function public.report_transactions(p_filters jsonb, p_group text, p_time_zone text)
returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
declare v_result jsonb;
begin
  if p_group is null or p_group not in ('day', 'category', 'subcategory', 'account', 'type', 'method') then raise exception 'Unknown grouping.' using errcode = '22023'; end if;
  select coalesce(jsonb_agg(to_jsonb(g)), '[]'::jsonb) into v_result from (
    select x.key, max(x.label) as label, max(x.icon) as icon, x.kind, x.currency, count(*) as entry_count, coalesce(sum(x.amount), 0) as total_minor
    from (
      select t.kind, t.primary_currency as currency, t.abs_amount_minor as amount,
        case p_group when 'day' then t.occurred_on::text when 'category' then t.category_id::text when 'subcategory' then t.subcategory_id::text
          when 'account' then t.primary_account_id::text when 'type' then t.kind else case t.payment_method when 'bank' then 'upi' else t.payment_method end end as key,
        case p_group when 'category' then coalesce(c.name, t.category_name) when 'subcategory' then t.subcategory_name when 'account' then t.primary_account_name end as label,
        case p_group when 'category' then coalesce(c.icon, t.category_icon) end as icon
      from public.filter_transactions(p_filters, p_time_zone) t
      left join public.categories c on c.id = t.category_id
    ) x
    group by x.key, x.kind, x.currency
    order by x.key, x.kind, x.currency
  ) g;
  return v_result;
end;
$$;

-- ---------- API surface ----------
revoke execute on function public.filter_transactions(jsonb, text), public.search_transactions(jsonb, text, boolean, text, int, int), public.report_transactions(jsonb, text, text) from public, anon;
grant execute on function public.filter_transactions(jsonb, text), public.search_transactions(jsonb, text, boolean, text, int, int), public.report_transactions(jsonb, text, text) to authenticated;
revoke execute on function public._check_subcategory(uuid, uuid, uuid, uuid), public._subcategory_in(uuid, uuid), public.transactions_from_schedule()
  from public, anon, authenticated;
revoke execute on function public.save_subcategory(uuid, uuid, text), public.delete_subcategory(uuid), public.category_to_subcategory(uuid, uuid, uuid, text), public.subcategory_to_category(uuid, uuid, text, text),
  public.save_entry(uuid, text, uuid, bigint, date, text, text, uuid, text, uuid, bigint, text),
  public.save_recurring(uuid, text, text, bigint, uuid, uuid, text, text, uuid, text, date, date, text, uuid, bigint, text)
  from public, anon;
grant execute on function public.save_subcategory(uuid, uuid, text), public.delete_subcategory(uuid), public.category_to_subcategory(uuid, uuid, uuid, text), public.subcategory_to_category(uuid, uuid, text, text),
  public.save_entry(uuid, text, uuid, bigint, date, text, text, uuid, text, uuid, bigint, text),
  public.save_recurring(uuid, text, text, bigint, uuid, uuid, text, text, uuid, text, date, date, text, uuid, bigint, text)
  to authenticated;

notify pgrst, 'reload schema';
