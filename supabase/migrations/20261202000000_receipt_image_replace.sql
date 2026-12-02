-- "New photo" on a receipt overwrites <household_id>/<receipt_id>.jpg (upload with upsert),
-- which needs an UPDATE policy on storage.objects. Same rule as the others: household members only.
create policy "members replace receipt images" on storage.objects
  for update to authenticated
  using (bucket_id = 'receipts' and public.is_member(((storage.foldername(name))[1])::uuid))
  with check (bucket_id = 'receipts' and public.is_member(((storage.foldername(name))[1])::uuid));
