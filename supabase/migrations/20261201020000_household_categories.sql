-- Categories become per-household rows the user can add, remove, rename,
-- reorder and give any emoji. Replaces the fixed list_items.category slugs.

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 40),
  emoji text not null default '🛒' check (char_length(emoji) between 1 and 16),
  -- built-in key used by keyword auto-guessing (lib/categories.ts); null for custom ones
  slug text,
  position integer not null default 0,
  created_at timestamptz not null default now(),
  unique (household_id, slug),
  unique (id, household_id)
);
create index categories_household_idx on public.categories (household_id, position);

alter table public.categories enable row level security;
create policy "members all" on public.categories for all
  using (public.is_member(household_id))
  with check (public.is_member(household_id));

-- Starter set, in a typical Malaysian supermarket walk order
create or replace function public.seed_default_categories(p_household uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.categories (household_id, slug, name, emoji, position)
  select p_household, d.slug, d.name, d.emoji, d.pos
  from (values
    ('produce',   'Fruit & Veg',          '🥬', 1),
    ('meat',      'Meat & Seafood',       '🍗', 2),
    ('dairy',     'Dairy & Chilled',      '🥛', 3),
    ('frozen',    'Frozen',               '🧊', 4),
    ('bakery',    'Bakery & Breakfast',   '🍞', 5),
    ('pantry',    'Pantry & Dry Goods',   '🍚', 6),
    ('snacks',    'Snacks & Sweets',      '🍫', 7),
    ('drinks',    'Drinks',               '🧃', 8),
    ('household', 'Household & Cleaning', '🧽', 9),
    ('personal',  'Personal Care',        '🧴', 10),
    ('baby',      'Baby & Pets',          '🍼', 11),
    ('other',     'Other',                '🛒', 12)
  ) as d (slug, name, emoji, pos)
  on conflict (household_id, slug) do nothing;
$$;
revoke execute on function public.seed_default_categories(uuid) from public, anon, authenticated;

create or replace function public.households_seed_categories()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.seed_default_categories(new.id);
  return new;
end;
$$;
create trigger households_seed_categories
  after insert on public.households
  for each row execute function public.households_seed_categories();

select public.seed_default_categories(id) from public.households;

-- list_items.category (slug) -> category_id. The composite key guarantees an
-- item can only point at a category of its own household; deleting a
-- category just leaves its items uncategorised.
alter table public.list_items add column category_id uuid;
alter table public.list_items
  add constraint list_items_category_fk
  foreign key (category_id, household_id)
  references public.categories (id, household_id)
  on delete set null (category_id);

update public.list_items li
  set category_id = c.id
  from public.categories c
  where c.household_id = li.household_id and c.slug = li.category;

drop trigger list_items_zz_default_category on public.list_items;
drop index public.list_items_household_name_idx;
alter table public.list_items drop column category;

create index list_items_household_name_idx
  on public.list_items (household_id, lower(name), created_at desc)
  where category_id is not null;

-- Items arriving without a category (e.g. unplanned purchases added by
-- confirm_receipt) reuse the one this household last gave the same name.
create or replace function public.list_items_default_category()
returns trigger
language plpgsql
as $$
begin
  if new.category_id is null then
    select li.category_id into new.category_id
      from public.list_items li
      where li.household_id = new.household_id
        and lower(li.name) = lower(new.name)
        and li.category_id is not null
      order by li.created_at desc
      limit 1;
  end if;
  return new;
end;
$$;
-- fires after list_items_set_household (alphabetical), so household_id is set
create trigger list_items_zz_default_category
  before insert on public.list_items
  for each row execute function public.list_items_default_category();
