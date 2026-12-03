-- A long receipt photographed in parts: storage_path is the first (top) photo as before, and
-- extra_paths the rest, in order. Read together as one receipt.
alter table public.receipts
  add column extra_paths text[] not null default '{}'
    check (coalesce(array_length(extra_paths, 1), 0) <= 3);
