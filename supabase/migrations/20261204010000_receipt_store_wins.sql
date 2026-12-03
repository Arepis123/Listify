-- The store on a confirmed receipt is where the trip actually happened, so it becomes the trip's
-- store, even if the list was planned for another one ("Lotus's" planned, receipt says "Mydin").
-- Without a store on the receipt, the planned one stays. Before, the planned store always won,
-- so a past trip could say Lotus's while its receipt and spending said Mydin.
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
      insert into public.list_items (list_id, household_id, name, quantity, unit, checked, checked_at, position)
        values (r.list_id, r.household_id, coalesce(nullif(l.item_name, ''), l.raw_name),
                greatest(l.quantity, 0.001), l.unit, true, now(), next_pos)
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
          store_name = coalesce(nullif(trim(r.store_name), ''), store_name)
      where id = r.list_id;
  end if;
end;
$$;
