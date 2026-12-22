-- =====================================================================================
-- FinTrack · Phase 11: query performance  (FOR REVIEW: apply after Phase 10)
-- Changes no data and no rules; idempotent (safe to run twice). Measured with EXPLAIN on 59,000
-- transactions: see notes/PHASES_10_11.md.
-- =====================================================================================

-- ---------- Indexes ----------
-- History joins each transaction to its entries. With these columns in the index the entries
-- themselves are not read. It covers everything the older (transaction_id) index was used for,
-- so that one is removed instead of being kept up to date twice.
create index if not exists ledger_entries_transaction_cover_idx on public.ledger_entries (transaction_id, amount_minor) include (account_id, currency, user_id);
drop index if exists public.ledger_entries_transaction_idx;

-- Balances read one person's entries, not everybody's.
create index if not exists ledger_entries_user_idx on public.ledger_entries (user_id, account_id) include (transaction_id, amount_minor);

-- History and counts of one category, newest first.
create index if not exists transactions_user_category_idx on public.transactions (user_id, category_id, occurred_on desc, created_at desc)
  where deleted_at is null and category_id is not null;

-- Lists read by owner on every start.
create index if not exists recurring_schedules_user_idx on public.recurring_schedules (user_id, created_at) where deleted_at is null;
create index if not exists savings_goals_user_idx on public.savings_goals (user_id, created_at) where deleted_at is null;
create index if not exists goal_contributions_user_idx on public.goal_contributions (user_id, goal_id);
-- Deleting a transaction looks up its goal contributions.
create index if not exists goal_contributions_transaction_idx on public.goal_contributions (transaction_id) where transaction_id is not null;

-- ---------- Account activity in one request ----------
-- The newest transactions of each given account (the Cards screen asked once per card before).
-- Reads through the person's own row-level security: other people's accounts return nothing.
create or replace function public.recent_account_transactions(p_account_ids uuid[], p_limit int)
returns setof public.transaction_list
language sql stable security invoker set search_path = '' as $$
  select l.* from public.transaction_list l
  where l.id = any (array(
    select r.id from unnest(p_account_ids[1:50]) as a(account_id)
    cross join lateral (
      select t.id from public.ledger_entries e join public.transactions t on t.id = e.transaction_id
      where e.account_id = a.account_id and t.deleted_at is null
      order by t.occurred_on desc, t.created_at desc
      limit least(greatest(coalesce(p_limit, 20), 1), 100)
    ) r))
  order by l.occurred_on desc, l.created_at desc;
$$;
revoke execute on function public.recent_account_transactions(uuid[], int) from public, anon;
grant execute on function public.recent_account_transactions(uuid[], int) to authenticated;

-- ---------- Reminders: all card balances in one query instead of one per card ----------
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
revoke execute on function public._send_reminders(uuid) from public, anon, authenticated;

notify pgrst, 'reload schema';
