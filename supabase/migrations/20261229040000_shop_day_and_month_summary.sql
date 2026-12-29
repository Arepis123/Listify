-- Shopping day: a list can say which day it's for, and the household is reminded that morning.
-- Month-end summary: on the 1st, what the household spent last month.
-- Both are sent by /api/keep-awake, which Vercel calls at about 8 am in Malaysia (and again at
-- 4 pm, which only matters when the morning one failed).

alter table public.lists
  add column shop_on date,
  -- the shopping day that's been dealt with, so nobody is reminded twice
  add column reminded_on date;

-- A new day means a new reminder. Except when that morning has already passed: whoever picks
-- "today" at noon knows, and shouldn't hear about it at 4 pm.
create or replace function public.reset_shop_reminder()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' or new.shop_on is distinct from old.shop_on then
    new.reminded_on := case
      when now() >= (new.shop_on + time '08:00') at time zone 'Asia/Kuala_Lumpur' then new.shop_on
    end;
  end if;
  return new;
end;
$$;

create trigger lists_shop_reminder before insert or update of shop_on on public.lists
  for each row execute function public.reset_shop_reminder();

-- Which month-end summaries were sent, so each is sent once. Written by the server only: no
-- policies, so nobody signed in can see or change it.
create table public.month_summaries (
  household_id uuid not null references public.households (id) on delete cascade,
  month date not null check (extract(day from month) = 1),
  created_at timestamptz not null default now(),
  primary key (household_id, month)
);
alter table public.month_summaries enable row level security;
revoke all on public.month_summaries from anon, authenticated;
grant all on public.month_summaries to service_role;

-- a fifth kind of notification, chosen per device like the others (the summary goes with "budget")
alter table public.push_subscriptions
  add column notify_reminders boolean not null default true;
grant update (notify_reminders) on public.push_subscriptions to authenticated;
