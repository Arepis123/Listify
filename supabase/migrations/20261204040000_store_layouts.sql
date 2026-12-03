-- Category order per store: each shop has its own aisle walk ("Lotus's: fruit & veg first,
-- AEON: bakery first"). Lists planned for that store are grouped in this order; any other list
-- (or a store without its own order) uses the household's default category order. Categories
-- themselves stay shared; a store only reorders them. Categories not in the array (added later)
-- follow in the default order.
create table public.store_layouts (
  household_id uuid not null references public.households (id) on delete cascade,
  store_key text not null,  -- storeKey(): "lotus s" for "Lotus's"
  store_name text not null check (char_length(store_name) between 1 and 40),
  category_ids uuid[] not null default '{}',
  updated_at timestamptz not null default now(),
  primary key (household_id, store_key)
);

alter table public.store_layouts enable row level security;
create policy "members all" on public.store_layouts for all
  using (public.is_member(household_id))
  with check (public.is_member(household_id));

grant select, insert, update, delete on public.store_layouts to authenticated;
grant all on public.store_layouts to service_role;
