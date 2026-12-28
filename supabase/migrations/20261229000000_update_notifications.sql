-- Tell phones about an update of the app (web/src/lib/whats-new.ts), once each.

-- a fourth kind of notification, chosen per device like the others
alter table public.push_subscriptions
  add column notify_updates boolean not null default true,
  -- the newest update this device was told about (its date), so it's never told twice
  add column update_sent date;
grant update (notify_updates) on public.push_subscriptions to authenticated;
