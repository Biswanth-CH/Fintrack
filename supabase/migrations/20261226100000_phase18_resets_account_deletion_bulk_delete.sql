-- =====================================================================================
-- FinTrack · Phase 18: resets, deleting the whole account, deleting several transactions
-- (apply after Phase 17). Safe to run twice. Changes no saved data by itself.
--
-- 1. Balance adjustments and opening balances can be taken off the lists. The record stays underneath, marked hidden_at, and
--    keeps counting, so the balance does not move. Everything else is deleted as before.
-- 2. delete_transactions: several at once, all or nothing.
-- 3. reset_data: clears what the person picked, or everything. The login, name and picture stay.
-- 4. delete_my_account: removes the person's data and their login.
--
-- Every function works only on whoever is signed in. None of them takes a user id.
-- =====================================================================================

-- Tells the app that this file has run, so it can say so before someone tries.
create or replace function public.resets_ready()
returns boolean language sql immutable security invoker set search_path = '' as $$ select true $$;

-- ---------- Adjustments and opening balances off the lists, balances unchanged ----------
alter table public.transactions add column if not exists hidden_at timestamptz;

-- As in Phase 16, without hidden records. Reports read this view too.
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
where t.deleted_at is null and t.hidden_at is null;

-- As in Phase 11, without hidden records, so they don't use up the places in the list.
create or replace function public.recent_account_transactions(p_account_ids uuid[], p_limit int)
returns setof public.transaction_list
language sql stable security invoker set search_path = '' as $$
  select l.* from public.transaction_list l
  where l.id = any (array(
    select r.id from unnest(p_account_ids[1:50]) as a(account_id)
    cross join lateral (
      select t.id from public.ledger_entries e join public.transactions t on t.id = e.transaction_id
      where e.account_id = a.account_id and t.deleted_at is null and t.hidden_at is null
      order by t.occurred_on desc, t.created_at desc
      limit least(greatest(coalesce(p_limit, 20), 1), 100)
    ) r))
  order by l.occurred_on desc, l.created_at desc;
$$;

-- As in Phase 3, except that an adjustment or opening balance only leaves the lists.
create or replace function public.delete_transaction(p_id uuid, p_expected_version bigint, p_operation_id text)
returns public.transactions
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public._require_uid();
  v_row public.transactions;
begin
  select * into v_row from public.transactions where id = p_id and user_id = v_uid for update;
  if not found then raise exception 'Transaction not found.' using errcode = 'P0002'; end if;
  if v_row.last_operation_id = p_operation_id or v_row.deleted_at is not null or v_row.hidden_at is not null then return v_row; end if;
  if v_row.version <> p_expected_version then
    raise exception 'This transaction was changed on another device. Reload and try again.' using errcode = '40001';
  end if;
  update public.transactions
    set deleted_at = case when kind in ('adjustment', 'opening_balance') then null else now() end,
        hidden_at = case when kind in ('adjustment', 'opening_balance') then now() end,
        last_operation_id = p_operation_id
    where id = p_id returning * into v_row;
  return v_row;
end;
$$;

-- p_items: [{ "id": uuid, "version": number }]. All of them or none. What is already gone is passed over,
-- so sending the same request again is harmless. Returns how many were deleted.
create or replace function public.delete_transactions(p_items jsonb, p_operation_id text)
returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public._require_uid();
  v_item record;
  v_count bigint := 0;
begin
  if p_operation_id is null or char_length(p_operation_id) = 0 then raise exception 'Missing operation id.' using errcode = '22023'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then raise exception 'Select at least one transaction.' using errcode = '22023'; end if;
  if jsonb_array_length(p_items) > 2000 then raise exception 'That is too many at once. Select fewer.' using errcode = '22023'; end if;
  -- Locked in one order, so two devices doing this can't block each other.
  for v_item in
    select t.id, t.version, x.version as expected
    from (select (i ->> 'id')::uuid as id, max((i ->> 'version')::bigint) as version from jsonb_array_elements(p_items) i group by 1) x
    join public.transactions t on t.id = x.id
    where t.user_id = v_uid and t.deleted_at is null and t.hidden_at is null
    order by t.id for update of t
  loop
    if v_item.expected is null or v_item.version <> v_item.expected then
      raise exception 'One of these was changed on another device. Reload and try again.' using errcode = '40001';
    end if;
    perform public.delete_transaction(v_item.id, v_item.version, p_operation_id);
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

