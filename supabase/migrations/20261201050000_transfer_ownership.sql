-- Owner hands ownership to another member (one owner per household; the old owner becomes a member).

create or replace function public.transfer_ownership(p_household uuid, p_user uuid)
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
    raise exception 'Only the household owner can hand over ownership';
  end if;
  if p_user = auth.uid() then
    raise exception 'You are already the owner';
  end if;
  update public.household_members set role = 'owner'
    where household_id = p_household and user_id = p_user;
  if not found then
    raise exception 'That person is not in this household';
  end if;
  update public.household_members set role = 'member'
    where household_id = p_household and user_id = auth.uid();
end;
$$;

grant execute on function public.transfer_ownership(uuid, uuid) to authenticated;
revoke execute on function public.transfer_ownership(uuid, uuid) from public, anon;

-- Security fix: the "update own membership" policy let a member rewrite their whole row,
-- including role = 'owner'. Members may now only change their display name; roles change
-- only through transfer_ownership / leave_household.
revoke update on public.household_members from authenticated, anon;
grant update (display_name) on public.household_members to authenticated;
