-- Store names on receipts, learned per household.
--  * receipts.store_raw: the store line exactly as the receipt reader saw it ("JIMART SUPERMARKET
--    SDN BHD"), next to the tidy store_name shown to people ("Jimart Supermarket").
--  * store_aliases: when someone corrects a receipt's store on review, the receipt text is
--    remembered as meaning that store, so the next receipt from there is named right away.
alter table public.receipts add column store_raw text;

create table public.store_aliases (
  household_id uuid not null references public.households (id) on delete cascade,
  receipt_key text not null,
  store_name text not null check (char_length(store_name) between 1 and 40),
  updated_at timestamptz not null default now(),
  primary key (household_id, receipt_key)
);

alter table public.store_aliases enable row level security;
create policy "members all" on public.store_aliases for all
  using (public.is_member(household_id))
  with check (public.is_member(household_id));

grant select, insert, update, delete on public.store_aliases to authenticated;
grant all on public.store_aliases to service_role;
