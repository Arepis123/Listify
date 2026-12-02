-- Personal space: each person can have one private "household" of their own, next to the shared
-- one(s). It works like any household (its own lists, receipts, spending, prices), but nobody
-- else can join it, so only its owner ever sees it. It's opened on demand (Settings or the
-- household switcher), so signing up and joining a family household work as before.

alter table public.households
  add column personal_of uuid unique references auth.users (id) on delete cascade;

comment on column public.households.personal_of is
  'Set on a person''s private space: whose it is. Null for shared households.';

-- Members may rename their household and change the photo setting, nothing else: in particular
-- not personal_of (which would turn a shared household "personal", or open up a personal one)
-- and not the invite code (regenerate_invite_code does that).
revoke update on public.households from authenticated;
grant update (name, keep_receipt_images) on public.households to authenticated;

-- A personal space can't be joined, even with its code.
create or replace function public.join_household(p_code text, p_display_name text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  hid uuid;
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;
  select id into hid from public.households
    where invite_code = upper(trim(p_code)) and personal_of is null;
  if hid is null then
    raise exception 'Invalid invite code';
  end if;
  insert into public.household_members (household_id, user_id, display_name)
    values (hid, auth.uid(), coalesce(trim(p_display_name), ''))
    on conflict (household_id, user_id) do nothing;
  return hid;
end;
$$;

-- Returns the caller's personal space, creating it the first time (with the default
-- categories, via the households insert trigger).
create or replace function public.open_personal_household(p_display_name text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  hid uuid;
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;
  select id into hid from public.households where personal_of = auth.uid();
  if hid is null then
    insert into public.households (name, created_by, personal_of)
      values ('Personal', auth.uid(), auth.uid())
      on conflict (personal_of) do nothing
      returning id into hid;
    if hid is null then -- opened twice at the same moment
      select id into hid from public.households where personal_of = auth.uid();
    else
      insert into public.household_members (household_id, user_id, display_name, role)
        values (hid, auth.uid(), coalesce(trim(p_display_name), ''), 'owner');
    end if;
  end if;
  return hid;
end;
$$;

revoke execute on function public.open_personal_household(text) from public, anon;
grant execute on function public.open_personal_household(text) to authenticated;
