-- Run this once inside your FREE Supabase project (SQL Editor -> New Query -> Run)
-- Gives you real Email/Password Auth, unlimited multi-map profiles, and public share links!

create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade not null,
  name text not null default 'نقشه جدید',
  data jsonb not null,
  is_public boolean not null default false,
  updated_at timestamptz not null default now()
);

alter table public.projects enable row level security;

-- Users can read, create, update, and delete their own projects
create policy "Users manage own projects"
  on public.projects
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Anyone with the share link can view projects marked is_public = true
create policy "Public shared projects are readable"
  on public.projects
  for select
  using (is_public = true);
