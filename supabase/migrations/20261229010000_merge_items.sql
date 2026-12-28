-- Prices → Merge items: "Susu aydan" and "Susu formula" are the same thing, so they become one.
-- There is no table of items: an item is its name, on list items, receipt lines and learned
-- receipt texts. Merging renames all of those to the name that's kept, and is remembered here, so
-- the old name typed again (or arriving from a phone that was offline) becomes the kept one too.
-- Every renamed row keeps the name it had in merged_from, so a merge can be undone.

-- The same key for names that mean the same item ("Apples" and "apple").
-- Must stay identical to itemKey() in web/src/lib/item-names.ts.
create or replace function public.item_key(p_name text)
returns text
language sql
immutable
set search_path = public
as $$
  select coalesce(
    string_agg(
      case
        when length(w) <= 3 or w !~ '[a-z]s$' or w ~ '(ss|us|is)$' then w
        when length(w) > 4 and w ~ 'ies$' then left(w, -3) || 'y'
        when w ~ '(oes|ches|shes|xes|zes|sses)$' then left(w, -2)
        else left(w, -1)
      end, ' ' order by n),
    lower(regexp_replace(p_name, '^\s+|\s+$', '', 'g')))
  from regexp_split_to_table(lower(p_name), '[^a-z0-9]+') with ordinality as t (w, n)
  where w <> '';
$$;

create table public.item_merges (
  household_id uuid not null references public.households (id) on delete cascade,
  -- item_key() of the name that's gone
  from_key text not null,
  from_name text not null,
  -- the name that was kept. Never itself a from_key: merging it again moves all of its rows here
  to_name text not null check (char_length(to_name) between 1 and 120),
  merged_at timestamptz not null default now(),
  primary key (household_id, from_key)
);
alter table public.item_merges enable row level security;
create policy "members all" on public.item_merges for all
  using (public.is_member(household_id))
  with check (public.is_member(household_id));
grant select, insert, update, delete on public.item_merges to authenticated;
grant all on public.item_merges to service_role;

alter table public.list_items add column merged_from text;
-- the category it had: a merged item takes the kept item's, so Spending shows it in one place
alter table public.list_items add column merged_category_id uuid references public.categories (id) on delete set null;
alter table public.receipt_lines add column merged_from text;
alter table public.item_aliases add column merged_from text;

-- ---------------------------------------------------------------------------
-- A merged name being saved becomes the kept one, wherever it comes from
-- ---------------------------------------------------------------------------
-- merged_from only means something next to the name it was merged into: cleared once that changes
create or replace function public.keep_merged_from(p_household uuid, p_from text, p_name text)
returns text
language sql
stable
set search_path = public
as $$
  select p_from where exists (
    select 1 from public.item_merges
    where household_id = p_household and from_key = item_key(p_from) and item_key(to_name) = item_key(p_name));
$$;

create or replace function public.list_items_use_merged_name()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_to text;
begin
  select to_name into v_to from public.item_merges
    where household_id = new.household_id and from_key = item_key(new.name);
  if v_to is not null then
    new.merged_from := new.name;
    new.name := v_to;
  elsif new.merged_from is not null then
    new.merged_from := keep_merged_from(new.household_id, new.merged_from, new.name);
  end if;
  return new;
end;
$$;
-- alphabetical order: after list_items_set_household, before list_items_zz_default_category
create trigger list_items_use_merged_name
  before insert or update of name on public.list_items
  for each row execute function public.list_items_use_merged_name();

-- receipt lines and learned receipt texts, which both call it item_name
create or replace function public.item_name_use_merged_name()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_to text;
begin
  if coalesce(new.item_name, '') = '' then
    return new;
  end if;
  select to_name into v_to from public.item_merges
    where household_id = new.household_id and from_key = item_key(new.item_name);
  if v_to is not null then
    new.merged_from := new.item_name;
    new.item_name := v_to;
  elsif new.merged_from is not null then
    new.merged_from := keep_merged_from(new.household_id, new.merged_from, new.item_name);
  end if;
  return new;
end;
$$;
create trigger receipt_lines_use_merged_name
  before insert or update of item_name on public.receipt_lines
  for each row execute function public.item_name_use_merged_name();
create trigger item_aliases_use_merged_name
  before insert or update of item_name on public.item_aliases
  for each row execute function public.item_name_use_merged_name();

-- ---------------------------------------------------------------------------
-- RPCs
-- ---------------------------------------------------------------------------
-- Every item a household has used, one row each: the spelling used most, how many lists it was on,
-- and how many times it was bought. Most used first.
create or replace function public.household_items(p_household uuid)
returns table (name text, listed bigint, bought bigint)
language sql
stable
security invoker
set search_path = public
as $$
  with used as (
    select item_key(li.name) as key, trim(li.name) as name, li.list_id, null::uuid as line_id
      from public.list_items li where li.household_id = p_household
    union all
    select item_key(ph.item_name), trim(ph.item_name), null, ph.id
      from public.price_history ph where ph.household_id = p_household
  )
  select mode() within group (order by u.name), count(distinct u.list_id), count(u.line_id)
    from used u
    where u.key <> ''
    group by u.key
    order by count(*) desc, 1;
$$;

