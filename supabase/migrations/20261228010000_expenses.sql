-- Spending without a receipt (pasar malam, a lost receipt), typed in on the Spending page. Counts
-- towards the month and its budget like a receipt, but adds nothing to lists or price history.
create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  spent_on date not null,
  amount numeric(10, 2) not null check (amount > 0),
  -- where, or what for: "Pasar malam"
  place text not null check (char_length(place) between 1 and 60),
  category_id uuid,
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  -- like list_items: only a category of the same household; deleting it leaves "No category"
  constraint expenses_category_fk foreign key (category_id, household_id)
    references public.categories (id, household_id) on delete set null (category_id)
);
create index expenses_household_idx on public.expenses (household_id, spent_on desc);

alter table public.expenses enable row level security;
create policy "members all" on public.expenses for all to authenticated
  using (public.is_member(household_id))
  with check (public.is_member(household_id));
grant select, insert, update, delete on public.expenses to authenticated;
grant all on public.expenses to service_role;
