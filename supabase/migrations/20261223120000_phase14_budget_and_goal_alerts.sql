-- =====================================================================================
-- FinTrack · Phase 14: alerts for budget groups and for goals that follow an account  (apply after Phase 13)
-- Additive and idempotent (safe to run twice). Works with older versions of the app too.
--
-- A group is one monthly limit over several categories, kept in the person's preferences
-- (budgetGroups). Its categories can have their own budgets as well. A new expense now checks both.
-- When one expense brings both to a limit, it writes one alert that names both.
--
-- A goal can follow the balance of its account (followingGoalIds in the preferences). Reaching the target
-- writes an alert, at most once a day, and the reminder before its due date states the balance.
-- =====================================================================================

create or replace function public._check_budget(p_user_id uuid, p_category_id uuid, p_day date)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_budget public.category_budgets;
  v_month date := date_trunc('month', p_day)::date;
  v_period text := to_char(date_trunc('month', p_day), 'YYYY-MM');
  v_group jsonb;
  v_ids text[];
  v_limit bigint;
  v_spent bigint;
  v_name text;
  -- Up to two alerts: the category's own budget and its group's.
  v_alerts jsonb := '[]'::jsonb;
  v_first jsonb;
  v_second jsonb;
begin
  if v_month <> date_trunc('month', current_date)::date then return; end if;

  select * into v_budget from public.category_budgets where user_id = p_user_id and category_id = p_category_id and deleted_at is null;
  if found then
    select o_limit, o_spent into v_limit, v_spent from public._budget_usage(v_budget, v_month);
    select name into v_name from public.categories where id = p_category_id;
    v_alerts := v_alerts || public._budget_alert(p_user_id, v_budget.id::text, v_name, v_limit, v_spent, v_budget.currency, v_period);
  end if;

  -- Preferences come from the app, so nothing in them may stop an expense from being saved.
  begin
    select g.value into v_group
    from public.user_preferences p, jsonb_array_elements(p.preferences -> 'budgetGroups') with ordinality as g(value, position)
    where p.user_id = p_user_id and jsonb_typeof(p.preferences -> 'budgetGroups') = 'array'
      and jsonb_typeof(g.value -> 'categoryIds') = 'array' and (g.value -> 'categoryIds') ? p_category_id::text
      and g.value ->> 'currency' ~ '^[A-Z]{3}$' and g.value ->> 'limitMinor' ~ '^[0-9]{1,16}$'
      and coalesce(g.value ->> 'name', '') <> '' and g.value ->> 'id' ~ '^[^ ]{1,64}$'
    order by g.position limit 1;
    if v_group is not null then
      select array_agg(x) into v_ids from jsonb_array_elements_text(v_group -> 'categoryIds') x;
      v_limit := (v_group ->> 'limitMinor')::bigint;
      select coalesce(sum(public._convert_minor(abs(e.amount_minor), e.currency, v_group ->> 'currency')), 0)::bigint into v_spent
      from public.transactions t
      join public.ledger_entries e on e.transaction_id = t.id
      join public.categories c on c.id = t.category_id and c.archived_at is null
      where t.user_id = p_user_id and t.deleted_at is null and t.kind = 'expense' and t.category_id::text = any (v_ids)
        and t.occurred_on >= v_month and t.occurred_on < (v_month + interval '1 month')::date;
      v_alerts := v_alerts || public._budget_alert(p_user_id, v_group ->> 'id', left(v_group ->> 'name', 60), v_limit, v_spent, v_group ->> 'currency', v_period);
    end if;
  exception when others then
    raise warning 'Budget group not checked: %', sqlerrm;
  end;

  if jsonb_array_length(v_alerts) = 0 then return; end if;
  -- Over a limit comes before nearly used, then the category before its group.
  select value into v_first from jsonb_array_elements(v_alerts) with ordinality as a(value, position) order by (value ->> 'over')::boolean desc, position limit 1;
  select value into v_second from jsonb_array_elements(v_alerts) as a(value) where value ->> 'key' <> v_first ->> 'key' limit 1;
  perform public._notify(p_user_id,
    case when (v_first ->> 'over')::boolean then 'budget_exceeded' else 'budget_near' end,
    (v_first ->> 'name') || case when (v_first ->> 'over')::boolean then ' budget exceeded' else ' budget nearly used' end,
    'Spent ' || (v_first ->> 'amounts') || ' this month.'
      || case when v_second is null then ''
           else ' ' || (v_second ->> 'name') || case when (v_second ->> 'over')::boolean then ' exceeded: ' else ' nearly used: ' end || (v_second ->> 'amounts') || '.' end,
    'budget',
    case when v_first ->> 'id' ~ '^[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$' then (v_first ->> 'id')::uuid end,
    -- Both keys, so neither is told again this month.
    concat_ws(' ', v_first ->> 'key', v_second ->> 'key'));
end;
$$;

-- What there is to tell about one budget: an array with one alert, or empty when it is fine or already told.
create or replace function public._budget_alert(p_user_id uuid, p_id text, p_name text, p_limit bigint, p_spent bigint, p_currency text, p_period text)
returns jsonb language plpgsql stable set search_path = '' as $$
declare
  v_over boolean := p_spent > p_limit;
  v_key text := case when p_spent > p_limit then 'budget_over:' else 'budget_near:' end || p_id || ':' || p_period;
