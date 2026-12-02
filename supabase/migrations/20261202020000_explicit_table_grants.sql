-- Table privileges for the API roles, granted explicitly.
-- Older/local Supabase grants these automatically on new tables; newer hosted projects don't
-- ("automatically expose new tables" off), which left signed-in users unable to read anything
-- (household setup looped because the new household couldn't be read back). Row-level security
-- still decides *which rows* each person sees; these only allow the operations at all.

grant usage on schema public to authenticated, service_role;

-- household data, filtered by the "members all" RLS policies
grant select, insert, update, delete on
  public.lists, public.list_items, public.receipts, public.receipt_lines,
  public.item_aliases, public.categories
  to authenticated;

-- households are created/joined/left through functions; members can read and rename theirs
grant select, update on public.households to authenticated;
-- memberships: read; change only your own display name (roles change via transfer_ownership)
grant select on public.household_members to authenticated;
grant update (display_name) on public.household_members to authenticated;

-- price history view (security_invoker, so the tables' RLS applies)
grant select on public.price_history to authenticated;

-- server-side only (OCR result callback); bypasses RLS by design
grant all on all tables in schema public to service_role;

-- future tables created by migrations get the server role automatically
alter default privileges in schema public grant all on tables to service_role;
