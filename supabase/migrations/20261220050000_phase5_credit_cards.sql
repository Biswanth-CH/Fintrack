-- =====================================================================================
-- FinTrack · Phase 5: credit cards  (FOR REVIEW — apply after Phase 4)
--
-- A card is an account of kind 'credit_card' plus credit_card_details. Ledger signs from the
-- card's point of view: a purchase is a NEGATIVE entry (more owed), a payment POSITIVE.
--   outstanding = −balance,  available credit = limit − outstanding.
-- Purchases are 'expense' transactions (counted once, when purchased). Payments are
-- 'card_payment' transactions: source account −, card +, never income or expense.
-- Additive and idempotent (safe to run twice).
-- =====================================================================================

create table if not exists public.credit_card_details (
  account_id         uuid primary key,
  user_id            uuid not null,
  credit_limit_minor bigint not null check (credit_limit_minor > 0),
  statement_day      smallint check (statement_day between 1 and 31),
  due_day            smallint check (due_day between 1 and 31),
  notes              text not null default '' check (char_length(notes) <= 500),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  version            bigint not null default 1,
  foreign key (account_id, user_id) references public.accounts (id, user_id) on delete cascade
);

drop trigger if exists credit_card_details_touch_row on public.credit_card_details;
create trigger credit_card_details_touch_row before update on public.credit_card_details
  for each row execute function public.touch_row();

alter table public.credit_card_details enable row level security;
drop policy if exists "credit_card_details_select_own" on public.credit_card_details;
create policy "credit_card_details_select_own" on public.credit_card_details for select to authenticated using (user_id = (select auth.uid()));
revoke all on public.credit_card_details from anon, authenticated;
grant select on public.credit_card_details to authenticated;

