-- =====================================================================================
-- FinTrack · Phase 7: recurring income, autopay, reminders  (FOR REVIEW — apply after Phase 5)
--
-- A schedule creates ordinary income / expense transactions on its dates. This is record
-- keeping only: no money moves at any bank or card issuer.
--
-- Reliability:
--   * Server side: if pg_cron is enabled (Supabase → Integrations → Cron), the job
--     "fintrack-recurring" runs process_due_schedules() every hour. Without pg_cron the
--     migration still applies; the app then calls catch_up_schedules() on start-up and on
--     reconnect, which runs every missed date in order (catch-up).
--   * Exactly once: one run row per (schedule, date) and the transaction idempotency key
--     'recurring:<schedule>:<date>' are both unique, so retries and concurrent runners
--     (cron + app) can never create a second transaction.
--   * Dates are computed in the schedule's time zone; monthly/yearly dates keep the start
--     day and fall back to the month's last day (31st → 28/29/30).
--   * Autopay checks the balance (or the card's available credit) first. A refused or
--     failed run is recorded and notified, never silently skipped or overdrawn.
-- Additive and idempotent (safe to run twice).
-- =====================================================================================

alter table public.transactions add column if not exists recurring_schedule_id uuid;

create table if not exists public.recurring_schedules (
  id                uuid primary key,
  user_id           uuid not null references auth.users (id) on delete cascade,
  name              text not null check (char_length(btrim(name)) between 1 and 60),
  kind              text not null check (kind in ('income', 'expense')),
  amount_minor      bigint not null check (amount_minor > 0),
  currency          text not null check (currency ~ '^[A-Z]{3}$'),
  account_id        uuid not null,
  category_id       uuid not null,
  description       text not null default '' check (char_length(description) <= 140),
  payment_method    text check (payment_method in ('cash', 'upi', 'bank', 'credit_card')),
  goal_id           uuid,
  frequency         text not null check (frequency in ('daily', 'weekly', 'monthly', 'yearly')),
  start_on          date not null,
  end_on            date,
  anchor_day        smallint not null check (anchor_day between 1 and 31),
  occurrence_index  int not null default 0 check (occurrence_index >= 0),
  next_run_on       date,
  last_run_on       date,
  time_zone         text not null default 'UTC',
  status            text not null default 'active' check (status in ('active', 'paused', 'ended')),
  deleted_at        timestamptz,
  last_operation_id text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  version           bigint not null default 1,
  unique (id, user_id),
  check (end_on is null or end_on >= start_on),
  foreign key (account_id, user_id) references public.accounts (id, user_id) on delete cascade,
  foreign key (category_id, user_id) references public.categories (id, user_id),
  foreign key (goal_id, user_id) references public.savings_goals (id, user_id) on delete set null (goal_id)
);

create index if not exists recurring_schedules_due_idx on public.recurring_schedules (next_run_on) where status = 'active' and deleted_at is null;

drop trigger if exists recurring_schedules_touch_row on public.recurring_schedules;
create trigger recurring_schedules_touch_row before update on public.recurring_schedules
  for each row execute function public.touch_row();

create table if not exists public.recurring_runs (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null,
  schedule_id    uuid not null,
  run_on         date not null,
  status         text not null check (status in ('created', 'failed')),
  transaction_id uuid,
  message        text not null default '',
  created_at     timestamptz not null default now(),
  unique (schedule_id, run_on),
  foreign key (schedule_id, user_id) references public.recurring_schedules (id, user_id) on delete cascade
);

alter table public.recurring_schedules enable row level security;
alter table public.recurring_runs enable row level security;
drop policy if exists "recurring_schedules_select_own" on public.recurring_schedules;
create policy "recurring_schedules_select_own" on public.recurring_schedules for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "recurring_runs_select_own" on public.recurring_runs;
create policy "recurring_runs_select_own" on public.recurring_runs for select to authenticated using (user_id = (select auth.uid()));
revoke all on public.recurring_schedules, public.recurring_runs from anon, authenticated;
grant select on public.recurring_schedules, public.recurring_runs to authenticated;

-- ---------- Dates ----------
-- The n-th date of a schedule (n = 0 is the start). Same maths as the app's occurrence().
create or replace function public._occurrence(p_start date, p_frequency text, p_anchor int, p_n int)
returns date language plpgsql immutable set search_path = '' as $$
declare v_month date; v_last int;
begin
  if p_frequency = 'daily' then return p_start + p_n; end if;
  if p_frequency = 'weekly' then return p_start + 7 * p_n; end if;
  v_month := (date_trunc('month', p_start) + make_interval(months => case when p_frequency = 'yearly' then 12 * p_n else p_n end))::date;
  v_last := extract(day from (v_month + interval '1 month' - interval '1 day'))::int;
  return v_month + (least(p_anchor, v_last) - 1);
end;
$$;

-- Index of the first date on or after p_day.
create or replace function public._first_index_on_or_after(p_start date, p_frequency text, p_anchor int, p_day date)
returns int language plpgsql immutable set search_path = '' as $$
declare v_n int;
begin
  if p_day <= p_start then return 0; end if;
  v_n := case p_frequency
    when 'daily' then p_day - p_start
    when 'weekly' then (p_day - p_start) / 7
    when 'monthly' then (extract(year from p_day)::int - extract(year from p_start)::int) * 12 + extract(month from p_day)::int - extract(month from p_start)::int - 1
    else extract(year from p_day)::int - extract(year from p_start)::int - 1 end;
  v_n := greatest(v_n, 0);
  while public._occurrence(p_start, p_frequency, p_anchor, v_n) < p_day loop v_n := v_n + 1; end loop;
  return v_n;
end;
$$;

create or replace function public._today_in(p_time_zone text)
returns date language sql stable set search_path = '' as $$
  select (now() at time zone p_time_zone)::date;
$$;

-- Points next_run_on at the first date on or after today (no back-filling when created or resumed).
create or replace function public._reschedule(p_schedule public.recurring_schedules)
returns public.recurring_schedules language plpgsql stable set search_path = '' as $$
declare
  v_s public.recurring_schedules := p_schedule;
  v_n int;
  v_next date;
begin
  v_n := public._first_index_on_or_after(v_s.start_on, v_s.frequency, v_s.anchor_day, greatest(v_s.start_on, public._today_in(v_s.time_zone)));
  v_next := public._occurrence(v_s.start_on, v_s.frequency, v_s.anchor_day, v_n);
  v_s.occurrence_index := v_n;
  if v_s.end_on is not null and v_next > v_s.end_on then
    v_s.next_run_on := null;
    v_s.status := 'ended';
  else
    v_s.next_run_on := v_next;
  end if;
  return v_s;
end;
$$;

-- ---------- Schedule functions ----------
create or replace function public.save_schedule(
  p_id uuid, p_name text, p_kind text, p_amount_minor bigint, p_account_id uuid, p_category_id uuid, p_description text,
  p_payment_method text, p_goal_id uuid, p_frequency text, p_start_on date, p_end_on date, p_time_zone text,
  p_expected_version bigint, p_operation_id text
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
      extract(day from p_start_on)::smallint, 0, null, null, p_time_zone, 'active', null, p_operation_id, now(), now(), 1)::public.recurring_schedules;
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
      category_id = v_new.category_id, description = v_new.description, payment_method = v_new.payment_method, goal_id = v_new.goal_id,
      frequency = v_new.frequency, start_on = v_new.start_on, end_on = v_new.end_on, anchor_day = v_new.anchor_day,
      occurrence_index = v_new.occurrence_index, next_run_on = v_new.next_run_on, time_zone = v_new.time_zone, status = v_new.status,
      last_operation_id = p_operation_id
    where id = p_id;
  end if;
  select * into v_new from public.recurring_schedules where id = p_id;
  return v_new;
end;
$$;

-- Pause / resume. Resuming starts from the next date on or after today (paused dates are skipped).
create or replace function public.set_schedule_status(p_id uuid, p_status text, p_expected_version bigint, p_operation_id text)
returns public.recurring_schedules
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public._require_uid();
  v_s public.recurring_schedules;
begin
  select * into v_s from public.recurring_schedules where id = p_id and user_id = v_uid and deleted_at is null for update;
  if not found then raise exception 'Schedule not found.' using errcode = 'P0002'; end if;
  if v_s.last_operation_id = p_operation_id then return v_s; end if;
  if v_s.version <> p_expected_version then raise exception 'This schedule was changed on another device. Reload and try again.' using errcode = '40001'; end if;
  if p_status = 'paused' then
    if v_s.status <> 'active' then raise exception 'Only an active schedule can be paused.' using errcode = '22023'; end if;
    update public.recurring_schedules set status = 'paused', last_operation_id = p_operation_id where id = p_id returning * into v_s;
  elsif p_status = 'active' then
    if v_s.status <> 'paused' then raise exception 'Only a paused schedule can be resumed.' using errcode = '22023'; end if;
    v_s.status := 'active';
    v_s := public._reschedule(v_s);
    update public.recurring_schedules set status = v_s.status, occurrence_index = v_s.occurrence_index, next_run_on = v_s.next_run_on,
      last_operation_id = p_operation_id where id = p_id returning * into v_s;
  else
    raise exception 'Choose pause or resume.' using errcode = '22023';
  end if;
  return v_s;
end;
$$;

-- Soft delete: no further runs; transactions it already created stay in the history.
create or replace function public.delete_schedule(p_id uuid, p_operation_id text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := public._require_uid();
begin
  update public.recurring_schedules set deleted_at = now(), status = 'ended', next_run_on = null, last_operation_id = p_operation_id
  where id = p_id and user_id = v_uid and deleted_at is null;
end;
$$;

-- ---------- Execution ----------
-- Runs one date of a schedule: 'created', 'failed' or 'skipped' (already handled).
create or replace function public._execute_schedule_run(p_s public.recurring_schedules, p_run_on date)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_account public.accounts;
  v_category public.categories;
  v_available bigint;
  v_limit bigint;
  v_tx_id uuid := gen_random_uuid();
  v_inserted uuid;
  v_message text;
  v_amount_text text := public._format_minor(p_s.amount_minor, p_s.currency);
begin
  if exists (select 1 from public.recurring_runs where schedule_id = p_s.id and run_on = p_run_on) then return 'skipped'; end if;

  select * into v_account from public.accounts where id = p_s.account_id;
  select * into v_category from public.categories where id = p_s.category_id;
  if v_account.archived_at is not null then
    v_message := 'The account ' || v_account.name || ' was removed.';
  elsif v_account.currency <> p_s.currency then
    v_message := 'The account currency changed.';
  elsif v_category.archived_at is not null then
    v_message := 'The category ' || v_category.name || ' was deleted.';
  elsif p_s.kind = 'expense' then
    if v_account.kind = 'credit_card' then
      select credit_limit_minor into v_limit from public.credit_card_details where account_id = v_account.id;
      v_available := coalesce(v_limit, 0) - public._card_outstanding(v_account.id, null);
      if p_s.amount_minor > v_available then
        v_message := 'Not enough available credit on ' || v_account.name || ' (' || public._format_minor(greatest(v_available, 0), p_s.currency) || ').';
      end if;
    else
      v_available := public._account_balance(v_account.id);
      if p_s.amount_minor > v_available then
        v_message := 'Not enough money in ' || v_account.name || ' (balance ' || public._format_minor(v_available, p_s.currency) || ').';
      end if;
    end if;
  end if;

  if v_message is null then
    begin
      insert into public.transactions (id, user_id, kind, occurred_on, description, notes, category_id, category_name_snapshot,
        category_icon_snapshot, payment_method, idempotency_key, last_operation_id, recurring_schedule_id)
      values (v_tx_id, p_s.user_id, p_s.kind, p_run_on, coalesce(nullif(p_s.description, ''), p_s.name), 'Created by schedule: ' || p_s.name,
        p_s.category_id, v_category.name, v_category.icon, p_s.payment_method,
        'recurring:' || p_s.id || ':' || p_run_on, 'recurring:' || p_s.id || ':' || p_run_on, p_s.id)
      on conflict (user_id, idempotency_key) do nothing
      returning id into v_inserted;
      if v_inserted is null then
        -- Another runner created it already; just record the run.
        insert into public.recurring_runs (user_id, schedule_id, run_on, status, transaction_id)
        select p_s.user_id, p_s.id, p_run_on, 'created', t.id from public.transactions t
        where t.user_id = p_s.user_id and t.idempotency_key = 'recurring:' || p_s.id || ':' || p_run_on
        on conflict (schedule_id, run_on) do nothing;
        return 'skipped';
      end if;
      insert into public.ledger_entries (user_id, transaction_id, account_id, amount_minor, currency)
      values (p_s.user_id, v_tx_id, p_s.account_id, case when p_s.kind = 'income' then p_s.amount_minor else -p_s.amount_minor end, p_s.currency);
      insert into public.recurring_runs (user_id, schedule_id, run_on, status, transaction_id)
      values (p_s.user_id, p_s.id, p_run_on, 'created', v_tx_id);
      if p_s.goal_id is not null and exists (select 1 from public.savings_goals where id = p_s.goal_id and deleted_at is null) then
        insert into public.goal_contributions (id, user_id, goal_id, amount_minor, occurred_on, note, source, transaction_id)
        values (gen_random_uuid(), p_s.user_id, p_s.goal_id, p_s.amount_minor, p_run_on, p_s.name, 'recurring', v_tx_id);
        perform public._check_goal(p_s.goal_id);
      end if;
      if p_s.kind = 'income' then
        perform public._notify(p_s.user_id, 'recurring_income', 'Recurring income added',
          p_s.name || ': ' || v_amount_text || ' to ' || v_account.name || ' (' || to_char(p_run_on, 'DD Mon YYYY') || ').',
          'transaction', v_tx_id, 'run:' || p_s.id || ':' || p_run_on);
      else
        perform public._notify(p_s.user_id, 'autopay_executed', 'Autopay recorded',
          p_s.name || ': ' || v_amount_text || ' from ' || v_account.name || ' (' || to_char(p_run_on, 'DD Mon YYYY') || ').',
          'transaction', v_tx_id, 'run:' || p_s.id || ':' || p_run_on);
      end if;
      return 'created';
    exception when others then
      v_message := 'Could not record it: ' || sqlerrm;
    end;
  end if;

  insert into public.recurring_runs (user_id, schedule_id, run_on, status, message)
  values (p_s.user_id, p_s.id, p_run_on, 'failed', v_message)
  on conflict (schedule_id, run_on) do nothing;
  perform public._notify(p_s.user_id, case when p_s.kind = 'income' then 'recurring_failed' else 'autopay_failed' end,
    case when p_s.kind = 'income' then 'Recurring income not added' else 'Autopay failed' end,
    p_s.name || ' (' || v_amount_text || ', ' || to_char(p_run_on, 'DD Mon YYYY') || '): ' || v_message,
    'schedule', p_s.id, 'run_failed:' || p_s.id || ':' || p_run_on);
  return 'failed';
end;
$$;

-- Runs every due date of one schedule in order (catch-up), at most p_limit dates per call.
create or replace function public._process_schedule(p_id uuid, p_limit int)
returns int language plpgsql security definer set search_path = '' as $$
declare
  v_s public.recurring_schedules;
  v_done int := 0;
  v_next date;
begin
  loop
    select * into v_s from public.recurring_schedules where id = p_id for update;
    exit when not found or v_s.deleted_at is not null or v_s.status <> 'active' or v_s.next_run_on is null
      or v_s.next_run_on > public._today_in(v_s.time_zone) or v_done >= p_limit;
    if public._execute_schedule_run(v_s, v_s.next_run_on) = 'created' then v_done := v_done + 1; end if;
    v_next := public._occurrence(v_s.start_on, v_s.frequency, v_s.anchor_day, v_s.occurrence_index + 1);
    update public.recurring_schedules set
      occurrence_index = v_s.occurrence_index + 1,
      last_run_on = v_s.next_run_on,
      next_run_on = case when v_s.end_on is not null and v_next > v_s.end_on then null else v_next end,
      status = case when v_s.end_on is not null and v_next > v_s.end_on then 'ended' else v_s.status end
    where id = p_id;
  end loop;
  return v_done;
end;
$$;

-- Reminders: upcoming autopay (2 days), goals due within 7 days, card payments due within 3 days.
create or replace function public._send_reminders(p_user_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  r record;
  v_due date;
  v_today date := current_date;
begin
  for r in
    select s.*, a.name as account_name from public.recurring_schedules s join public.accounts a on a.id = s.account_id
    where s.user_id = p_user_id and s.kind = 'expense' and s.status = 'active' and s.deleted_at is null
      and s.next_run_on between public._today_in(s.time_zone) and public._today_in(s.time_zone) + 2
  loop
    perform public._notify(p_user_id, 'upcoming_payment', 'Upcoming autopay: ' || r.name,
      public._format_minor(r.amount_minor, r.currency) || ' from ' || r.account_name || ' on ' || to_char(r.next_run_on, 'DD Mon YYYY') || '.',
      'schedule', r.id, 'upcoming:' || r.id || ':' || r.next_run_on);
  end loop;

  for r in
    select g.*, p.saved_minor from public.savings_goals g join public.goal_progress p on p.goal_id = g.id
    where g.user_id = p_user_id and g.deleted_at is null and g.achieved_at is null and g.due_on between v_today and v_today + 7
  loop
    perform public._notify(p_user_id, 'goal_due_soon', 'Goal due soon: ' || r.name,
      'Saved ' || public._format_minor(r.saved_minor, r.currency) || ' of ' || public._format_minor(r.target_minor, r.currency) || ', due ' || to_char(r.due_on, 'DD Mon YYYY') || '.',
      'goal', r.id, 'goal_due:' || r.id || ':' || r.due_on);
  end loop;

  for r in
    select a.id, a.name, a.currency, d.due_day, public._card_outstanding(a.id, null) as outstanding
    from public.accounts a join public.credit_card_details d on d.account_id = a.id
    where a.user_id = p_user_id and a.archived_at is null and d.due_day is not null
  loop
    continue when r.outstanding <= 0;
    v_due := public._occurrence(date_trunc('month', v_today)::date, 'monthly', r.due_day, 0);
    if v_due < v_today then v_due := public._occurrence(date_trunc('month', v_today)::date, 'monthly', r.due_day, 1); end if;
    if v_due <= v_today + 3 then
      perform public._notify(p_user_id, 'card_due', 'Card payment due: ' || r.name,
        public._format_minor(r.outstanding, r.currency) || ' outstanding, due ' || to_char(v_due, 'DD Mon YYYY') || '.',
        'account', r.id, 'card_due:' || r.id || ':' || v_due);
    end if;
  end loop;
end;
$$;

-- Server job (pg_cron): every user's due schedules plus reminders. Not callable by clients.
create or replace function public.process_due_schedules()
returns int language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
  v_user uuid;
  v_total int := 0;
begin
  for v_id in
    select id from public.recurring_schedules
    where status = 'active' and deleted_at is null and next_run_on is not null and next_run_on <= public._today_in(time_zone)
  loop
    v_total := v_total + public._process_schedule(v_id, 400);
  end loop;
  for v_user in select distinct user_id from public.recurring_schedules where deleted_at is null
    union select distinct user_id from public.savings_goals where deleted_at is null and due_on is not null
    union select distinct user_id from public.credit_card_details
  loop
    perform public._send_reminders(v_user);
  end loop;
  return v_total;
end;
$$;

-- App fallback (start-up / reconnect): the signed-in person's missed dates and reminders.
create or replace function public.catch_up_schedules()
returns int language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public._require_uid();
  v_id uuid;
  v_total int := 0;
begin
  for v_id in
    select id from public.recurring_schedules
    where user_id = v_uid and status = 'active' and deleted_at is null and next_run_on is not null and next_run_on <= public._today_in(time_zone)
  loop
    v_total := v_total + public._process_schedule(v_id, 400);
  end loop;
  perform public._send_reminders(v_uid);
  return v_total;
end;
$$;

revoke execute on function public._occurrence(date, text, int, int), public._first_index_on_or_after(date, text, int, date),
  public._today_in(text), public._reschedule(public.recurring_schedules), public._execute_schedule_run(public.recurring_schedules, date),
  public._process_schedule(uuid, int), public._send_reminders(uuid), public.process_due_schedules()
  from public, anon, authenticated;
revoke execute on function
  public.save_schedule(uuid, text, text, bigint, uuid, uuid, text, text, uuid, text, date, date, text, bigint, text),
  public.set_schedule_status(uuid, text, bigint, text), public.delete_schedule(uuid, text), public.catch_up_schedules()
  from public, anon;
grant execute on function
  public.save_schedule(uuid, text, text, bigint, uuid, uuid, text, text, uuid, text, date, date, text, bigint, text),
  public.set_schedule_status(uuid, text, bigint, text), public.delete_schedule(uuid, text), public.catch_up_schedules()
  to authenticated;

-- Hourly server job, only when Supabase Cron (pg_cron) is enabled. Re-run this block after
-- enabling it. cron.schedule() with an existing job name updates that job.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('fintrack-recurring', '5 * * * *', 'select public.process_due_schedules()');
  end if;
end;
$$;
