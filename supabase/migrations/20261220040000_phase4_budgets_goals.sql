-- =====================================================================================
-- FinTrack · Phase 4: category budgets, savings goals, period summaries  (FOR REVIEW)
--
-- Budgets are per user and per expense category (they cover all accounts):
--   * fixed   → amount_minor in the budget currency, never changes with income,
--   * percent → basis_points of the month's eligible income (income transactions only;
--               transfers, card payments, adjustments and opening balances never count).
-- Other currencies are converted with stored exchange_rates; amounts without a rate are
-- left out (never treated as rate 1), exactly like the app does.
-- Savings goals hold contributions (manual, linked to a transaction, or from a schedule);
-- progress is derived, a contribution linked to a deleted transaction stops counting.
-- Additive and idempotent (safe to run twice).
-- =====================================================================================

-- ---------- Money helpers (server side) ----------
create or replace function public._currency_exponent(p_currency text)
returns int language sql immutable set search_path = '' as $$
  select case p_currency when 'JPY' then 0 when 'KWD' then 3 else 2 end;
$$;

-- Latest stored rate, either direction; NULL when there is none (never assumes 1).
-- Rounds half away from zero like the app's convertMinor().
create or replace function public._convert_minor(p_amount bigint, p_from text, p_to text)
returns bigint language plpgsql stable set search_path = '' as $$
declare v_rate numeric;
begin
  if p_amount is null then return null; end if;
  if p_from = p_to then return p_amount; end if;
  select r.rate into v_rate from public.exchange_rates r where r.base = p_from and r.quote = p_to order by r.rate_date desc limit 1;
  if v_rate is null then
    select 1 / r.rate into v_rate from public.exchange_rates r where r.base = p_to and r.quote = p_from order by r.rate_date desc limit 1;
  end if;
  if v_rate is null then return null; end if;
  return round(p_amount * v_rate * power(10::numeric, public._currency_exponent(p_to) - public._currency_exponent(p_from)))::bigint;
end;
$$;

-- "INR 1,234.50" for notification text.
create or replace function public._format_minor(p_amount bigint, p_currency text)
returns text language sql immutable set search_path = '' as $$
  select p_currency || ' ' || case public._currency_exponent(p_currency)
    when 0 then to_char(p_amount, 'FM999,999,999,999,990')
    when 3 then to_char(p_amount / 1000.0, 'FM999,999,999,990.000')
    else to_char(p_amount / 100.0, 'FM999,999,999,990.00') end;
$$;

-- ---------- Budgets ----------
create table if not exists public.category_budgets (
  id                uuid primary key,
  user_id           uuid not null references auth.users (id) on delete cascade,
  category_id       uuid not null,
  currency          text not null check (currency ~ '^[A-Z]{3}$'),
  mode              text not null check (mode in ('fixed', 'percent')),
  amount_minor      bigint check (amount_minor > 0),
  basis_points      int check (basis_points between 1 and 10000),
  deleted_at        timestamptz,
  last_operation_id text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  version           bigint not null default 1,
  unique (id, user_id),
  foreign key (category_id, user_id) references public.categories (id, user_id) on delete cascade,
  check ((mode = 'fixed' and amount_minor is not null and basis_points is null)
      or (mode = 'percent' and basis_points is not null and amount_minor is null))
);

create unique index if not exists category_budgets_one_live on public.category_budgets (user_id, category_id) where deleted_at is null;

drop trigger if exists category_budgets_touch_row on public.category_budgets;
create trigger category_budgets_touch_row before update on public.category_budgets
  for each row execute function public.touch_row();

-- ---------- Savings goals ----------
create table if not exists public.savings_goals (
  id                uuid primary key,
  user_id           uuid not null references auth.users (id) on delete cascade,
  name              text not null check (char_length(btrim(name)) between 1 and 60),
  currency          text not null check (currency ~ '^[A-Z]{3}$'),
  target_minor      bigint not null check (target_minor > 0),
  due_on            date,
  account_id        uuid,
  notes             text not null default '' check (char_length(notes) <= 500),
  achieved_at       timestamptz,
  deleted_at        timestamptz,
  last_operation_id text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  version           bigint not null default 1,
  unique (id, user_id),
  foreign key (account_id, user_id) references public.accounts (id, user_id) on delete set null (account_id)
);

drop trigger if exists savings_goals_touch_row on public.savings_goals;
create trigger savings_goals_touch_row before update on public.savings_goals
  for each row execute function public.touch_row();

