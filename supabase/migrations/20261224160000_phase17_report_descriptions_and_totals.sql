-- FinTrack Phase 17: descriptions in the custom report and in detailed charts, and what a report adds up to.
-- Run after phase 16. Only replaces the three read-only functions behind reports: no table and no saved data
-- is touched, who may call them stays as it is, and running it again changes nothing.

-- The transactions that meet every kind of condition given. Several values of one kind mean any of them.
-- All three functions read with the person's own rights, so only their rows.
-- p_filters: { "category": [id], "subcategory": [id], "account": [id], "type": [kind], "method": [method], "description": [text],
--              "amount": [{"from": "100", "to": null}], "date": [{"from", "to"}], "time": [{"from": "22:00", "to": "06:00"}] }
-- A description is compared whole, without upper or lower case. An amount is compared without its sign. The time is when the transaction was recorded, in the person's time zone.
create or replace function public.filter_transactions(p_filters jsonb, p_time_zone text)
returns setof public.transaction_list
language plpgsql stable security invoker set search_path = '' as $$
begin
  if (select auth.uid()) is null then raise exception 'You are signed out. Please sign in again.' using errcode = '28000'; end if;
  if p_filters is null or jsonb_typeof(p_filters) <> 'object'
    or exists (select 1 from jsonb_each(p_filters) f where f.key not in ('category', 'subcategory', 'account', 'type', 'method', 'amount', 'date', 'time', 'description') or jsonb_typeof(f.value) <> 'array') then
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
      and (p_filters->'description' is null or lower(btrim(t.description)) in (select lower(btrim(x)) from jsonb_array_elements_text(p_filters->'description') x))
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

-- As a table: sorted as asked over all of them, one page at a time, with how many there are and what they add up to.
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
    select jsonb_build_object('total', (select count(*) from l),
      'sums', coalesce((select jsonb_agg(to_jsonb(a)) from (select l.kind, l.primary_currency as currency, sum(l.abs_amount_minor) as total_minor from l where l.kind in ('income', 'expense') group by 1, 2 order by 1, 2) a), '[]'::jsonb),
      'rows', coalesce((select jsonb_agg(to_jsonb(s) order by s.place) from shown s), '[]'::jsonb))
  $q$, v_column, v_way)
  into v_result using p_filters, p_time_zone, least(greatest(coalesce(p_limit, 50), 1), 200), greatest(coalesce(p_offset, 0), 0);
  return v_result;
end;
$$;

-- As a chart: how many and how much, by day or by what they belong to, kept apart by type and currency.
-- Descriptions are also kept apart by subcategory, so a chart of one category can show either without asking twice.
-- The app adds days up to weeks, months or years, and converts currencies with its own rates.
create or replace function public.report_transactions(p_filters jsonb, p_group text, p_time_zone text)
returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
declare v_result jsonb;
begin
  if p_group is null or p_group not in ('day', 'category', 'subcategory', 'account', 'type', 'method', 'description') then raise exception 'Unknown grouping.' using errcode = '22023'; end if;
  select coalesce(jsonb_agg(to_jsonb(g)), '[]'::jsonb) into v_result from (
    select x.key, mode() within group (order by x.label) as label, max(x.icon) as icon, x.subcategory_id, max(x.subcategory_name) as subcategory_name, x.kind, x.currency, count(*) as entry_count, coalesce(sum(x.amount), 0) as total_minor
    from (
      select t.kind, t.primary_currency as currency, t.abs_amount_minor as amount,
        case p_group when 'description' then t.subcategory_id end as subcategory_id, case p_group when 'description' then t.subcategory_name end as subcategory_name,
        case p_group when 'day' then t.occurred_on::text when 'category' then t.category_id::text when 'subcategory' then t.subcategory_id::text
          when 'account' then t.primary_account_id::text when 'type' then t.kind when 'description' then nullif(lower(btrim(t.description)), '') else case t.payment_method when 'bank' then 'upi' else t.payment_method end end as key,
        case p_group when 'category' then coalesce(c.name, t.category_name) when 'subcategory' then t.subcategory_name when 'account' then t.primary_account_name when 'description' then btrim(t.description) end as label,
        case p_group when 'category' then coalesce(c.icon, t.category_icon) end as icon
      from public.filter_transactions(p_filters, p_time_zone) t
      left join public.categories c on c.id = t.category_id
    ) x
    group by x.key, x.kind, x.currency, x.subcategory_id
    order by x.key, x.kind, x.currency, x.subcategory_id
  ) g;
  return v_result;
end;
$$;

notify pgrst, 'reload schema';
