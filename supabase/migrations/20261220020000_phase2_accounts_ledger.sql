-- =====================================================================================
-- FinTrack · Phase 2: accounts, ledger, exchange rates  (FOR REVIEW — apply after Phase 1)
--
-- Money: bigint minor units + ISO currency code. Balances are DERIVED from ledger entries
-- (view account_balances); no client can write a balance, an entry or an account directly.
-- Every change goes through a SECURITY DEFINER function below that checks auth.uid(),
-- validates the request, runs in one database transaction and is idempotent:
--   * creates replay safely (same id → the stored row is returned),
--   * every call carries an operation id; repeating the last operation is a no-op,
--   * updates carry the version they were based on (stale → error 40001).
-- Additive and idempotent (safe to run twice).
-- =====================================================================================

-- ---------- Accounts ----------
create table if not exists public.accounts (
  id                uuid primary key,
  user_id           uuid not null references auth.users (id) on delete cascade,
  name              text not null check (char_length(btrim(name)) between 1 and 60),
  kind              text not null check (kind in ('cash', 'bank', 'wallet', 'credit_card')),
  currency          text not null check (currency ~ '^[A-Z]{3}$'),
  is_default_cash   boolean not null default false,
  archived_at       timestamptz,
  last_operation_id text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  version           bigint not null default 1,
  unique (id, user_id),
  check (not is_default_cash or kind = 'cash')
);

create unique index if not exists accounts_one_default_cash on public.accounts (user_id) where is_default_cash;
create unique index if not exists accounts_unique_active_name on public.accounts (user_id, lower(btrim(name))) where archived_at is null;

drop trigger if exists accounts_touch_row on public.accounts;
create trigger accounts_touch_row before update on public.accounts
  for each row execute function public.touch_row();

-- ---------- Ledger ----------
create table if not exists public.transactions (
  id                     uuid primary key,
  user_id                uuid not null references auth.users (id) on delete cascade,
  kind                   text not null check (kind in ('income', 'expense', 'transfer', 'card_payment', 'adjustment', 'opening_balance')),
  occurred_on            date not null,
  description            text not null default '' check (char_length(description) <= 140),
  notes                  text not null default '' check (char_length(notes) <= 1000),
  category_id            uuid,
  category_name_snapshot text,
  category_icon_snapshot text,
  payment_method         text check (payment_method in ('cash', 'upi', 'bank', 'credit_card')),
  transfer_rate          numeric(20, 10) check (transfer_rate is null or transfer_rate > 0),
  idempotency_key        text not null check (char_length(idempotency_key) between 1 and 200),
  last_operation_id      text,
  deleted_at             timestamptz,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  version                bigint not null default 1,
  unique (id, user_id),
  unique (user_id, idempotency_key)
);

create index if not exists transactions_user_date_idx on public.transactions (user_id, occurred_on desc, created_at desc) where deleted_at is null;

drop trigger if exists transactions_touch_row on public.transactions;
create trigger transactions_touch_row before update on public.transactions
  for each row execute function public.touch_row();

create table if not exists public.ledger_entries (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null,
  transaction_id uuid not null,
  account_id     uuid not null,
  amount_minor   bigint not null check (amount_minor <> 0),
  currency       text not null check (currency ~ '^[A-Z]{3}$'),
  created_at     timestamptz not null default now(),
  foreign key (transaction_id, user_id) references public.transactions (id, user_id) on delete cascade,
  -- The composite key makes it impossible to reference another user's account.
  foreign key (account_id, user_id) references public.accounts (id, user_id) on delete cascade
);

create index if not exists ledger_entries_account_idx on public.ledger_entries (account_id);
create index if not exists ledger_entries_transaction_idx on public.ledger_entries (transaction_id);