create table if not exists public.goal_contributions (
  id             uuid primary key,
  user_id        uuid not null,
  goal_id        uuid not null,
  amount_minor   bigint not null check (amount_minor <> 0),
  occurred_on    date not null,
  note           text not null default '' check (char_length(note) <= 200),
  source         text not null check (source in ('starting', 'manual', 'transaction', 'recurring')),
  transaction_id uuid,
  created_at     timestamptz not null default now(),
  foreign key (goal_id, user_id) references public.savings_goals (id, user_id) on delete cascade,
  foreign key (transaction_id, user_id) references public.transactions (id, user_id) on delete cascade
);

create index if not exists goal_contributions_goal_idx on public.goal_contributions (goal_id, occurred_on desc);
create unique index if not exists goal_contributions_one_per_transaction on public.goal_contributions (goal_id, transaction_id) where transaction_id is not null;

create or replace view public.goal_progress with (security_invoker = true) as
select g.id as goal_id, g.user_id,
  coalesce(sum(c.amount_minor) filter (where c.id is not null and (c.transaction_id is null or t.deleted_at is null)), 0)::bigint as saved_minor,
  count(c.id) filter (where c.transaction_id is null or t.deleted_at is null) as contribution_count
from public.savings_goals g
left join public.goal_contributions c on c.goal_id = g.id
left join public.transactions t on t.id = c.transaction_id
group by g.id, g.user_id;

-- ---------- RLS + privileges: read own rows; writes only through the functions ----------
alter table public.category_budgets enable row level security;
alter table public.savings_goals enable row level security;
alter table public.goal_contributions enable row level security;

drop policy if exists "category_budgets_select_own" on public.category_budgets;
create policy "category_budgets_select_own" on public.category_budgets for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "savings_goals_select_own" on public.savings_goals;
create policy "savings_goals_select_own" on public.savings_goals for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "goal_contributions_select_own" on public.goal_contributions;
create policy "goal_contributions_select_own" on public.goal_contributions for select to authenticated using (user_id = (select auth.uid()));

revoke all on public.category_budgets, public.savings_goals, public.goal_contributions, public.goal_progress from anon, authenticated;
grant select on public.category_budgets, public.savings_goals, public.goal_contributions, public.goal_progress to authenticated;

-- ---------- Budget maths ----------
-- Spending in the budget's category this month and the month's limit, both in the budget currency.
create or replace function public._budget_usage(p_budget public.category_budgets, p_month date, out o_limit bigint, out o_spent bigint)
language plpgsql stable set search_path = '' as $$
declare v_income bigint;
begin
  select coalesce(sum(public._convert_minor(abs(e.amount_minor), e.currency, p_budget.currency)), 0)::bigint into o_spent
  from public.transactions t join public.ledger_entries e on e.transaction_id = t.id
  where t.user_id = p_budget.user_id and t.deleted_at is null and t.kind = 'expense' and t.category_id = p_budget.category_id
    and t.occurred_on >= p_month and t.occurred_on < (p_month + interval '1 month')::date;
  if p_budget.mode = 'fixed' then
    o_limit := p_budget.amount_minor;
  else
    select coalesce(sum(public._convert_minor(abs(e.amount_minor), e.currency, p_budget.currency)), 0)::bigint into v_income
    from public.transactions t join public.ledger_entries e on e.transaction_id = t.id
    where t.user_id = p_budget.user_id and t.deleted_at is null and t.kind = 'income'
      and t.occurred_on >= p_month and t.occurred_on < (p_month + interval '1 month')::date;
    o_limit := round(v_income::numeric * p_budget.basis_points / 10000)::bigint;
  end if;
end;
$$;

-- Notifies once per budget and month at 80 % and once when exceeded (current month only).
create or replace function public._check_budget(p_user_id uuid, p_category_id uuid, p_day date)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_budget public.category_budgets;
  v_month date := date_trunc('month', p_day)::date;
  v_limit bigint;
  v_spent bigint;
  v_name text;
