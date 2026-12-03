-- Deleting a list deletes its receipts too (their lines, so their prices and spending, go with
-- them). Before, a receipt stayed behind without a list, and a trip deleted after scanning still
-- showed in Prices and Spending: scanning a receipt twice and deleting one trip counted it twice.
alter table public.receipts drop constraint receipts_list_id_fkey;
alter table public.receipts
  add constraint receipts_list_id_fkey foreign key (list_id) references public.lists (id) on delete cascade;

-- receipts already left behind by deleted lists (every receipt is made for a list)
delete from public.receipts where list_id is null;