-- An entry is always in its account's currency.
create or replace function public.ledger_entries_check_currency()
returns trigger language plpgsql set search_path = '' as $$
declare v_currency text;
begin
  select currency into v_currency from public.accounts where id = new.account_id;
  if v_currency is distinct from new.currency then
    raise exception 'Ledger entry currency % does not match account currency %', new.currency, v_currency using errcode = '23514';
  end if;
  return new;
end;
$$;

drop trigger if exists ledger_entries_check_currency on public.ledger_entries;
create trigger ledger_entries_check_currency before insert or update on public.ledger_entries
  for each row execute function public.ledger_entries_check_currency();

-- Account rules that hold no matter who writes: Cash keeps its identity and is never removed
-- (except when the whole user is deleted), currency is frozen once the account has entries.
create or replace function public.accounts_guard()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    if old.is_default_cash and exists (select 1 from auth.users where id = old.user_id) then
      raise exception 'The Cash account cannot be removed.' using errcode = '22023';
    end if;
    return old;
  end if;
  if new.user_id <> old.user_id or new.kind <> old.kind or new.is_default_cash <> old.is_default_cash then
    raise exception 'Account owner, type and Cash status cannot change.' using errcode = '22023';
  end if;
  if old.is_default_cash and new.archived_at is not null then
    raise exception 'The Cash account cannot be removed.' using errcode = '22023';
  end if;
  if new.currency <> old.currency and exists (select 1 from public.ledger_entries where account_id = old.id) then
    raise exception 'The currency can only change before the account has any transactions.' using errcode = '22023';
  end if;
  return new;
end;
$$;

drop trigger if exists accounts_guard on public.accounts;
create trigger accounts_guard before update or delete on public.accounts
  for each row execute function public.accounts_guard();

-- ---------- Derived balances ----------
create or replace view public.account_balances with (security_invoker = true) as
select
  a.id as account_id,
  a.user_id,
  a.currency,
  coalesce(sum(e.amount_minor) filter (where t.deleted_at is null), 0)::bigint as balance_minor,
  count(e.id) filter (where t.deleted_at is null) as entry_count
from public.accounts a
left join public.ledger_entries e on e.account_id = a.id
left join public.transactions t on t.id = e.transaction_id
group by a.id, a.user_id, a.currency;

-- ---------- Exchange rates (shared reference data; written only by a server job) ----------
create table if not exists public.exchange_rates (
  rate_date  date not null,
  base       text not null check (base ~ '^[A-Z]{3}$'),
  quote      text not null check (quote ~ '^[A-Z]{3}$'),
  rate       numeric(20, 10) not null check (rate > 0),
  source     text not null,
  fetched_at timestamptz not null default now(),
  primary key (rate_date, base, quote),
  check (base <> quote)
);

-- ---------- RLS + privileges: read your own rows; all writes through the functions ----------
alter table public.accounts enable row level security;
alter table public.transactions enable row level security;
alter table public.ledger_entries enable row level security;
alter table public.exchange_rates enable row level security;

drop policy if exists "accounts_select_own" on public.accounts;
create policy "accounts_select_own" on public.accounts for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "transactions_select_own" on public.transactions;
create policy "transactions_select_own" on public.transactions for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "ledger_entries_select_own" on public.ledger_entries;
create policy "ledger_entries_select_own" on public.ledger_entries for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "exchange_rates_select_all" on public.exchange_rates;
create policy "exchange_rates_select_all" on public.exchange_rates for select to authenticated using (true);

revoke all on public.accounts, public.transactions, public.ledger_entries, public.exchange_rates, public.account_balances from anon, authenticated;
grant select on public.accounts, public.transactions, public.ledger_entries, public.exchange_rates, public.account_balances to authenticated;

-- ---------- Helpers ----------
create or replace function public._require_uid()
returns uuid language plpgsql stable set search_path = '' as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'You are signed out. Please sign in again.' using errcode = '28000';
  end if;
  return v_uid;
end;
$$;

