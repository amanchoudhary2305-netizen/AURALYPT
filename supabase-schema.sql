-- AURALYPT v0.2.1: run in Supabase SQL Editor.
create table if not exists public.auralypt_user_library (
  user_id uuid primary key references auth.users(id) on delete cascade,
  tracks jsonb not null default '[]'::jsonb,
  favorites jsonb not null default '[]'::jsonb,
  queue jsonb not null default '[]'::jsonb,
  playlists jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.auralypt_user_library enable row level security;
drop policy if exists "Users can read their own AURALYPT library" on public.auralypt_user_library;
create policy "Users can read their own AURALYPT library"
  on public.auralypt_user_library for select to authenticated
  using (auth.uid() = user_id);
drop policy if exists "Users can insert their own AURALYPT library" on public.auralypt_user_library;
create policy "Users can insert their own AURALYPT library"
  on public.auralypt_user_library for insert to authenticated
  with check (auth.uid() = user_id);
drop policy if exists "Users can update their own AURALYPT library" on public.auralypt_user_library;
create policy "Users can update their own AURALYPT library"
  on public.auralypt_user_library for update to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Explicit Data API privileges; RLS still restricts rows to auth.uid().
grant usage on schema public to authenticated;
revoke all on table public.auralypt_user_library from anon;
grant select, insert, update on table public.auralypt_user_library to authenticated;