-- Which account kinds a payment method may use (same rule as the app's accountKindsFor()).
create or replace function public._check_payment(p_kind text, p_method text, p_account public.accounts)
returns void language plpgsql immutable set search_path = '' as $$
begin
  if p_kind = 'expense' and p_method is null then raise exception 'Choose a payment method.' using errcode = '22023'; end if;
  if p_account.kind = 'credit_card' then
    if p_kind = 'income' then raise exception 'Card refunds are not supported yet. Record income in a cash, bank or wallet account.' using errcode = '22023'; end if;
    if p_method is distinct from 'credit_card' then raise exception 'Use Credit Card as the payment method for card purchases.' using errcode = '22023'; end if;
  elsif p_method = 'credit_card' then
    raise exception 'Choose one of your credit cards.' using errcode = '22023';
  elsif p_method = 'cash' and p_account.kind <> 'cash' then
    raise exception 'Cash payments must use a cash account.' using errcode = '22023';
  elsif p_method = 'bank' and p_account.kind <> 'bank' then
    raise exception 'Bank payments must use a bank account.' using errcode = '22023';
  elsif p_method = 'upi' and p_account.kind not in ('bank', 'wallet') then
    raise exception 'UPI payments must use a bank or wallet account.' using errcode = '22023';
  end if;
end;
$$;

-- Outstanding amount on a card (positive = owed), optionally ignoring one transaction (an edit).
create or replace function public._card_outstanding(p_card_id uuid, p_ignore_transaction uuid)
returns bigint language sql stable set search_path = '' as $$
  select (-coalesce(sum(e.amount_minor), 0))::bigint
  from public.ledger_entries e join public.transactions t on t.id = e.transaction_id
  where e.account_id = p_card_id and t.deleted_at is null and (p_ignore_transaction is null or t.id <> p_ignore_transaction);
$$;

-- ---------- Cards ----------
create or replace function public.create_credit_card(
  p_id uuid, p_name text, p_currency text, p_credit_limit_minor bigint, p_outstanding_minor bigint,
  p_statement_day int, p_due_day int, p_notes text, p_operation_id text
) returns public.accounts
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public._require_uid();
  v_row public.accounts;
  v_tx_id uuid;
begin
  select * into v_row from public.accounts where id = p_id;
  if found then
    if v_row.user_id <> v_uid then raise exception 'Card not found.' using errcode = 'P0002'; end if;
    return v_row;
  end if;
  if char_length(btrim(coalesce(p_name, ''))) = 0 then raise exception 'Enter a card name.' using errcode = '22023'; end if;
  if p_currency is null or p_currency !~ '^[A-Z]{3}$' then raise exception 'Choose a currency.' using errcode = '22023'; end if;
  if coalesce(p_credit_limit_minor, 0) <= 0 then raise exception 'Enter a credit limit greater than zero.' using errcode = '22023'; end if;
  if coalesce(p_outstanding_minor, 0) < 0 then raise exception 'The outstanding balance cannot be negative.' using errcode = '22023'; end if;
  if p_statement_day is not null and p_statement_day not between 1 and 31 then raise exception 'Statement day must be 1–31.' using errcode = '22023'; end if;
  if p_due_day is not null and p_due_day not between 1 and 31 then raise exception 'Due day must be 1–31.' using errcode = '22023'; end if;
  begin
    insert into public.accounts (id, user_id, name, kind, currency, last_operation_id)
    values (p_id, v_uid, btrim(p_name), 'credit_card', p_currency, p_operation_id)
    returning * into v_row;
  exception when unique_violation then
    raise exception 'You already have an account named "%".', btrim(p_name) using errcode = '22023';
  end;
  insert into public.credit_card_details (account_id, user_id, credit_limit_minor, statement_day, due_day, notes)
  values (p_id, v_uid, p_credit_limit_minor, p_statement_day, p_due_day, coalesce(p_notes, ''));
  if coalesce(p_outstanding_minor, 0) > 0 then
    v_tx_id := gen_random_uuid();
    insert into public.transactions (id, user_id, kind, occurred_on, description, idempotency_key, last_operation_id)
    values (v_tx_id, v_uid, 'opening_balance', current_date, 'Opening outstanding balance', p_operation_id || ':opening', p_operation_id);
    insert into public.ledger_entries (user_id, transaction_id, account_id, amount_minor, currency)
    values (v_uid, v_tx_id, p_id, -p_outstanding_minor, p_currency);
  end if;
  perform public._notify(v_uid, 'account_created', 'Credit card added', btrim(p_name) || ' (' || p_currency || ') is ready to use.', 'account', p_id, 'account_created:' || p_id);
  return v_row;
end;
$$;

create or replace function public.update_credit_card(
  p_id uuid, p_name text, p_credit_limit_minor bigint, p_statement_day int, p_due_day int, p_notes text,
  p_expected_version bigint, p_operation_id text
) returns public.accounts
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public._require_uid();
  v_row public.accounts;
begin
  select * into v_row from public.accounts where id = p_id and user_id = v_uid and kind = 'credit_card' for update;
  if not found then raise exception 'Card not found.' using errcode = 'P0002'; end if;
  if v_row.last_operation_id = p_operation_id then return v_row; end if;
  if v_row.archived_at is not null then raise exception 'This card was removed.' using errcode = '22023'; end if;
  if v_row.version <> p_expected_version then raise exception 'This card was changed on another device. Reload and try again.' using errcode = '40001'; end if;
  if char_length(btrim(coalesce(p_name, ''))) = 0 then raise exception 'Enter a card name.' using errcode = '22023'; end if;
  if coalesce(p_credit_limit_minor, 0) <= 0 then raise exception 'Enter a credit limit greater than zero.' using errcode = '22023'; end if;
  if p_statement_day is not null and p_statement_day not between 1 and 31 then raise exception 'Statement day must be 1–31.' using errcode = '22023'; end if;
  if p_due_day is not null and p_due_day not between 1 and 31 then raise exception 'Due day must be 1–31.' using errcode = '22023'; end if;
  begin
    update public.accounts set name = btrim(p_name), last_operation_id = p_operation_id where id = p_id returning * into v_row;
  exception when unique_violation then
    raise exception 'You already have an account named "%".', btrim(p_name) using errcode = '22023';
  end;
  update public.credit_card_details
    set credit_limit_minor = p_credit_limit_minor, statement_day = p_statement_day, due_day = p_due_day, notes = coalesce(p_notes, '')
    where account_id = p_id;
  return v_row;
end;
$$;

-- ---------- Purchases: income / expense now accept card purchases ----------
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
    delete from public.ledger_entries where transaction_id = p_id;
  end if;

  insert into public.ledger_entries (user_id, transaction_id, account_id, amount_minor, currency)
  values (v_uid, p_id, p_account_id, case when p_kind = 'income' then p_amount_minor else -p_amount_minor end, v_account.currency);
  return v_row;
end;
$$;

-- ---------- Payments: liability settlement, never an expense ----------
-- p_amount_minor is what the card is credited (card currency); p_from_amount_minor what left the
-- source account (equal for the same currency). Payments above the outstanding are refused.
create or replace function public.pay_credit_card(
  p_id uuid, p_card_id uuid, p_from_account_id uuid, p_amount_minor bigint, p_from_amount_minor bigint,
  p_occurred_on date, p_notes text, p_expected_version bigint, p_operation_id text
) returns public.transactions
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public._require_uid();
  v_lock record;
  v_existing public.transactions;
  v_card public.accounts;
  v_from public.accounts;
  v_from_amount bigint;
  v_outstanding bigint;
  v_rate numeric(20, 10);
  v_row public.transactions;
begin
  if p_operation_id is null or char_length(p_operation_id) = 0 then raise exception 'Missing operation id.' using errcode = '22023'; end if;
  select * into v_lock from public._lock_transaction(v_uid, p_id, p_expected_version, p_operation_id);
  v_existing := v_lock.o_row;
  if v_lock.o_replay then return v_existing; end if;
  if v_existing.id is null and p_expected_version is not null then raise exception 'This payment no longer exists.' using errcode = 'P0002'; end if;
  if v_existing.id is not null and v_existing.kind <> 'card_payment' then raise exception 'This transaction is not a card payment.' using errcode = '22023'; end if;

  -- Lock the card so two payments cannot both pass the outstanding check.
  select * into v_card from public.accounts where id = p_card_id and user_id = v_uid for update;
  if not found or v_card.kind <> 'credit_card' then raise exception 'Choose one of your credit cards.' using errcode = '22023'; end if;
  if v_card.archived_at is not null and v_existing.id is null then raise exception 'This card was removed.' using errcode = '22023'; end if;
  v_from := public._owned_account(v_uid, p_from_account_id,
    v_existing.id is not null and exists (select 1 from public.ledger_entries where transaction_id = p_id and account_id = p_from_account_id));
  if v_from.kind = 'credit_card' then raise exception 'Pay the card from a cash, bank or wallet account.' using errcode = '22023'; end if;
  if coalesce(p_amount_minor, 0) <= 0 then raise exception 'Amount must be greater than zero.' using errcode = '22023'; end if;
  if p_occurred_on is null then raise exception 'Choose a date.' using errcode = '22023'; end if;

  v_outstanding := public._card_outstanding(p_card_id, v_existing.id);
  if p_amount_minor > v_outstanding then
    raise exception 'This is more than the outstanding balance (%).', public._format_minor(greatest(v_outstanding, 0), v_card.currency) using errcode = '22023';
  end if;

  if v_from.currency = v_card.currency then
    v_from_amount := p_amount_minor;
    if p_from_amount_minor is not null and p_from_amount_minor <> p_amount_minor then
      raise exception 'Both sides of a same-currency payment must be equal.' using errcode = '22023';
    end if;
    v_rate := null;
  else
    if coalesce(p_from_amount_minor, 0) <= 0 then raise exception 'Enter how much left %.', v_from.name using errcode = '22023'; end if;
    v_from_amount := p_from_amount_minor;
    v_rate := (p_amount_minor::numeric / power(10::numeric, public._currency_exponent(v_card.currency)))
            / (p_from_amount_minor::numeric / power(10::numeric, public._currency_exponent(v_from.currency)));
  end if;

  if v_existing.id is null then
    insert into public.transactions (id, user_id, kind, occurred_on, description, notes, transfer_rate, idempotency_key, last_operation_id)
    values (p_id, v_uid, 'card_payment', p_occurred_on, 'Card payment', coalesce(p_notes, ''), v_rate, p_operation_id, p_operation_id)
    returning * into v_row;
  else
    update public.transactions set occurred_on = p_occurred_on, notes = coalesce(p_notes, ''), transfer_rate = v_rate, last_operation_id = p_operation_id
      where id = p_id returning * into v_row;
    delete from public.ledger_entries where transaction_id = p_id;
  end if;
  insert into public.ledger_entries (user_id, transaction_id, account_id, amount_minor, currency) values
    (v_uid, p_id, p_from_account_id, -v_from_amount, v_from.currency),
    (v_uid, p_id, p_card_id, p_amount_minor, v_card.currency);
  return v_row;
end;
$$;

revoke execute on function public._check_payment(text, text, public.accounts), public._card_outstanding(uuid, uuid) from public, anon, authenticated;
revoke execute on function
  public.create_credit_card(uuid, text, text, bigint, bigint, int, int, text, text),
  public.update_credit_card(uuid, text, bigint, int, int, text, bigint, text),
  public.pay_credit_card(uuid, uuid, uuid, bigint, bigint, date, text, bigint, text)
  from public, anon;
grant execute on function
  public.create_credit_card(uuid, text, text, bigint, bigint, int, int, text, text),
  public.update_credit_card(uuid, text, bigint, int, int, text, bigint, text),
  public.pay_credit_card(uuid, uuid, uuid, bigint, bigint, date, text, bigint, text)
  to authenticated;
