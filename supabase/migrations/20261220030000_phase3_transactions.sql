-- =====================================================================================
-- FinTrack · Phase 3: categories, income / expense / transfer functions, history view
-- (FOR REVIEW — apply after Phase 2). Additive and idempotent.
--
-- Rules enforced here (the client checks the same rules for instant feedback):
--   * amounts are positive integers of minor units; the sign lives in the ledger entry
--   * income +amount / expense −amount on ONE account; transfer −from / +to on TWO accounts
--   * payment method must match the account: Cash → a cash account, Bank → a bank account,
--     UPI → a bank or wallet account; credit-card purchases arrive with Phase 5
--   * category kind must match (an income category can't be used for an expense)
--   * edits replace the transaction's entries inside one database transaction, so balances,
--     budgets and reports never see the old and new amounts together
--   * deletes are soft (history kept for audit and sync); deleted rows leave every total
-- =====================================================================================

-- ---------- Categories ----------
create table if not exists public.categories (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind        text not null check (kind in ('income', 'expense')),
  name        text not null check (char_length(btrim(name)) between 1 and 40),
  description text not null default '' check (char_length(description) <= 200),
  icon        text not null default 'circle' check (icon ~ '^[a-z0-9-]{1,40}$'),
  is_default  boolean not null default false,
  archived_at timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  version     bigint not null default 1,
  unique (id, user_id)
);

create unique index if not exists categories_unique_active_name on public.categories (user_id, kind, lower(btrim(name))) where archived_at is null;

drop trigger if exists categories_touch_row on public.categories;
create trigger categories_touch_row before update on public.categories
  for each row execute function public.touch_row();

alter table public.categories enable row level security;

drop policy if exists "categories_select_own" on public.categories;
create policy "categories_select_own" on public.categories for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "categories_insert_own" on public.categories;
create policy "categories_insert_own" on public.categories for insert to authenticated
  with check (user_id = (select auth.uid()) and not is_default);
drop policy if exists "categories_update_own" on public.categories;
create policy "categories_update_own" on public.categories for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- No delete: categories are archived, so old transactions keep their reference and snapshot.
revoke all on public.categories from anon, authenticated;
grant select on public.categories to authenticated;
grant insert (id, kind, name, description, icon) on public.categories to authenticated;
grant update (name, description, icon, archived_at) on public.categories to authenticated;

-- Transactions may only point at the same user's categories.
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'transactions_category_fk') then
    alter table public.transactions
      add constraint transactions_category_fk foreign key (category_id, user_id) references public.categories (id, user_id);
  end if;
end;
$$;

