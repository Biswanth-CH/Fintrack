-- =====================================================================================
-- FinTrack · Phase 15: every category can be deleted  (apply after Phase 14)
-- Safe to run twice. Changes no data by itself.
--
-- Until now the categories everyone starts with could only be hidden. The rest of deleting stays as in
-- Phase 10: all or nothing, only the person's own category, and the count they confirmed must still be right.
-- A deleted category is not added again: the starting set is only given to someone who never had one.
--
-- Without this file the app deletes only the categories people added themselves.
-- =====================================================================================

-- Tells the app that this file has run, so it can say so before someone tries.
create or replace function public.built_in_categories_can_go()
returns boolean language sql immutable security invoker set search_path = '' as $$ select true $$;

-- As in Phase 10, without the refusal of built-in categories.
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
    update public.transactions
      set category_id = v_target.id, category_name_snapshot = v_target.name, category_icon_snapshot = v_target.icon
      where category_id = p_id and user_id = v_uid;
    update public.recurring_schedules set category_id = v_target.id where category_id = p_id and user_id = v_uid;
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

  -- Archiving also ends the category's budget (trigger categories_end_budget).
  update public.categories set archived_at = now(), last_operation_id = p_operation_id where id = p_id;
  if p_mode = 'move' and v_target.kind = 'expense' then perform public._check_budget(v_uid, v_target.id, current_date); end if;
  return v_count;
end;
$$;

revoke execute on function public.built_in_categories_can_go(), public.delete_category(uuid, text, uuid, bigint, text) from public, anon;
grant execute on function public.built_in_categories_can_go(), public.delete_category(uuid, text, uuid, bigint, text) to authenticated;

notify pgrst, 'reload schema';
