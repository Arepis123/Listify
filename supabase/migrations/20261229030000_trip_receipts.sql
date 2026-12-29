-- A trip can have several receipts (paid in two goes, or at two counters). Each is read, checked
-- and confirmed on its own; the trip's prices come from all of them together.

-- What the trip's items cost, and where: from its confirmed receipts. Before, confirming a receipt
-- cleared the prices of its items and wrote its own, which would lose another receipt's.
create or replace function public.update_trip_from_receipts(p_list uuid)
returns void
language plpgsql
security invoker
set search_path = public
as $$
begin
  update public.list_items li
    set line_total = p.line_total, unit_price = p.unit_price
    from (
      select i.id, b.line_total, b.unit_price
      from public.list_items i
      left join (
        select rl.matched_item_id, sum(rl.line_total) as line_total,
               (array_agg(coalesce(rl.unit_price, round(rl.line_total / greatest(rl.quantity, 0.001), 2))
                          order by r.created_at desc, r.id, rl.position desc))[1] as unit_price
        from public.receipt_lines rl
        join public.receipts r on r.id = rl.receipt_id
        where r.list_id = p_list and r.status = 'confirmed' and not rl.excluded and not rl.is_discount
        group by rl.matched_item_id
      ) b on b.matched_item_id = i.id
      where i.list_id = p_list
    ) p
    where li.id = p.id
      and (li.line_total is distinct from p.line_total or li.unit_price is distinct from p.unit_price);

  -- the trip's store is its first receipt's (without one on any receipt, the planned store stays)
  update public.lists l
    set store_name = s.store_name
    from (
      select trim(r.store_name) as store_name from public.receipts r
      where r.list_id = p_list and r.status = 'confirmed' and trim(r.store_name) <> ''
      order by r.created_at, r.id limit 1
    ) s
    where l.id = p_list and l.store_name is distinct from s.store_name;
end;
$$;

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
  -- two receipts of one trip confirmed on two phones at once: one after the other
  perform 1 from public.lists where id = r.list_id for update;

  for l in
    select * from public.receipt_lines
    where receipt_id = r.id and not excluded and not is_discount
    order by position
  loop
    if l.matched_item_id is null and r.list_id is not null then
      new_item := null;
      -- the same thing on another receipt of this trip: one item, bought twice
      select li.id into new_item from public.list_items li
        where li.list_id = r.list_id
          and item_key(li.name) = item_key(coalesce(nullif(l.item_name, ''), l.raw_name))
          and li.unit is not distinct from l.unit
          and exists (select 1 from public.receipt_lines ol
                      join public.receipts o on o.id = ol.receipt_id
                      where ol.matched_item_id = li.id and not ol.excluded
                        and o.id <> r.id and o.status = 'confirmed')
        order by li.position limit 1;
      if new_item is not null then
        update public.list_items set quantity = quantity + greatest(l.quantity, 0.001) where id = new_item;
      else
        -- unplanned purchase: add it to the list, already ticked
        select coalesce(max(position), 0) + 1 into next_pos
          from public.list_items where list_id = r.list_id;
        insert into public.list_items (list_id, household_id, name, quantity, unit, checked, checked_at, position)
          values (r.list_id, r.household_id, coalesce(nullif(l.item_name, ''), l.raw_name),
                  greatest(l.quantity, 0.001), l.unit, true, now(), next_pos)
          returning id into new_item;
      end if;
      update public.receipt_lines set matched_item_id = new_item where id = l.id;
      l.matched_item_id := new_item;
    end if;

    if l.matched_item_id is not null then
      update public.list_items
        set checked = true, checked_at = coalesce(checked_at, now())
        where id = l.matched_item_id and not checked;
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
      set status = 'done', completed_at = coalesce(completed_at, now())
      where id = r.list_id;
    perform public.update_trip_from_receipts(r.list_id);
  end if;
end;
$$;

-- Take one receipt off a trip (added twice, or by mistake): its prices and spending go, the
-- items stay on the list.
create or replace function public.remove_receipt(p_receipt uuid)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  r public.receipts;
begin
  select * into r from public.receipts where id = p_receipt;
  if r.id is null then
    raise exception 'receipt not found';
  end if;
  perform 1 from public.lists where id = r.list_id for update;
  delete from public.receipts where id = r.id;
  if r.status = 'confirmed' and r.list_id is not null then
    perform public.update_trip_from_receipts(r.list_id);
  end if;
end;
$$;

revoke execute on function public.update_trip_from_receipts(uuid) from public, anon;
revoke execute on function public.remove_receipt(uuid) from public, anon;
grant execute on function public.update_trip_from_receipts(uuid) to authenticated;
grant execute on function public.remove_receipt(uuid) to authenticated;