-- Defaults every user must have: Cash (Phase 2) + default categories.
create or replace function public.ensure_user_defaults(p_user_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into public.accounts (id, user_id, name, kind, currency, is_default_cash)
  select gen_random_uuid(), p_user_id, 'Cash', 'cash', coalesce((select base_currency from public.profiles where id = p_user_id), 'INR'), true
  where not exists (select 1 from public.accounts where user_id = p_user_id and is_default_cash);

  insert into public.categories (user_id, kind, name, icon, is_default)
  select p_user_id, d.kind, d.name, d.icon, true
  from (values
    ('expense', 'Shopping', 'shopping-bag'),
    ('expense', 'Bills', 'receipt'),
    ('expense', 'Health', 'heart-pulse'),
    ('expense', 'Food', 'utensils'),
    ('expense', 'Transport', 'car'),
    ('expense', 'Entertainment', 'clapperboard'),
    ('expense', 'Other', 'circle-ellipsis'),
    ('income', 'Salary', 'briefcase'),
    ('income', 'Business', 'store'),
    ('income', 'Freelance', 'laptop'),
    ('income', 'Investment Income', 'trending-up'),
    ('income', 'Other Income', 'circle-plus')
  ) as d(kind, name, icon)
  where not exists (select 1 from public.categories c where c.user_id = p_user_id and c.is_default);
end;
$$;

revoke execute on function public.ensure_user_defaults(uuid) from public, anon, authenticated;
select public.ensure_user_defaults(u.id) from auth.users u;

-- ---------- Shared checks ----------
create or replace function public._owned_account(p_uid uuid, p_account_id uuid, p_allow_archived boolean)
returns public.accounts language plpgsql stable set search_path = '' as $$
declare v_account public.accounts;
begin
  select * into v_account from public.accounts where id = p_account_id and user_id = p_uid;
  if not found then raise exception 'Choose one of your accounts.' using errcode = '22023'; end if;
  if v_account.archived_at is not null and not p_allow_archived then
    raise exception 'The account "%" has been removed.', v_account.name using errcode = '22023';
  end if;
  return v_account;
end;
$$;

-- Loads a transaction for change and decides: replay (return it), conflict, or go ahead.
create or replace function public._lock_transaction(p_uid uuid, p_id uuid, p_expected_version bigint, p_operation_id text, out o_row public.transactions, out o_replay boolean)
language plpgsql set search_path = '' as $$
begin
  o_replay := false;
  select * into o_row from public.transactions where id = p_id for update;
  if not found then
    o_row := null;
    return;
  end if;
  if o_row.user_id <> p_uid then raise exception 'Transaction not found.' using errcode = 'P0002'; end if;
  if o_row.last_operation_id = p_operation_id then
    o_replay := true;
    return;
  end if;
  if o_row.deleted_at is not null then raise exception 'This transaction was deleted.' using errcode = 'P0002'; end if;
  if p_expected_version is null or o_row.version <> p_expected_version then
    raise exception 'This transaction was changed on another device. Reload and try again.' using errcode = '40001';
  end if;
end;
$$;

-- ---------- Income / expense ----------
create or replace function public.save_transaction(
  p_id uuid, p_kind text, p_account_id uuid, p_amount_minor bigint, p_occurred_on date,
  p_description text, p_notes text, p_category_id uuid, p_payment_method text,
  p_expected_version bigint, p_operation_id text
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

  -- Editing may keep an account that was archived since; new entries need an active account.
  v_account := public._owned_account(v_uid, p_account_id,
    v_existing.id is not null and exists (select 1 from public.ledger_entries where transaction_id = p_id and account_id = p_account_id));
  if v_account.kind = 'credit_card' or p_payment_method = 'credit_card' then
    raise exception 'Credit card purchases arrive with the Credit Cards feature.' using errcode = '22023';
  end if;
  if p_kind = 'expense' and p_payment_method is null then raise exception 'Choose a payment method.' using errcode = '22023'; end if;
  if p_payment_method = 'cash' and v_account.kind <> 'cash' then
    raise exception 'Cash payments must use a cash account.' using errcode = '22023';
  elsif p_payment_method = 'bank' and v_account.kind <> 'bank' then
    raise exception 'Bank payments must use a bank account.' using errcode = '22023';
  elsif p_payment_method = 'upi' and v_account.kind not in ('bank', 'wallet') then
    raise exception 'UPI payments must use a bank or wallet account.' using errcode = '22023';
  end if;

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

  if v_existing.id is null then
    insert into public.transactions (id, user_id, kind, occurred_on, description, notes, category_id, category_name_snapshot,
      category_icon_snapshot, payment_method, idempotency_key, last_operation_id)
    values (p_id, v_uid, p_kind, p_occurred_on, btrim(p_description), coalesce(p_notes, ''), p_category_id, v_category.name,
      v_category.icon, p_payment_method, p_operation_id, p_operation_id)
    returning * into v_row;
  else
    update public.transactions
      set kind = p_kind, occurred_on = p_occurred_on, description = btrim(p_description), notes = coalesce(p_notes, ''),
          category_id = p_category_id, category_name_snapshot = v_category.name, category_icon_snapshot = v_category.icon,
          payment_method = p_payment_method, last_operation_id = p_operation_id
      where id = p_id
      returning * into v_row;
    -- Replace the effect: the old entry is removed and the new one written atomically.
    delete from public.ledger_entries where transaction_id = p_id;
  end if;

  insert into public.ledger_entries (user_id, transaction_id, account_id, amount_minor, currency)
  values (v_uid, p_id, p_account_id, case when p_kind = 'income' then p_amount_minor else -p_amount_minor end, v_account.currency);
  return v_row;
end;
$$;

-- ---------- Transfers ----------
-- Same currency: both amounts must be equal. Different currencies: the person enters both
-- amounts; the rate (to per 1 from) is recorded for reporting. Never counted as income/expense.
create or replace function public.save_transfer(
  p_id uuid, p_from_account_id uuid, p_to_account_id uuid, p_from_amount_minor bigint, p_to_amount_minor bigint,
  p_rate text, p_occurred_on date, p_description text, p_notes text, p_expected_version bigint, p_operation_id text
) returns public.transactions
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public._require_uid();
  v_lock record;
  v_existing public.transactions;
  v_from public.accounts;
  v_to public.accounts;
  v_rate numeric(20, 10);
  v_row public.transactions;
begin
  if p_operation_id is null or char_length(p_operation_id) = 0 then raise exception 'Missing operation id.' using errcode = '22023'; end if;
  select * into v_lock from public._lock_transaction(v_uid, p_id, p_expected_version, p_operation_id);
  v_existing := v_lock.o_row;
  if v_lock.o_replay then return v_existing; end if;
  if v_existing.id is null and p_expected_version is not null then
    raise exception 'This transfer no longer exists.' using errcode = 'P0002';
  end if;
  if v_existing.id is not null and v_existing.kind <> 'transfer' then
    raise exception 'This transaction is not a transfer.' using errcode = '22023';
  end if;

  if p_from_account_id = p_to_account_id then raise exception 'Choose two different accounts.' using errcode = '22023'; end if;
  v_from := public._owned_account(v_uid, p_from_account_id,
    v_existing.id is not null and exists (select 1 from public.ledger_entries where transaction_id = p_id and account_id = p_from_account_id));
  v_to := public._owned_account(v_uid, p_to_account_id,
    v_existing.id is not null and exists (select 1 from public.ledger_entries where transaction_id = p_id and account_id = p_to_account_id));
  if v_from.kind = 'credit_card' or v_to.kind = 'credit_card' then
    raise exception 'Credit card payments use the Credit Cards section.' using errcode = '22023';
  end if;
  if coalesce(p_from_amount_minor, 0) <= 0 or coalesce(p_to_amount_minor, 0) <= 0 then
    raise exception 'Amount must be greater than zero.' using errcode = '22023';
  end if;
  if p_occurred_on is null then raise exception 'Choose a date.' using errcode = '22023'; end if;

  if v_from.currency = v_to.currency then
    if p_from_amount_minor <> p_to_amount_minor then
      raise exception 'Both sides of a same-currency transfer must be equal.' using errcode = '22023';
    end if;
    v_rate := null;
  else
    if p_rate is null or p_rate !~ '^\d+(\.\d+)?$' then
      raise exception 'Enter the exchange rate used for this transfer.' using errcode = '22023';
    end if;
    v_rate := p_rate::numeric;
    if v_rate <= 0 then raise exception 'Exchange rate must be greater than zero.' using errcode = '22023'; end if;
  end if;

  if v_existing.id is null then
    insert into public.transactions (id, user_id, kind, occurred_on, description, notes, transfer_rate, idempotency_key, last_operation_id)
    values (p_id, v_uid, 'transfer', p_occurred_on, coalesce(nullif(btrim(p_description), ''), 'Transfer'), coalesce(p_notes, ''),
      v_rate, p_operation_id, p_operation_id)
    returning * into v_row;
  else
    update public.transactions
      set occurred_on = p_occurred_on, description = coalesce(nullif(btrim(p_description), ''), 'Transfer'),
          notes = coalesce(p_notes, ''), transfer_rate = v_rate, last_operation_id = p_operation_id
      where id = p_id
      returning * into v_row;
    delete from public.ledger_entries where transaction_id = p_id;
  end if;

  insert into public.ledger_entries (user_id, transaction_id, account_id, amount_minor, currency) values
    (v_uid, p_id, p_from_account_id, -p_from_amount_minor, v_from.currency),
    (v_uid, p_id, p_to_account_id, p_to_amount_minor, v_to.currency);
  return v_row;
end;
$$;

-- ---------- Delete (soft) ----------
create or replace function public.delete_transaction(p_id uuid, p_expected_version bigint, p_operation_id text)
returns public.transactions
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public._require_uid();
  v_row public.transactions;
begin
  select * into v_row from public.transactions where id = p_id and user_id = v_uid for update;
  if not found then raise exception 'Transaction not found.' using errcode = 'P0002'; end if;
  if v_row.last_operation_id = p_operation_id or v_row.deleted_at is not null then return v_row; end if;
  if v_row.version <> p_expected_version then
    raise exception 'This transaction was changed on another device. Reload and try again.' using errcode = '40001';
  end if;
  update public.transactions set deleted_at = now(), last_operation_id = p_operation_id where id = p_id returning * into v_row;
  return v_row;
end;
$$;

-- ---------- History view (search, filters, sorting, pagination via PostgREST) ----------
-- primary_*: the single entry of income / expense / adjustment, or the SOURCE side of a transfer.
-- counter_*: the destination side of a transfer.
create or replace view public.transaction_list with (security_invoker = true) as
select
  t.id, t.user_id, t.kind, t.occurred_on, t.description, t.notes, t.category_id,
  t.category_name_snapshot as category_name, t.category_icon_snapshot as category_icon,
  t.payment_method, t.transfer_rate, t.version, t.created_at, t.updated_at,
  p.account_id as primary_account_id, p.amount_minor as primary_amount_minor, p.currency as primary_currency, pa.name as primary_account_name,
  c.account_id as counter_account_id, c.amount_minor as counter_amount_minor, c.currency as counter_currency, ca.name as counter_account_name,
  abs(p.amount_minor) as abs_amount_minor,
  lower(concat_ws(' ', t.description, t.category_name_snapshot, pa.name, ca.name)) as search_text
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
where t.deleted_at is null;

revoke all on public.transaction_list from anon, authenticated;
grant select on public.transaction_list to authenticated;

-- Income / expense totals per currency for a date range (transfers, adjustments and opening
-- balances are never income or spending). Conversion to the base currency happens in the app
-- with recorded rates.
create or replace function public.period_totals(p_from date, p_to date)
returns table (kind text, currency text, total_minor bigint)
language sql stable security invoker set search_path = '' as $$
  select t.kind, e.currency, sum(abs(e.amount_minor))::bigint
  from public.transactions t
  join public.ledger_entries e on e.transaction_id = t.id
  where t.deleted_at is null and t.kind in ('income', 'expense') and t.occurred_on between p_from and p_to
  group by t.kind, e.currency;
$$;

revoke execute on function public._owned_account(uuid, uuid, boolean), public._lock_transaction(uuid, uuid, bigint, text) from public, anon, authenticated;
revoke execute on function public.save_transaction(uuid, text, uuid, bigint, date, text, text, uuid, text, bigint, text),
  public.save_transfer(uuid, uuid, uuid, bigint, bigint, text, date, text, text, bigint, text),
  public.delete_transaction(uuid, bigint, text), public.period_totals(date, date) from public, anon;
grant execute on function public.save_transaction(uuid, text, uuid, bigint, date, text, text, uuid, text, bigint, text),
  public.save_transfer(uuid, uuid, uuid, bigint, bigint, text, date, text, text, bigint, text),
  public.delete_transaction(uuid, bigint, text), public.period_totals(date, date) to authenticated;
