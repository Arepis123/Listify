-- Monthly budget per household (a personal space is a household too, so it has its own). A row
-- says what the budget is from that month on, until a later row: changing it in December leaves
-- November as it was. A null amount means "no budget from this month on".
create table public.budgets (
  household_id uuid not null references public.households (id) on delete cascade,
  month date not null check (extract(day from month) = 1),
  amount numeric(10, 2) check (amount > 0),
  updated_by uuid references auth.users (id) on delete set null default auth.uid(),
  updated_at timestamptz not null default now(),
  primary key (household_id, month)
);

alter table public.budgets enable row level security;
create policy "members all" on public.budgets for all to authenticated
  using (public.is_member(household_id))
  with check (public.is_member(household_id));
grant select, insert, update, delete on public.budgets to authenticated;
grant all on public.budgets to service_role;

-- Which budget notifications were sent (80 = nearly used, 100 = used up), so each is sent once a
-- month. Written by the server only: no policies, so nobody signed in can see or change it.
create table public.budget_alerts (
  household_id uuid not null references public.households (id) on delete cascade,
  month date not null,
  level smallint not null check (level in (80, 100)),
  created_at timestamptz not null default now(),
  primary key (household_id, month, level)
);
alter table public.budget_alerts enable row level security;
revoke all on public.budget_alerts from anon, authenticated;
grant all on public.budget_alerts to service_role;

-- a third kind of notification, chosen per device like the other two
alter table public.push_subscriptions
  add column notify_budget boolean not null default true;
grant update (notify_budget) on public.push_subscriptions to authenticated;
