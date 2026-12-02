-- Item categories (aisles) for grouping the list.
-- Slugs only; labels and order live in web/src/lib/categories.ts.

alter table public.list_items
  add column category text
  check (category in ('produce', 'meat', 'dairy', 'frozen', 'bakery', 'pantry',
                      'snacks', 'drinks', 'household', 'personal', 'baby', 'other'));

create index list_items_household_name_idx
  on public.list_items (household_id, lower(name), created_at desc)
  where category is not null;

-- When an item arrives without a category (e.g. unplanned purchases added by
-- confirm_receipt), reuse the category this household last gave the same name.
create or replace function public.list_items_default_category()
returns trigger
language plpgsql
as $$
begin
  if new.category is null then
    select li.category into new.category
      from public.list_items li
      where li.household_id = new.household_id
        and lower(li.name) = lower(new.name)
        and li.category is not null
      order by li.created_at desc
      limit 1;
  end if;
  return new;
end;
$$;

-- Trigger names fire alphabetically: list_items_set_household runs first, so
-- household_id is already set here.
create trigger list_items_zz_default_category
  before insert on public.list_items
  for each row execute function public.list_items_default_category();
