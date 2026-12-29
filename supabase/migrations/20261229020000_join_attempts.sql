-- Guessing invite codes: after 10 wrong codes within an hour, an account can't join a household
-- until an hour has passed since the oldest of them. It's checked here and not in the app, because
-- join_household can be called without the app.

create table public.join_attempts (
  user_id uuid not null references auth.users (id) on delete cascade,
  tried_at timestamptz not null default now()
);
create index join_attempts_user_idx on public.join_attempts (user_id, tried_at);

comment on table public.join_attempts is
  'Wrong invite codes in the last hour. Only join_household reads and writes it.';

-- no policies: nobody can see or clear their own tries
alter table public.join_attempts enable row level security;
revoke all on public.join_attempts from public, anon, authenticated;

-- As before, except that a wrong code now returns null: raising an error would undo the insert
-- that counts it.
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
  -- one try at a time, or many sent at once would all be let through
  perform pg_advisory_xact_lock(hashtextextended('join_household:' || auth.uid()::text, 0));
  delete from public.join_attempts
    where user_id = auth.uid() and tried_at < now() - interval '1 hour';
  if (select count(*) from public.join_attempts where user_id = auth.uid()) >= 10 then
    raise exception 'Too many wrong codes. Try again in an hour.';
  end if;
  select id into hid from public.households
    where invite_code = upper(trim(p_code)) and personal_of is null;
  if hid is null then
    insert into public.join_attempts (user_id) values (auth.uid());
    return null;
  end if;
  insert into public.household_members (household_id, user_id, display_name)
    values (hid, auth.uid(), coalesce(trim(p_display_name), ''))
    on conflict (household_id, user_id) do nothing;
  return hid;
end;
$$;

revoke execute on function public.join_household(text, text) from public, anon;
grant execute on function public.join_household(text, text) to authenticated;
