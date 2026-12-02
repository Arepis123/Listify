-- Leaving a household and removing members, with the rules enforced in the database:
--  * leaving hands ownership to the longest-standing member if the owner leaves
--  * the last member leaving deletes the household (everything cascades)
--  * only the owner can remove other members
-- Direct deletes of membership rows are no longer allowed; these functions are the only way.

drop policy "leave household" on public.household_members;

create or replace function public.leave_household(p_household uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  my_role text;
  successor uuid;
begin
  if me is null then
    raise exception 'not authenticated';
  end if;

  delete from public.household_members
    where household_id = p_household and user_id = me
    returning role into my_role;
  if my_role is null then
    raise exception 'You are not a member of this household';
  end if;

  select user_id into successor
    from public.household_members
    where household_id = p_household
    order by joined_at
    limit 1;

  if successor is null then
    -- nobody left: remove the household and (by cascade) its lists, receipts, categories…
    delete from public.households where id = p_household;
  elsif my_role = 'owner' then
    update public.household_members set role = 'owner'
      where household_id = p_household and user_id = successor;
  end if;
end;
$$;

create or replace function public.remove_member(p_household uuid, p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.household_members
    where household_id = p_household and user_id = auth.uid() and role = 'owner'
  ) then
    raise exception 'Only the household owner can remove members';
  end if;
  if p_user = auth.uid() then
    raise exception 'Use “Leave household” to remove yourself';
  end if;
  delete from public.household_members where household_id = p_household and user_id = p_user;
  if not found then
    raise exception 'That person is not in this household';
  end if;
end;
$$;

grant execute on function public.leave_household(uuid) to authenticated;
grant execute on function public.remove_member(uuid, uuid) to authenticated;
revoke execute on function public.leave_household(uuid) from public, anon;
revoke execute on function public.remove_member(uuid, uuid) from public, anon;