begin
  if v_month <> date_trunc('month', current_date)::date then return; end if;
  select * into v_budget from public.category_budgets where user_id = p_user_id and category_id = p_category_id and deleted_at is null;
  if not found then return; end if;
  select o_limit, o_spent into v_limit, v_spent from public._budget_usage(v_budget, v_month);
  if v_limit is null or v_limit <= 0 then return; end if;
  select name into v_name from public.categories where id = p_category_id;
  if v_spent > v_limit then
    perform public._notify(p_user_id, 'budget_exceeded', v_name || ' budget exceeded',
      'Spent ' || public._format_minor(v_spent, v_budget.currency) || ' of ' || public._format_minor(v_limit, v_budget.currency) || ' this month.',
      'budget', v_budget.id, 'budget_over:' || v_budget.id || ':' || to_char(v_month, 'YYYY-MM'));
  elsif v_spent * 100 >= v_limit * 80 then
    perform public._notify(p_user_id, 'budget_near', v_name || ' budget nearly used',
      'Spent ' || public._format_minor(v_spent, v_budget.currency) || ' of ' || public._format_minor(v_limit, v_budget.currency) || ' this month.',
      'budget', v_budget.id, 'budget_near:' || v_budget.id || ':' || to_char(v_month, 'YYYY-MM'));
  end if;
end;
$$;

-- Every new expense entry (manual, card purchase or schedule) re-checks its category's budget.
create or replace function public.ledger_entries_budget_alert()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_tx public.transactions;
begin
  select * into v_tx from public.transactions where id = new.transaction_id;
  if v_tx.kind = 'expense' and v_tx.category_id is not null and v_tx.deleted_at is null then
    perform public._check_budget(v_tx.user_id, v_tx.category_id, v_tx.occurred_on);
  end if;
  return null;
end;
$$;

drop trigger if exists ledger_entries_budget_alert on public.ledger_entries;
create trigger ledger_entries_budget_alert after insert on public.ledger_entries
  for each row execute function public.ledger_entries_budget_alert();

-- Deleting (archiving) a category ends its budget; old transactions keep their snapshot.
create or replace function public.categories_end_budget()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.archived_at is not null and old.archived_at is null then
    update public.category_budgets set deleted_at = now() where category_id = new.id and user_id = new.user_id and deleted_at is null;
  end if;
  return new;
end;
$$;

drop trigger if exists categories_end_budget on public.categories;
create trigger categories_end_budget after update on public.categories
  for each row execute function public.categories_end_budget();

-- ---------- Budget functions ----------
-- One live budget per category: creates it, or changes the existing one (edits never touch transactions).
create or replace function public.set_budget(
  p_id uuid, p_category_id uuid, p_mode text, p_amount_minor bigint, p_basis_points int, p_currency text,
  p_expected_version bigint, p_operation_id text
) returns public.category_budgets
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public._require_uid();
  v_category public.categories;
  v_row public.category_budgets;
begin
  if p_operation_id is null or char_length(p_operation_id) = 0 then raise exception 'Missing operation id.' using errcode = '22023'; end if;
  select * into v_category from public.categories where id = p_category_id and user_id = v_uid;
  if not found then raise exception 'Choose one of your categories.' using errcode = '22023'; end if;
  if v_category.kind <> 'expense' then raise exception 'Budgets are for expense categories.' using errcode = '22023'; end if;
  if v_category.archived_at is not null then raise exception 'The category "%" has been deleted.', v_category.name using errcode = '22023'; end if;
  if p_mode = 'fixed' then
    if coalesce(p_amount_minor, 0) <= 0 then raise exception 'Enter a budget amount greater than zero.' using errcode = '22023'; end if;
  elsif p_mode = 'percent' then
    if p_basis_points is null or p_basis_points < 1 or p_basis_points > 10000 then
      raise exception 'Enter a percentage between 0.01 and 100.' using errcode = '22023';
    end if;
  else
    raise exception 'Choose a fixed amount or a percentage of income.' using errcode = '22023';
  end if;
  if p_currency is null or p_currency !~ '^[A-Z]{3}$' then raise exception 'Choose a currency.' using errcode = '22023'; end if;

  select * into v_row from public.category_budgets where user_id = v_uid and category_id = p_category_id and deleted_at is null for update;
  if found then
    if v_row.last_operation_id = p_operation_id then return v_row; end if;
    if p_expected_version is not null and v_row.version <> p_expected_version then
      raise exception 'This budget was changed on another device. Reload and try again.' using errcode = '40001';
    end if;
    update public.category_budgets
      set mode = p_mode, currency = p_currency,
          amount_minor = case when p_mode = 'fixed' then p_amount_minor end,
          basis_points = case when p_mode = 'percent' then p_basis_points end,
          last_operation_id = p_operation_id
      where id = v_row.id returning * into v_row;
  else
    insert into public.category_budgets (id, user_id, category_id, currency, mode, amount_minor, basis_points, last_operation_id)
    values (p_id, v_uid, p_category_id, p_currency, p_mode,
      case when p_mode = 'fixed' then p_amount_minor end, case when p_mode = 'percent' then p_basis_points end, p_operation_id)
    returning * into v_row;
  end if;
  perform public._check_budget(v_uid, p_category_id, current_date);
  return v_row;