begin
  if p_limit is null or p_limit <= 0 or p_spent * 100 < p_limit * 80 then return '[]'::jsonb; end if;
  if exists (select 1 from public.notifications n where n.user_id = p_user_id and v_key = any (string_to_array(n.dedupe_key, ' '))) then return '[]'::jsonb; end if;
  return jsonb_build_array(jsonb_build_object('id', p_id, 'key', v_key, 'name', p_name, 'over', v_over,
    'amounts', public._format_minor(p_spent, p_currency) || ' of ' || public._format_minor(p_limit, p_currency)));
end;
$$;

revoke execute on function public._check_budget(uuid, uuid, date), public._budget_alert(uuid, text, text, bigint, bigint, text, text) from public, anon, authenticated;

-- ---------- Goals that follow an account ----------
-- The balance of the account a goal follows, never below 0. No row when money is added by hand. The same
-- rules as the app (domain/plans.ts, followGoals): an open account that is no credit card, in the goal's
-- currency, and for the first goal that follows it.
create or replace function public._followed_balance(p_goal public.savings_goals)
returns table (account_id uuid, balance_minor bigint) language sql stable set search_path = '' as $$
  select a.id, greatest(0, b.balance_minor)::bigint
  from public.accounts a
  join public.account_balances b on b.account_id = a.id
  join public.user_preferences p on p.user_id = a.user_id
  where a.id = p_goal.account_id and a.user_id = p_goal.user_id and a.archived_at is null and a.kind <> 'credit_card'
    and a.currency = p_goal.currency and p_goal.deleted_at is null
    and (p.preferences -> 'followingGoalIds') ? p_goal.id::text
    and not exists (
      select 1 from public.savings_goals o
      where o.account_id = a.id and o.deleted_at is null and o.id <> p_goal.id and o.currency = a.currency
        and (o.created_at, o.id) < (p_goal.created_at, p_goal.id) and (p.preferences -> 'followingGoalIds') ? o.id::text);
$$;

-- Every new entry on an account: has it just brought the goal that follows it to its target?
create or replace function public.ledger_entries_goal_alert()
returns trigger language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  if new.amount_minor <= 0 then return null; end if;
  for r in
    select g.id, g.user_id, g.name, g.currency, g.target_minor, f.balance_minor
    from public.savings_goals g cross join lateral public._followed_balance(g) f
    where g.account_id = new.account_id and g.deleted_at is null
  loop
    if r.balance_minor >= r.target_minor and r.balance_minor - new.amount_minor < r.target_minor then
      perform public._notify(r.user_id, 'goal_achieved', 'Goal reached: ' || r.name,
        'You have ' || public._format_minor(r.balance_minor, r.currency) || ' of your ' || public._format_minor(r.target_minor, r.currency) || ' target.',
        'goal', r.id, 'goal_achieved:' || r.id || ':' || to_char(current_date, 'YYYY-MM-DD'));
    end if;
  end loop;
  return null;
exception when others then
  -- An alert never stops a transaction from being saved.
  raise warning 'Goal not checked: %', sqlerrm;
  return null;
end;
$$;

drop trigger if exists ledger_entries_goal_alert on public.ledger_entries;
create trigger ledger_entries_goal_alert after insert on public.ledger_entries
  for each row execute function public.ledger_entries_goal_alert();

-- The same reminders as Phase 11. New: a goal that follows an account states its balance.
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
    select g.*, coalesce(f.balance_minor, p.saved_minor) as saved_minor, f.balance_minor is not null as follows
    from public.savings_goals g join public.goal_progress p on p.goal_id = g.id left join lateral public._followed_balance(g) f on true
    where g.user_id = p_user_id and g.deleted_at is null and (g.achieved_at is null or f.balance_minor is not null) and g.due_on between v_today and v_today + 7
  loop
    continue when r.follows and r.saved_minor >= r.target_minor;
    perform public._notify(p_user_id, 'goal_due_soon', 'Goal due soon: ' || r.name,
      'Saved ' || public._format_minor(r.saved_minor, r.currency) || ' of ' || public._format_minor(r.target_minor, r.currency) || ', due ' || to_char(r.due_on, 'DD Mon YYYY') || '.',
      'goal', r.id, 'goal_due:' || r.id || ':' || r.due_on);
  end loop;

  for r in
    select a.id, a.name, a.currency, d.due_day, (-sum(e.amount_minor))::bigint as outstanding
    from public.accounts a
    join public.credit_card_details d on d.account_id = a.id
    join public.ledger_entries e on e.account_id = a.id
    join public.transactions t on t.id = e.transaction_id and t.deleted_at is null
    where a.user_id = p_user_id and a.archived_at is null and d.due_day is not null
    group by a.id, a.name, a.currency, d.due_day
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

revoke execute on function public._followed_balance(public.savings_goals), public.ledger_entries_goal_alert(), public._send_reminders(uuid) from public, anon, authenticated;

notify pgrst, 'reload schema';