-- ---------- Notifications really go in a reset ----------
-- As in Phase 13, except while one of the two functions below runs. Only they set fintrack.purge.
create or replace function public._dismiss_notification()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(current_setting('role', true), '') <> 'authenticated' or coalesce(current_setting('fintrack.purge', true), '') = 'on' then return old; end if;
  update public.notifications set dismissed_at = coalesce(dismissed_at, now()), read_at = coalesce(read_at, now()) where id = old.id;
  return null;
end;
$$;
revoke execute on function public._dismiss_notification() from public, anon, authenticated;

-- ---------- Reset ----------
-- p_parts: any of transactions, budgets, goals, recurring, categories, accounts, or everything.
-- What can't exist without a part goes with it: categories take transactions, budgets and recurring along,
-- accounts take transactions and recurring along. Returns the parts that were cleared.
-- p_keep_balances, when transactions go and accounts stay: true starts every account at what it holds now,
-- false puts it back to its opening balance.
create or replace function public.reset_data(p_parts text[], p_keep_balances boolean)
returns text[]
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public._require_uid();
  v_all constant text[] := array['transactions', 'budgets', 'goals', 'recurring', 'categories', 'accounts'];
  v_parts text[] := coalesce(p_parts, '{}');
  v_everything boolean := 'everything' = any (coalesce(p_parts, '{}'));
  v_balances jsonb;