end;
$$;

create or replace function public.delete_budget(p_category_id uuid, p_operation_id text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := public._require_uid();
begin
  update public.category_budgets set deleted_at = now(), last_operation_id = p_operation_id
  where user_id = v_uid and category_id = p_category_id and deleted_at is null;
end;
$$;

-- ---------- Goal functions ----------
-- Marks a goal achieved (and notifies once) when saved >= target; clears it if it drops back.
create or replace function public._check_goal(p_goal_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_goal public.savings_goals;
  v_saved bigint;
begin
  select * into v_goal from public.savings_goals where id = p_goal_id;
  if not found or v_goal.deleted_at is not null then return; end if;
  select saved_minor into v_saved from public.goal_progress where goal_id = p_goal_id;
  if v_saved >= v_goal.target_minor and v_goal.achieved_at is null then
    update public.savings_goals set achieved_at = now() where id = p_goal_id;
    perform public._notify(v_goal.user_id, 'goal_achieved', 'Goal reached: ' || v_goal.name,
      'You saved ' || public._format_minor(v_saved, v_goal.currency) || ' of your ' || public._format_minor(v_goal.target_minor, v_goal.currency) || ' target.',
      'goal', v_goal.id, 'goal_achieved:' || v_goal.id);
  elsif v_saved < v_goal.target_minor and v_goal.achieved_at is not null then
    update public.savings_goals set achieved_at = null where id = p_goal_id;
  end if;
end;
$$;

-- Creates (p_expected_version null) or edits a goal. A starting amount becomes the first contribution.
create or replace function public.save_goal(
  p_id uuid, p_name text, p_currency text, p_target_minor bigint, p_due_on date, p_account_id uuid, p_notes text,
  p_starting_minor bigint, p_expected_version bigint, p_operation_id text
) returns public.savings_goals
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public._require_uid();
  v_row public.savings_goals;
begin
  if p_operation_id is null or char_length(p_operation_id) = 0 then raise exception 'Missing operation id.' using errcode = '22023'; end if;
  select * into v_row from public.savings_goals where id = p_id for update;
  if found then
    if v_row.user_id <> v_uid then raise exception 'Goal not found.' using errcode = 'P0002'; end if;
    if v_row.last_operation_id = p_operation_id then return v_row; end if;
    if v_row.deleted_at is not null then raise exception 'This goal was deleted.' using errcode = 'P0002'; end if;
    if p_expected_version is null or v_row.version <> p_expected_version then
      raise exception 'This goal was changed on another device. Reload and try again.' using errcode = '40001';
    end if;
  elsif p_expected_version is not null then
    raise exception 'This goal no longer exists.' using errcode = 'P0002';
  end if;

  if char_length(btrim(coalesce(p_name, ''))) = 0 then raise exception 'Give the goal a name.' using errcode = '22023'; end if;
  if char_length(btrim(p_name)) > 60 then raise exception 'Keep the goal name under 60 characters.' using errcode = '22023'; end if;
  if coalesce(p_target_minor, 0) <= 0 then raise exception 'Enter a target greater than zero.' using errcode = '22023'; end if;
  if p_currency is null or p_currency !~ '^[A-Z]{3}$' then raise exception 'Choose a currency.' using errcode = '22023'; end if;
  if coalesce(p_starting_minor, 0) < 0 then raise exception 'The amount already saved cannot be negative.' using errcode = '22023'; end if;
  if p_account_id is not null and not exists (select 1 from public.accounts where id = p_account_id and user_id = v_uid) then
    raise exception 'Choose one of your accounts.' using errcode = '22023';
  end if;

  if v_row.id is null then
    insert into public.savings_goals (id, user_id, name, currency, target_minor, due_on, account_id, notes, last_operation_id)
    values (p_id, v_uid, btrim(p_name), p_currency, p_target_minor, p_due_on, p_account_id, coalesce(p_notes, ''), p_operation_id)
    returning * into v_row;
    if coalesce(p_starting_minor, 0) > 0 then
      insert into public.goal_contributions (id, user_id, goal_id, amount_minor, occurred_on, note, source)
      values (gen_random_uuid(), v_uid, p_id, p_starting_minor, current_date, 'Already saved', 'starting');
    end if;
  else
    if p_currency <> v_row.currency and exists (select 1 from public.goal_contributions where goal_id = p_id) then
      raise exception 'The currency can only change before the goal has contributions.' using errcode = '22023';
    end if;
    update public.savings_goals
      set name = btrim(p_name), currency = p_currency, target_minor = p_target_minor, due_on = p_due_on,
          account_id = p_account_id, notes = coalesce(p_notes, ''), last_operation_id = p_operation_id
      where id = p_id returning * into v_row;
  end if;
  perform public._check_goal(p_id);
  select * into v_row from public.savings_goals where id = p_id;
  return v_row;
end;
$$;

-- Soft delete: the goal disappears, its contribution history stays in the database.
create or replace function public.delete_goal(p_id uuid, p_operation_id text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := public._require_uid();
begin
  update public.savings_goals set deleted_at = now(), last_operation_id = p_operation_id
  where id = p_id and user_id = v_uid and deleted_at is null;
  if not found and not exists (select 1 from public.savings_goals where id = p_id and user_id = v_uid) then
    raise exception 'Goal not found.' using errcode = 'P0002';
  end if;
end;
$$;

-- Adds money to (or, negative, takes it out of) a goal. Optionally linked to one of the person's
-- income / transfer transactions. Retry-safe: the same id returns the stored contribution.
create or replace function public.add_goal_contribution(
  p_id uuid, p_goal_id uuid, p_amount_minor bigint, p_occurred_on date, p_note text, p_transaction_id uuid
) returns public.goal_contributions
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public._require_uid();
  v_goal public.savings_goals;
  v_row public.goal_contributions;
  v_saved bigint;
  v_kind text;
begin
  select * into v_row from public.goal_contributions where id = p_id;
  if found then
    if v_row.user_id <> v_uid then raise exception 'Contribution not found.' using errcode = 'P0002'; end if;
    return v_row;
  end if;
  select * into v_goal from public.savings_goals where id = p_goal_id and user_id = v_uid for update;
  if not found or v_goal.deleted_at is not null then raise exception 'Goal not found.' using errcode = 'P0002'; end if;
  if coalesce(p_amount_minor, 0) = 0 then raise exception 'Enter an amount.' using errcode = '22023'; end if;
  if p_occurred_on is null then raise exception 'Choose a date.' using errcode = '22023'; end if;
  select saved_minor into v_saved from public.goal_progress where goal_id = p_goal_id;
  if v_saved + p_amount_minor < 0 then
    raise exception 'You can take out at most %.', public._format_minor(v_saved, v_goal.currency) using errcode = '22023';
  end if;
  if p_transaction_id is not null then
    select kind into v_kind from public.transactions where id = p_transaction_id and user_id = v_uid and deleted_at is null;
    if v_kind is null then raise exception 'Choose one of your transactions.' using errcode = '22023'; end if;
    if v_kind not in ('income', 'transfer') then raise exception 'Only income and transfers can count toward a goal.' using errcode = '22023'; end if;
    if exists (select 1 from public.goal_contributions where goal_id = p_goal_id and transaction_id = p_transaction_id) then
      raise exception 'This transaction already counts toward this goal.' using errcode = '22023';
    end if;
  end if;
  insert into public.goal_contributions (id, user_id, goal_id, amount_minor, occurred_on, note, source, transaction_id)
  values (p_id, v_uid, p_goal_id, p_amount_minor, p_occurred_on, left(coalesce(btrim(p_note), ''), 200),
    case when p_transaction_id is null then 'manual' else 'transaction' end, p_transaction_id)
  returning * into v_row;
  perform public._check_goal(p_goal_id);
  return v_row;
end;
$$;

create or replace function public.delete_goal_contribution(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public._require_uid();
  v_goal_id uuid;
  v_saved bigint;
  v_amount bigint;
begin
  select goal_id, amount_minor into v_goal_id, v_amount from public.goal_contributions where id = p_id and user_id = v_uid;
  if v_goal_id is null then return; end if; -- already gone (retry)
  perform 1 from public.savings_goals where id = v_goal_id for update;
  select saved_minor into v_saved from public.goal_progress where goal_id = v_goal_id;
  if v_saved - v_amount < 0 then raise exception 'Removing this would make the saved amount negative.' using errcode = '22023'; end if;
  delete from public.goal_contributions where id = p_id;
  perform public._check_goal(v_goal_id);
end;
$$;

-- ---------- Add Account wizard: account + budgets + goals in ONE database transaction ----------
-- p_budgets: [{id, category_id, mode, amount_minor, basis_points, currency}]
-- p_goals:   [{id, name, target_minor, due_on, starting_minor}]  (goals use the account currency)
create or replace function public.create_account_with_plan(
  p_id uuid, p_name text, p_kind text, p_currency text, p_opening_balance_minor bigint,
  p_budgets jsonb, p_goals jsonb, p_operation_id text
) returns public.accounts
language plpgsql security definer set search_path = '' as $$
declare
  v_account public.accounts;
  v_budget record;
  v_goal record;
begin
  v_account := public.create_account(p_id, p_name, p_kind, p_currency, p_opening_balance_minor, p_operation_id);
  for v_budget in
    select * from jsonb_to_recordset(coalesce(p_budgets, '[]'::jsonb))
      as x(id uuid, category_id uuid, mode text, amount_minor bigint, basis_points int, currency text)
  loop
    perform public.set_budget(v_budget.id, v_budget.category_id, v_budget.mode, v_budget.amount_minor, v_budget.basis_points,
      v_budget.currency, null, p_operation_id || ':budget:' || v_budget.category_id);
  end loop;
  for v_goal in
    select * from jsonb_to_recordset(coalesce(p_goals, '[]'::jsonb))
      as x(id uuid, name text, target_minor bigint, due_on date, starting_minor bigint)
  loop
    perform public.save_goal(v_goal.id, v_goal.name, p_currency, v_goal.target_minor, v_goal.due_on, p_id, '',
      v_goal.starting_minor, null, p_operation_id || ':goal:' || v_goal.id);
  end loop;
  return v_account;
end;
$$;

-- ---------- Period summary (budgets, Home and Analytics) ----------
-- Income / expense totals grouped by bucket (day | month | year), category, account and currency.
-- Transfers, card payments, adjustments and opening balances are never income or spending.
-- p_from / p_to may be null (all time).
create or replace function public.ledger_summary(p_from date, p_to date, p_bucket text)
returns table (bucket date, kind text, category_id uuid, category_name text, category_icon text,
  account_id uuid, account_name text, account_kind text, currency text, total_minor bigint, entry_count bigint)
language sql stable security invoker set search_path = '' as $$
  select
    case p_bucket when 'day' then t.occurred_on when 'year' then date_trunc('year', t.occurred_on)::date
      else date_trunc('month', t.occurred_on)::date end,
    t.kind, t.category_id, coalesce(c.name, t.category_name_snapshot), coalesce(c.icon, t.category_icon_snapshot),
    e.account_id, a.name, a.kind, e.currency, sum(abs(e.amount_minor))::bigint, count(*)
  from public.transactions t
  join public.ledger_entries e on e.transaction_id = t.id
  join public.accounts a on a.id = e.account_id
  left join public.categories c on c.id = t.category_id
  where t.deleted_at is null and t.kind in ('income', 'expense')
    and (p_from is null or t.occurred_on >= p_from) and (p_to is null or t.occurred_on <= p_to)
  group by 1, 2, 3, 4, 5, 6, 7, 8, 9;
$$;

-- ---------- API surface ----------
revoke execute on function public._currency_exponent(text), public._convert_minor(bigint, text, text), public._format_minor(bigint, text),
  public._budget_usage(public.category_budgets, date), public._check_budget(uuid, uuid, date), public._check_goal(uuid)
  from public, anon, authenticated;
revoke execute on function
  public.set_budget(uuid, uuid, text, bigint, int, text, bigint, text), public.delete_budget(uuid, text),
  public.save_goal(uuid, text, text, bigint, date, uuid, text, bigint, bigint, text), public.delete_goal(uuid, text),
  public.add_goal_contribution(uuid, uuid, bigint, date, text, uuid), public.delete_goal_contribution(uuid),
  public.create_account_with_plan(uuid, text, text, text, bigint, jsonb, jsonb, text), public.ledger_summary(date, date, text)
  from public, anon;
grant execute on function
  public.set_budget(uuid, uuid, text, bigint, int, text, bigint, text), public.delete_budget(uuid, text),
  public.save_goal(uuid, text, text, bigint, date, uuid, text, bigint, bigint, text), public.delete_goal(uuid, text),
  public.add_goal_contribution(uuid, uuid, bigint, date, text, uuid), public.delete_goal_contribution(uuid),
  public.create_account_with_plan(uuid, text, text, text, bigint, jsonb, jsonb, text), public.ledger_summary(date, date, text)
  to authenticated;
