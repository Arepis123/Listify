-- Listify initial schema
-- Run in Supabase SQL editor (or `supabase db push`).

create extension if not exists pg_trgm;

-- ---------------------------------------------------------------------------
-- Households (a shared space for a family)
-- ---------------------------------------------------------------------------
create table public.households (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  invite_code text not null unique
    default upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)),
  keep_receipt_images boolean not null default true,
  created_by uuid not null references auth.users (id) default auth.uid(),
  created_at timestamptz not null default now()
);

create table public.household_members (
  household_id uuid not null references public.households (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  display_name text not null default '',
  role text not null default 'member' check (role in ('owner', 'member')),
  joined_at timestamptz not null default now(),
  primary key (household_id, user_id)
);
create index household_members_user_idx on public.household_members (user_id);

-- Membership check used by every RLS policy. SECURITY DEFINER avoids
-- recursive RLS evaluation on household_members.
create or replace function public.is_member(hid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.household_members
    where household_id = hid and user_id = auth.uid()
  );
$$;

-- ---------------------------------------------------------------------------
-- Shopping lists (one per trip)
-- ---------------------------------------------------------------------------
create table public.lists (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  status text not null default 'planning' check (status in ('planning', 'shopping', 'done')),
  store_name text,
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  completed_at timestamptz
);
create index lists_household_idx on public.lists (household_id, created_at desc);

create table public.list_items (
  id uuid primary key default gen_random_uuid(),
  list_id uuid not null references public.lists (id) on delete cascade,
  household_id uuid not null references public.households (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  quantity numeric(10, 3) not null default 1 check (quantity > 0),
  unit text,
  note text,
  checked boolean not null default false,
  checked_by uuid references auth.users (id) on delete set null,
  checked_at timestamptz,
  -- Filled in from the confirmed receipt
  unit_price numeric(10, 2),
  line_total numeric(10, 2),
  position integer not null default 0,
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create index list_items_list_idx on public.list_items (list_id, position);

-- household_id on list_items must match its list (keeps RLS simple & safe)
create or replace function public.list_items_set_household()
returns trigger
language plpgsql
as $$
begin
  select household_id into new.household_id from public.lists where id = new.list_id;
  if new.household_id is null then
    raise exception 'list not found';
  end if;
  return new;
end;
$$;
create trigger list_items_set_household
  before insert or update of list_id on public.list_items
  for each row execute function public.list_items_set_household();

-- ---------------------------------------------------------------------------
-- Receipts & parsed lines
-- ---------------------------------------------------------------------------
create table public.receipts (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  list_id uuid references public.lists (id) on delete set null,
  storage_path text,
  status text not null default 'uploaded'
    check (status in ('uploaded', 'processing', 'review', 'confirmed', 'failed')),
  store_name text,
  purchased_at date,
  total numeric(10, 2),
  raw_text text,
  error text,
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  confirmed_at timestamptz
);
create index receipts_household_idx on public.receipts (household_id, created_at desc);
create index receipts_list_idx on public.receipts (list_id);

create table public.receipt_lines (
  id uuid primary key default gen_random_uuid(),
  receipt_id uuid not null references public.receipts (id) on delete cascade,
  household_id uuid not null references public.households (id) on delete cascade,
  position integer not null default 0,
  raw_name text not null,
  -- Human-friendly name (list item name, alias, or edited by user)
  item_name text,
  quantity numeric(10, 3) not null default 1,
  unit_price numeric(10, 2),
  line_total numeric(10, 2) not null,
  is_discount boolean not null default false,
  matched_item_id uuid references public.list_items (id) on delete set null,
  match_score real,
  excluded boolean not null default false
);
create index receipt_lines_receipt_idx on public.receipt_lines (receipt_id, position);
create index receipt_lines_item_name_idx on public.receipt_lines
  using gin (lower(item_name) gin_trgm_ops);

-- Learned mapping: "MLK FC 1L" -> "Full cream milk"
create table public.item_aliases (
  household_id uuid not null references public.households (id) on delete cascade,
  receipt_key text not null,
  item_name text not null,
  updated_at timestamptz not null default now(),
  primary key (household_id, receipt_key)
);

-- ---------------------------------------------------------------------------
-- RPCs
-- ---------------------------------------------------------------------------
create or replace function public.create_household(p_name text, p_display_name text)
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
  insert into public.households (name, created_by)
    values (trim(p_name), auth.uid())
    returning id into hid;
  insert into public.household_members (household_id, user_id, display_name, role)
    values (hid, auth.uid(), coalesce(trim(p_display_name), ''), 'owner');
  return hid;
end;
$$;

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
  select id into hid from public.households where invite_code = upper(trim(p_code));
  if hid is null then
    raise exception 'Invalid invite code';
  end if;
  insert into public.household_members (household_id, user_id, display_name)
    values (hid, auth.uid(), coalesce(trim(p_display_name), ''))
    on conflict (household_id, user_id) do nothing;
  return hid;
end;
$$;

create or replace function public.regenerate_invite_code(p_household uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  code text;
begin
  if not public.is_member(p_household) then
    raise exception 'forbidden';
  end if;
  code := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
  update public.households set invite_code = code where id = p_household;
  return code;
end;
$$;

-- Confirms a reviewed receipt atomically: copies prices onto list items,
-- ticks matched items, adds unplanned purchases to the list, learns aliases.
create or replace function public.confirm_receipt(p_receipt uuid)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  r public.receipts;
  l record;
  new_item uuid;
  next_pos integer;
begin
  select * into r from public.receipts where id = p_receipt;
  if r.id is null then
    raise exception 'receipt not found';
  end if;
  if r.status not in ('review', 'confirmed') then
    raise exception 'receipt is not ready for confirmation';
  end if;

  -- reset prices previously written by this receipt (re-confirm is allowed)
  if r.list_id is not null then
    update public.list_items li
      set unit_price = null, line_total = null
      where li.list_id = r.list_id
        and li.id in (select matched_item_id from public.receipt_lines
                      where receipt_id = r.id and matched_item_id is not null);
  end if;

  for l in
    select * from public.receipt_lines
    where receipt_id = r.id and not excluded and not is_discount
    order by position
  loop
    if l.matched_item_id is null and r.list_id is not null then
      -- unplanned purchase: add it to the list, already ticked
      select coalesce(max(position), 0) + 1 into next_pos
        from public.list_items where list_id = r.list_id;
      insert into public.list_items (list_id, household_id, name, quantity, checked, checked_at, position)
        values (r.list_id, r.household_id, coalesce(nullif(l.item_name, ''), l.raw_name),
                greatest(l.quantity, 0.001), true, now(), next_pos)
        returning id into new_item;
      update public.receipt_lines set matched_item_id = new_item where id = l.id;
      l.matched_item_id := new_item;
    end if;

    if l.matched_item_id is not null then
      -- the same list item can appear on several receipt lines: accumulate
      update public.list_items
        set line_total = coalesce(line_total, 0) + l.line_total,
            unit_price = coalesce(l.unit_price, round(l.line_total / greatest(l.quantity, 0.001), 2)),
            checked = true,
            checked_at = coalesce(checked_at, now())
        where id = l.matched_item_id;
      update public.receipt_lines
        set item_name = coalesce(nullif(item_name, ''),
                                 (select name from public.list_items where id = l.matched_item_id))
        where id = l.id;
    end if;

    -- learn alias so next time the same receipt text maps automatically
    insert into public.item_aliases (household_id, receipt_key, item_name, updated_at)
      select r.household_id, lower(regexp_replace(l.raw_name, '[^A-Za-z0-9]+', ' ', 'g')),
             rl.item_name, now()
      from public.receipt_lines rl
      where rl.id = l.id and coalesce(rl.item_name, '') <> ''
      on conflict (household_id, receipt_key)
        do update set item_name = excluded.item_name, updated_at = now();
  end loop;

  update public.receipts
    set status = 'confirmed', confirmed_at = now()
    where id = r.id;

  if r.list_id is not null then
    update public.lists
      set status = 'done', completed_at = coalesce(completed_at, now()),
          store_name = coalesce(store_name, r.store_name)
      where id = r.list_id;
  end if;
end;
$$;

-- Price history: one row per confirmed purchased line
create or replace view public.price_history
with (security_invoker = true)
as
select
  rl.id,
  rl.household_id,
  coalesce(nullif(rl.item_name, ''), rl.raw_name) as item_name,
  rl.raw_name,
  rl.quantity,
  coalesce(rl.unit_price, round(rl.line_total / nullif(rl.quantity, 0), 2)) as unit_price,
  rl.line_total,
  r.store_name,
  coalesce(r.purchased_at, r.confirmed_at::date) as purchased_at,
  r.id as receipt_id
from public.receipt_lines rl
join public.receipts r on r.id = rl.receipt_id
where r.status = 'confirmed' and not rl.excluded and not rl.is_discount;

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------
alter table public.households enable row level security;
alter table public.household_members enable row level security;
alter table public.lists enable row level security;
alter table public.list_items enable row level security;
alter table public.receipts enable row level security;
alter table public.receipt_lines enable row level security;
alter table public.item_aliases enable row level security;

create policy "members read household" on public.households
  for select using (public.is_member(id));
create policy "members update household" on public.households
  for update using (public.is_member(id)) with check (public.is_member(id));

create policy "members read members" on public.household_members
  for select using (public.is_member(household_id));
create policy "update own membership" on public.household_members
  for update using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "leave household" on public.household_members
  for delete using (user_id = auth.uid());

do $$
declare t text;
begin
  foreach t in array array['lists', 'list_items', 'receipts', 'receipt_lines', 'item_aliases']
  loop
    execute format('create policy "members all" on public.%I for all
                    using (public.is_member(household_id))
                    with check (public.is_member(household_id))', t);
  end loop;
end $$;

grant execute on function public.create_household(text, text) to authenticated;
grant execute on function public.join_household(text, text) to authenticated;
grant execute on function public.regenerate_invite_code(uuid) to authenticated;
grant execute on function public.confirm_receipt(uuid) to authenticated;
revoke execute on function public.create_household(text, text) from anon;
revoke execute on function public.join_household(text, text) from anon;
revoke execute on function public.regenerate_invite_code(uuid) from anon;
revoke execute on function public.confirm_receipt(uuid) from anon;

-- ---------------------------------------------------------------------------
-- Realtime (live ticking across phones)
-- ---------------------------------------------------------------------------
alter table public.list_items replica identity full;
alter table public.lists replica identity full;
alter table public.receipts replica identity full;
alter publication supabase_realtime add table public.list_items, public.lists, public.receipts;

-- ---------------------------------------------------------------------------
-- Storage: private bucket, path = <household_id>/<receipt_id>.jpg
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('receipts', 'receipts', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy "members read receipt images" on storage.objects
  for select to authenticated
  using (bucket_id = 'receipts' and public.is_member(((storage.foldername(name))[1])::uuid));
create policy "members upload receipt images" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'receipts' and public.is_member(((storage.foldername(name))[1])::uuid));
create policy "members delete receipt images" on storage.objects
  for delete to authenticated
  using (bucket_id = 'receipts' and public.is_member(((storage.foldername(name))[1])::uuid));