begin
  if cardinality(v_parts) = 0 then raise exception 'Choose what to clear.' using errcode = '22023'; end if;
  if exists (select 1 from unnest(v_parts) x where x is null or (x <> 'everything' and x <> all (v_all))) then
    raise exception 'Choose what to clear.' using errcode = '22023';
  end if;
  if v_everything then v_parts := v_all; end if;
  if 'categories' = any (v_parts) then v_parts := v_parts || array['transactions', 'budgets', 'recurring']; end if;
  if 'accounts' = any (v_parts) then v_parts := v_parts || array['transactions', 'recurring']; end if;

  -- Nothing can be recorded on these accounts until this is done.
  perform 1 from public.accounts where user_id = v_uid order by id for update;
  perform set_config('fintrack.purge', 'on', true);

  if 'recurring' = any (v_parts) then
    delete from public.recurring_schedules where user_id = v_uid; -- their runs go along
  end if;

  if 'transactions' = any (v_parts) then
    -- Goals that stay keep what was saved, no longer tied to a transaction.
    if not 'goals' = any (v_parts) then
      update public.goal_contributions c set transaction_id = null, source = 'manual'
        from public.transactions t where t.id = c.transaction_id and t.deleted_at is null and c.user_id = v_uid;
    end if;
    update public.recurring_runs set transaction_id = null where user_id = v_uid and transaction_id is not null;
    if 'accounts' = any (v_parts) then
      delete from public.transactions where user_id = v_uid;
    elsif coalesce(p_keep_balances, true) then
      select jsonb_agg(jsonb_build_object('id', gen_random_uuid(), 'account', b.account_id, 'amount', b.balance_minor, 'currency', b.currency)) into v_balances
        from public.account_balances b where b.user_id = v_uid and b.balance_minor <> 0;
      delete from public.transactions where user_id = v_uid;
      -- They carry the balances but stay off the lists: the person cleared those.
      insert into public.transactions (id, user_id, kind, occurred_on, description, idempotency_key, hidden_at)
        select (x ->> 'id')::uuid, v_uid, 'opening_balance', current_date, 'Opening balance', 'reset:' || (x ->> 'id'), now() from jsonb_array_elements(v_balances) x;
      insert into public.ledger_entries (user_id, transaction_id, account_id, amount_minor, currency)
        select v_uid, (x ->> 'id')::uuid, (x ->> 'account')::uuid, (x ->> 'amount')::bigint, x ->> 'currency' from jsonb_array_elements(v_balances) x;
      -- Writing the same balance again is no news for a goal that follows the account.
      delete from public.notifications where user_id = v_uid and kind = 'goal_achieved' and created_at = now();
    else
      -- A removed account was empty when it was removed, and stays empty.
      delete from public.transactions t where t.user_id = v_uid and (t.kind <> 'opening_balance' or exists (
        select 1 from public.ledger_entries e join public.accounts a on a.id = e.account_id where e.transaction_id = t.id and a.archived_at is not null));
    end if;
  end if;

  if 'budgets' = any (v_parts) then delete from public.category_budgets where user_id = v_uid; end if;
  if 'goals' = any (v_parts) then delete from public.savings_goals where user_id = v_uid; end if; -- contributions go along

  if 'accounts' = any (v_parts) then
    delete from public.accounts where user_id = v_uid and not is_default_cash;
    update public.accounts a set name = 'Cash', currency = coalesce((select p.base_currency from public.profiles p where p.id = v_uid), a.currency)
      where a.user_id = v_uid and a.is_default_cash;
  end if;
  if 'categories' = any (v_parts) then
    delete from public.subcategories where user_id = v_uid;
    delete from public.categories where user_id = v_uid;
  end if;

  delete from public.notifications n where n.user_id = v_uid and (v_everything
    or (n.entity_type = 'transaction' and 'transactions' = any (v_parts)) or (n.entity_type = 'budget' and 'budgets' = any (v_parts))
    or (n.entity_type = 'goal' and 'goals' = any (v_parts)) or (n.entity_type = 'schedule' and 'recurring' = any (v_parts))
    or (n.entity_type = 'account' and 'accounts' = any (v_parts)));

  -- Cash and the starting categories, as on the first day.
  perform public.ensure_user_defaults(v_uid);
  perform set_config('fintrack.purge', '', true);
  return array(select x from unnest(v_all) x where x = any (v_parts));
end;
$$;

-- ---------- Delete the account ----------
-- Pictures are files, which only the Storage API can delete. The app does that first, and this refuses while
-- one is left. Everything happens in one go: if anything fails, nothing is deleted.
create or replace function public.delete_my_account(p_confirmation text)
returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public._require_uid();
begin
  if p_confirmation is distinct from 'DELETE MY ACCOUNT' then raise exception 'Type DELETE MY ACCOUNT to confirm.' using errcode = '22023'; end if;
  if exists (select 1 from storage.objects o where o.bucket_id = 'fintrack-avatars' and (storage.foldername(o.name))[1] = v_uid::text) then
    raise exception 'Your picture could not be deleted. Try again.' using errcode = '22023';
  end if;
  perform set_config('fintrack.purge', 'on', true);
  -- In this order, because transactions and schedules hold on to their category.
  delete from public.recurring_schedules where user_id = v_uid;
  delete from public.transactions where user_id = v_uid;
  delete from public.subcategories where user_id = v_uid;
  delete from public.categories where user_id = v_uid;
  delete from public.notifications where user_id = v_uid;
  -- The login. Every other table goes with it, and so do its sessions on all devices.
  delete from auth.users where id = v_uid;
  perform set_config('fintrack.purge', '', true);
  return true;
end;
$$;

-- ---------- API surface ----------
revoke execute on function public.resets_ready(), public.delete_transactions(jsonb, text), public.reset_data(text[], boolean), public.delete_my_account(text) from public, anon;
grant execute on function public.resets_ready(), public.delete_transactions(jsonb, text), public.reset_data(text[], boolean), public.delete_my_account(text) to authenticated;

notify pgrst, 'reload schema';