-- Make p_names (which include p_keep) one item called p_keep.
create or replace function public.merge_items(p_household uuid, p_names text[], p_keep text)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_keep text := trim(p_keep);
  v_keep_key text := item_key(p_keep);
  v_keys text[];
  v_category uuid;
begin
  if not public.is_member(p_household) then
    raise exception 'not a member of this household';
  end if;
  select array_agg(distinct item_key(n)) into v_keys
    from unnest(p_names) n where item_key(n) not in ('', v_keep_key);
  if v_keys is null or v_keep_key = '' then
    raise exception 'pick at least two items';
  end if;
  -- one of them was merged on another phone meanwhile: what was picked no longer exists
  if exists (select 1 from public.item_merges
             where household_id = p_household and from_key = any (v_keys || v_keep_key)) then
    raise exception 'already merged';
  end if;

  insert into public.item_merges (household_id, from_key, from_name, to_name)
    select distinct on (item_key(n)) p_household, item_key(n), trim(n), v_keep
    from unnest(p_names) n where item_key(n) = any (v_keys);
  -- names merged into one of these before now lead to the kept one
  update public.item_merges set to_name = v_keep
    where household_id = p_household and item_key(to_name) = any (v_keys);

  select category_id into v_category from public.list_items
    where household_id = p_household and item_key(name) = v_keep_key and category_id is not null
    order by created_at desc limit 1;

  update public.list_items
    set merged_from = coalesce(merged_from, name),
        merged_category_id = case when merged_from is null then category_id else merged_category_id end,
        category_id = coalesce(v_category, category_id),
        name = v_keep
    where household_id = p_household and item_key(name) = any (v_keys);
  update public.receipt_lines
    set merged_from = coalesce(merged_from, nullif(item_name, ''), raw_name),
        item_name = v_keep
    where household_id = p_household and not is_discount
      and item_key(coalesce(nullif(item_name, ''), raw_name)) = any (v_keys);
  update public.item_aliases
    set merged_from = coalesce(merged_from, item_name),
        item_name = v_keep
    where household_id = p_household and item_key(item_name) = any (v_keys);

  -- A list that isn't finished can have had both: one row is left, with the larger amount (two
  -- people adding the same thing mustn't double it, as when adding to a list) and every note.
  -- Rows in different units, ticked or already paid for stay as they are.
  with same as (
    select li.id, li.quantity, li.note, li.category_id, li.position,
           first_value(li.id) over w as keep_id,
           row_number() over w as nth
      from public.list_items li
      join public.lists l on l.id = li.list_id
      where li.household_id = p_household and l.status <> 'done'
        and item_key(li.name) = v_keep_key
        and not li.checked and li.line_total is null
        and not exists (select 1 from public.receipt_lines rl where rl.matched_item_id = li.id)
      window w as (partition by li.list_id, coalesce(li.unit, '')
                   order by (li.merged_from is not null), li.position, li.created_at, li.id)
  ), notes as (
    select keep_id, trim(note) as note, min(nth) as nth
      from same where trim(coalesce(note, '')) <> '' group by 1, 2
  ), folded as (
    select s.keep_id, max(s.quantity) as quantity,
           (select left(string_agg(n.note, ', ' order by n.nth), 120) from notes n where n.keep_id = s.keep_id) as note,
           (array_agg(s.category_id order by s.nth) filter (where s.category_id is not null))[1] as category_id
      from same s group by s.keep_id having count(*) > 1
  ), kept as (
    update public.list_items li
      set quantity = f.quantity, note = f.note, category_id = f.category_id
      from folded f where li.id = f.keep_id
      returning li.id
  )
  delete from public.list_items li
    using same s, kept k
    where li.id = s.id and s.keep_id = k.id and s.id <> k.id;
end;
$$;

-- Undo a merge for one name: its rows go back to being called that.
create or replace function public.separate_item(p_household uuid, p_from_key text)
returns void
language plpgsql
security invoker
set search_path = public
as $$
begin
  if not public.is_member(p_household) then
    raise exception 'not a member of this household';
  end if;
  -- first, or the triggers would merge them again
  delete from public.item_merges where household_id = p_household and from_key = p_from_key;

  update public.list_items
    set name = left(merged_from, 120), merged_from = null,
        category_id = coalesce(merged_category_id, category_id), merged_category_id = null
    where household_id = p_household and merged_from is not null and item_key(merged_from) = p_from_key;
  update public.receipt_lines
    set item_name = merged_from, merged_from = null
    where household_id = p_household and merged_from is not null and item_key(merged_from) = p_from_key;
  update public.item_aliases
    set item_name = merged_from, merged_from = null
    where household_id = p_household and merged_from is not null and item_key(merged_from) = p_from_key;
end;
$$;

-- used by the triggers, which run as whoever is saving
grant execute on function public.item_key(text) to authenticated, service_role;
grant execute on function public.keep_merged_from(uuid, text, text) to authenticated, service_role;
revoke execute on function public.household_items(uuid) from public, anon;
revoke execute on function public.merge_items(uuid, text[], text) from public, anon;
revoke execute on function public.separate_item(uuid, text) from public, anon;
grant execute on function public.household_items(uuid) to authenticated;
grant execute on function public.merge_items(uuid, text[], text) to authenticated;
grant execute on function public.separate_item(uuid, text) to authenticated;