create or replace function public._account_balance(p_account_id uuid)
returns bigint language sql stable set search_path = '' as $$
  select coalesce(sum(e.amount_minor), 0)::bigint
  from public.ledger_entries e
  join public.transactions t on t.id = e.transaction_id
  where e.account_id = p_account_id and t.deleted_at is null;
$$;

-- Defaults every user must have. Phase 2: the mandatory Cash account in the base currency.
create or replace function public.ensure_user_defaults(p_user_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into public.accounts (id, user_id, name, kind, currency, is_default_cash)
  select gen_random_uuid(), p_user_id, 'Cash', 'cash', coalesce((select base_currency from public.profiles where id = p_user_id), 'INR'), true
  where not exists (select 1 from public.accounts where user_id = p_user_id and is_default_cash);
end;
$$;

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, left(coalesce(new.raw_user_meta_data ->> 'full_name', ''), 120))
  on conflict (id) do nothing;
  perform public.ensure_user_defaults(new.id);
  return new;
end;
$$;

-- Existing users get their Cash account too.
select public.ensure_user_defaults(u.id) from auth.users u;

-- ---------- Account functions ----------
create or replace function public.create_account(
  p_id uuid, p_name text, p_kind text, p_currency text, p_opening_balance_minor bigint, p_operation_id text
) returns public.accounts
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public._require_uid();
  v_row public.accounts;
  v_tx_id uuid;
begin
  select * into v_row from public.accounts where id = p_id;
  if found then
    if v_row.user_id <> v_uid then raise exception 'Account not found.' using errcode = 'P0002'; end if;
    return v_row; -- replay of the same create
  end if;
  if p_kind not in ('cash', 'bank', 'wallet') then
    raise exception 'Choose Bank, Wallet or Cash. Credit cards are added from the Credit Cards section.' using errcode = '22023';
  end if;
  if p_currency is null or p_currency !~ '^[A-Z]{3}$' then
    raise exception 'Choose a currency.' using errcode = '22023';
  end if;
  if char_length(btrim(coalesce(p_name, ''))) = 0 then
    raise exception 'Enter an account name.' using errcode = '22023';
  end if;
  begin
    insert into public.accounts (id, user_id, name, kind, currency, last_operation_id)
    values (p_id, v_uid, btrim(p_name), p_kind, p_currency, p_operation_id)
    returning * into v_row;
  exception when unique_violation then
    raise exception 'You already have an account named "%".', btrim(p_name) using errcode = '22023';
  end;
  if coalesce(p_opening_balance_minor, 0) <> 0 then
    v_tx_id := gen_random_uuid();
    insert into public.transactions (id, user_id, kind, occurred_on, description, idempotency_key, last_operation_id)
    values (v_tx_id, v_uid, 'opening_balance', current_date, 'Opening balance', p_operation_id || ':opening', p_operation_id);
    insert into public.ledger_entries (user_id, transaction_id, account_id, amount_minor, currency)
    values (v_uid, v_tx_id, p_id, p_opening_balance_minor, p_currency);
  end if;
  perform public._notify(v_uid, 'account_created', 'Account added', btrim(p_name) || ' (' || p_currency || ') is ready to use.', 'account', p_id, 'account_created:' || p_id);
  return v_row;
end;
$$;

create or replace function public.update_account(
  p_id uuid, p_name text, p_currency text, p_expected_version bigint, p_operation_id text
) returns public.accounts
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public._require_uid();
  v_row public.accounts;
