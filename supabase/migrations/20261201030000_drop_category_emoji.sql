-- Categories are plain names: drop the emoji column.
alter table public.categories drop column emoji;

create or replace function public.seed_default_categories(p_household uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.categories (household_id, slug, name, position)
  select p_household, d.slug, d.name, d.pos
  from (values
    ('produce',   'Fruit & Veg',          1),
    ('meat',      'Meat & Seafood',       2),
    ('dairy',     'Dairy & Chilled',      3),
    ('frozen',    'Frozen',               4),
    ('bakery',    'Bakery & Breakfast',   5),
    ('pantry',    'Pantry & Dry Goods',   6),
    ('snacks',    'Snacks & Sweets',      7),
    ('drinks',    'Drinks',               8),
    ('household', 'Household & Cleaning', 9),
    ('personal',  'Personal Care',        10),
    ('baby',      'Baby & Pets',          11),
    ('other',     'Other',                12)
  ) as d (slug, name, pos)
  on conflict (household_id, slug) do nothing;
$$;
revoke execute on function public.seed_default_categories(uuid) from public, anon, authenticated;
