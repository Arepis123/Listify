-- Two kinds of notification, chosen per device: receipts (ready / couldn't be read) and household
-- list activity (someone created a list or added / changed items). Both on by default, so devices
-- that already had notifications on keep getting receipt ones.
alter table public.push_subscriptions
  add column notify_receipts boolean not null default true,
  add column notify_lists boolean not null default true;

-- each person changes the choices for their own devices (the "own devices" policy limits rows)
grant update (notify_receipts, notify_lists) on public.push_subscriptions to authenticated;