begin
  select * into v_row from public.accounts where id = p_id and user_id = v_uid for update;
  if not found then raise exception 'Account not found.' using errcode = 'P0002'; end if;
  if v_row.last_operation_id = p_operation_id then return v_row; end if;
  if v_row.version <> p_expected_version then
    raise exception 'This account was changed on another device. Reload and try again.' using errcode = '40001';
  end if;
  if char_length(btrim(coalesce(p_name, ''))) = 0 then
    raise exception 'Enter an account name.' using errcode = '22023';
  end if;
  if p_currency is null or p_currency !~ '^[A-Z]{3}$' then
    raise exception 'Choose a currency.' using errcode = '22023';
  end if;
  begin
    update public.accounts
      set name = btrim(p_name), currency = p_currency, last_operation_id = p_operation_id
      where id = p_id
      returning * into v_row;
  exception when unique_violation then
    raise exception 'You already have an account named "%".', btrim(p_name) using errcode = '22023';
  end;
  return v_row;
end;
$$;

-- Sets the balance to a new figure through an auditable 'adjustment' transaction.
create or replace function public.adjust_account_balance(
  p_account_id uuid, p_new_balance_minor bigint, p_note text, p_operation_id text
) returns public.transactions
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public._require_uid();
  v_account public.accounts;
  v_tx public.transactions;
  v_delta bigint;
begin
  select * into v_tx from public.transactions where user_id = v_uid and idempotency_key = p_operation_id;
  if found then return v_tx; end if;
  select * into v_account from public.accounts where id = p_account_id and user_id = v_uid for update;
  if not found then raise exception 'Account not found.' using errcode = 'P0002'; end if;
  if v_account.archived_at is not null then raise exception 'This account has been removed.' using errcode = '22023'; end if;
  if v_account.kind = 'credit_card' then raise exception 'Use the Credit Cards section for card balances.' using errcode = '22023'; end if;
  v_delta := p_new_balance_minor - public._account_balance(p_account_id);
  if v_delta = 0 then
    raise exception 'The balance is already that amount.' using errcode = '22023';
  end if;
  insert into public.transactions (id, user_id, kind, occurred_on, description, notes, idempotency_key, last_operation_id)
  values (gen_random_uuid(), v_uid, 'adjustment', current_date, 'Balance adjustment', left(coalesce(p_note, ''), 1000), p_operation_id, p_operation_id)
  returning * into v_tx;
  insert into public.ledger_entries (user_id, transaction_id, account_id, amount_minor, currency)
  values (v_uid, v_tx.id, p_account_id, v_delta, v_account.currency);
  return v_tx;
end;
$$;

-- Deletes an account that never had activity; archives one with history and a zero balance;
-- refuses Cash and any account that still holds money (history is never discarded).
create or replace function public.remove_account(p_id uuid, p_operation_id text)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public._require_uid();
  v_account public.accounts;
begin
  select * into v_account from public.accounts where id = p_id and user_id = v_uid for update;
  if not found then raise exception 'Account not found.' using errcode = 'P0002'; end if;
  if v_account.is_default_cash then raise exception 'The Cash account cannot be removed.' using errcode = '22023'; end if;
  if v_account.archived_at is not null then return 'archived'; end if;
  if not exists (select 1 from public.ledger_entries where account_id = p_id) then
    delete from public.accounts where id = p_id;
    return 'deleted';
  end if;
  if public._account_balance(p_id) <> 0 then
    raise exception 'This account still holds money. Transfer or adjust the balance to zero before removing it.' using errcode = '22023';
  end if;
  update public.accounts set archived_at = now(), last_operation_id = p_operation_id where id = p_id;
  return 'archived';
end;
$$;

-- API surface: only the public functions are callable by signed-in users.
revoke execute on function public._require_uid(), public._account_balance(uuid), public.ensure_user_defaults(uuid) from public, anon, authenticated;
revoke execute on function public.create_account(uuid, text, text, text, bigint, text), public.update_account(uuid, text, text, bigint, text),
  public.adjust_account_balance(uuid, bigint, text, text), public.remove_account(uuid, text) from public, anon;
grant execute on function public.create_account(uuid, text, text, text, bigint, text), public.update_account(uuid, text, text, bigint, text),
  public.adjust_account_balance(uuid, bigint, text, text), public.remove_account(uuid, text) to authenticated;
