-- Settings → Export: each request for a spreadsheet is a job. The server makes the file in the
-- background, keeps it in the private "exports" bucket for a week, and notifies whoever asked.
create table public.exports (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  -- who asked for it: only they see it and get the notification
  user_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  -- 'all', a year ('2026') or a month ('2026-12')
  period text not null check (period ~ '^(all|\d{4}(-(0[1-9]|1[0-2]))?)$'),
  status text not null default 'waiting' check (status in ('waiting', 'working', 'ready', 'failed')),
  attempts smallint not null default 0,
  bytes integer,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz
);
create index exports_user_idx on public.exports (user_id, created_at desc);
-- tapping Export twice doesn't make the same file twice
create unique index exports_one_at_a_time on public.exports (household_id, user_id, period)
  where status in ('waiting', 'working');

alter table public.exports enable row level security;
create policy "own exports" on public.exports for select to authenticated
  using (user_id = auth.uid() and public.is_member(household_id));
create policy "ask for an export" on public.exports for insert to authenticated
  with check (user_id = auth.uid() and public.is_member(household_id));
-- progress is written by the server only
revoke all on public.exports from anon, authenticated;
grant select on public.exports to authenticated;
grant insert (household_id, period) on public.exports to authenticated;
grant all on public.exports to service_role;

-- path = <household_id>/<export_id>.xlsx. No policies: the server hands out short-lived links.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('exports', 'exports', false, 52428800, '{application/vnd.openxmlformats-officedocument.spreadsheetml.sheet}')
on conflict (id) do nothing;
